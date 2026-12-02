// openmeteo.js : appels Open-Meteo (déterministe + ensembles) et balise OpenWindMap, normalisés
// pour core.js. Module ES sans dépendance, fonctionne dans le navigateur et sous Node 24
// (fetch natif). Aucune règle de décision ici : on fournit des séries propres, core.js décide.
//
// Constats vérifiés (docs/meteo-findings.md, 2026-12-02) :
//  - timeformat=unixtime, SANS `timezone` : les `daily` (lever, coucher) sont de vrais instants
//    UTC ; l'heure et le jour de Paris sont calculés par core.js (jourLocal). Ne pas ajouter
//    `timezone=Europe/Paris` (un seul décalage appliqué à toute la réponse).
//  - plusieurs lieux : la réponse est un tableau, dans l'ordre demandé (un objet si un seul lieu).
//  - AROME HD renvoie weather_code = null partout : le champ `code` est omis de ses heures.
//  - balise OpenWindMap : vitesses en km/h, converties en nœuds (division par 1,852).

import { jourLocal } from './core.js';

const URL_DETERMINISTE = 'https://api.open-meteo.com/v1/meteofrance';
const URL_ENSEMBLE = 'https://ensemble-api.open-meteo.com/v1/ensemble';
const URL_BALISE = 'https://api.openwindmap.org/v1/live/';

// Modèle Open-Meteo -> nom attendu par core.js.
const MODELES_DETERMINISTES = [
  { api: 'meteofrance_arome_france_hd', modele: 'arome_hd' },
  { api: 'meteofrance_arpege_europe', modele: 'arpege' },
];
// Suffixe renvoyé par l'API d'ensemble (différent du nom demandé).
const MODELES_ENSEMBLES = [
  { demande: 'ecmwf_ifs025', suffixe: 'ecmwf_ifs025_ensemble', modele: 'ecmwf_ens' },
  { demande: 'gfs025', suffixe: 'ncep_gefs025', modele: 'gfs_ens' },
];

// Variable Open-Meteo -> champ d'une heure de core.js.
const CHAMPS = {
  wind_speed_10m: 'vent',
  wind_gusts_10m: 'rafales',
  wind_direction_10m: 'dir',
  temperature_2m: 'temp',
  apparent_temperature: 'ressenti',
  precipitation: 'pluie',
  cape: 'cape',
  weather_code: 'code',
};
const VARIABLES_DETERMINISTE = [
  'wind_speed_10m', 'wind_gusts_10m', 'wind_direction_10m', 'temperature_2m',
  'apparent_temperature', 'precipitation', 'cape', 'weather_code',
];
const VARIABLES_ENSEMBLE = ['wind_speed_10m', 'wind_direction_10m', 'cape'];

// Modèles dont weather_code n'est pas fourni (null partout) : le champ est omis tant qu'aucune
// valeur n'existe (sinon core.js jugerait toutes les heures indisponibles).
const SANS_CODE_SI_VIDE = new Set(['arome_hd']);

export const DUREES_CACHE_MS = {
  deterministe: 3 * 3600000,
  ensemble: 6 * 3600000,
  balise: 10 * 60000,
};
const KMH_PAR_NOEUD = 1.852;
const FUSEAU_DEFAUT = 'Europe/Paris';

// ---------------------------------------------------------------- partie pure : URL

function pointsGroupes(lacs) {
  return {
    latitude: lacs.map((l) => l.coordonnees.lat).join(','),
    longitude: lacs.map((l) => l.coordonnees.lon).join(','),
  };
}

function periode(options, joursParDefaut) {
  if (options.debut && options.fin) return `start_date=${options.debut}&end_date=${options.fin}`;
  return `forecast_days=${options.jours || joursParDefaut}`;
}

/**
 * Les deux requêtes groupées (tous les lacs dans chacune).
 * options (essais et enregistrement de fixtures) : { jours } ou { debut, fin } (« AAAA-MM-JJ »).
 * Par défaut, un jour de plus que nécessaire : la réponse est en UTC, un appel juste après minuit
 * à Paris commence encore la veille.
 */
export function construireUrls(lacs, profil, options = {}) {
  const { latitude, longitude } = pointsGroupes(lacs);
  const commun = `latitude=${latitude}&longitude=${longitude}&wind_speed_unit=kn&timeformat=unixtime`;
  const deterministe = `${URL_DETERMINISTE}?${commun}`
    + `&hourly=${VARIABLES_DETERMINISTE.join(',')}&daily=sunrise,sunset`
    + `&models=${MODELES_DETERMINISTES.map((m) => m.api).join(',')}`
    + `&${periode(options, profil.previsions.deterministe_jusqu_a_j + 2)}`;
  const ensemble = `${URL_ENSEMBLE}?${commun}`
    + `&hourly=${VARIABLES_ENSEMBLE.join(',')}&daily=sunrise,sunset`
    + `&models=${MODELES_ENSEMBLES.map((m) => m.demande).join(',')}`
    + `&${periode(options, profil.previsions.ensemble_portee_jours + 1)}`;
  return { deterministe, ensemble };
}

export function urlBalise(id) {
  return `${URL_BALISE}${encodeURIComponent(String(id))}`;
}

// ---------------------------------------------------------------- partie pure : normalisation

const nombreOuNull = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

// Une réponse groupée : tableau (un élément par lieu) ou objet unique quand il n'y a qu'un lieu.
function elementsParLac(json, lacs, nom) {
  const elements = Array.isArray(json) ? json : [json];
  if (elements.length !== lacs.length) {
    throw new Error(`${nom} : ${elements.length} lieu(x) reçu(s) pour ${lacs.length} lac(s) demandé(s)`);
  }
  return elements;
}

// Le vent doit arriver en nœuds : toute autre unité fausserait silencieusement les seuils.
function verifierUnites(element, nom) {
  const unites = element.hourly_units || {};
  for (const [cle, unite] of Object.entries(unites)) {
    if ((cle.startsWith('wind_speed_10m') || cle.startsWith('wind_gusts_10m')) && unite !== 'kn') {
      throw new Error(`${nom} : unité du vent « ${unite} » au lieu de « kn » (${cle})`);
    }
  }
}

// Colonnes d'un modèle : { membre (null ou entier) -> { champ -> tableau } }.
// `suffixe` = partie finale des clés ; les membres d'ensemble s'insèrent avant (…_member07_suffixe).
function colonnesDuModele(hourly, suffixe, avecMembres) {
  const fin = `_${suffixe}`;
  const parMembre = new Map();
  for (const cle of Object.keys(hourly)) {
    if (cle === 'time' || !cle.endsWith(fin)) continue;
    let base = cle.slice(0, -fin.length);
    let membre = null;
    if (avecMembres) {
      membre = 0;
      const m = /^(.+)_member(\d+)$/.exec(base);
      if (m) { base = m[1]; membre = Number(m[2]); }
    }
    const champ = CHAMPS[base];
    if (!champ) continue;
    if (!parMembre.has(membre)) parMembre.set(membre, {});
    parMembre.get(membre)[champ] = hourly[cle];
  }
  return parMembre;
}

function construireSerie(lacId, modele, membre, temps, colonnes) {
  const champs = { ...colonnes };
  if (SANS_CODE_SI_VIDE.has(modele) && champs.code && champs.code.every((v) => v === null || v === undefined)) {
    delete champs.code;
  }
  const noms = Object.keys(champs);
  const heures = temps.map((t, i) => {
    const h = { t: t * 1000 };
    for (const nom of noms) h[nom] = nombreOuNull(champs[nom][i]);
    return h;
  });
  // `run` : l'API ne le donne pas dans la réponse (seulement dans meta.json) : null.
  return { lac: lacId, modele, membre, run: null, heures };
}

// Lever et coucher par jour de Paris, depuis les clés `sunrise_<suffixe>` / `sunset_<suffixe>`.
function soleilDe(daily, suffixes, fuseau) {
  const jours = {};
  if (!daily) return jours;
  for (const suffixe of suffixes) {
    const levers = daily[`sunrise_${suffixe}`];
    const couchers = daily[`sunset_${suffixe}`];
    if (!levers || !couchers) continue;
    levers.forEach((lever, i) => {
      const coucher = couchers[i];
      if (!Number.isFinite(lever) || !Number.isFinite(coucher)) return;
      const jour = jourLocal(lever * 1000, fuseau);
      if (!jours[jour]) jours[jour] = { lever: lever * 1000, coucher: coucher * 1000 };
    });
  }
  return jours;
}

function normaliserSource(json, lacs, nom, modeles, fuseau, avecMembres) {
  const elements = elementsParLac(json, lacs, nom);
  const series = [];
  const soleil = [];
  elements.forEach((element, i) => {
    verifierUnites(element, nom);
    const lacId = lacs[i].id;
    const temps = element.hourly && element.hourly.time;
    if (!Array.isArray(temps)) throw new Error(`${nom} : horodatages absents pour ${lacId}`);
    for (const m of modeles) {
      const parMembre = colonnesDuModele(element.hourly, m.suffixe, avecMembres);
      const membres = [...parMembre.keys()].sort((a, b) => (a ?? -1) - (b ?? -1));
      for (const membre of membres) {
        series.push(construireSerie(lacId, m.modele, membre, temps, parMembre.get(membre)));
      }
    }
    soleil.push({ lac: lacId, jours: soleilDe(element.daily, modeles.map((m) => m.suffixe), fuseau) });
  });
  return { series, soleil };
}

/** Réponse déterministe groupée -> { series, soleil }. Une série par modèle et par lac (membre null). */
export function normaliserDeterministe(json, lacs, fuseau = FUSEAU_DEFAUT) {
  const modeles = MODELES_DETERMINISTES.map((m) => ({ suffixe: m.api, modele: m.modele }));
  return normaliserSource(json, lacs, 'déterministe', modeles, fuseau, false);
}

/** Réponse d'ensemble groupée -> { series, soleil }. Une série par membre (membre 0 = contrôle). */
export function normaliserEnsemble(json, lacs, fuseau = FUSEAU_DEFAUT) {
  return normaliserSource(json, lacs, 'ensemble', MODELES_ENSEMBLES, fuseau, true);
}

// Fusionne deux listes de Soleil (le premier lac/jour renseigné gagne : le déterministe, plus précis).
function fusionnerSoleil(listes) {
  const parLac = new Map();
  for (const liste of listes) {
    for (const s of liste) {
      const cible = parLac.get(s.lac) || { lac: s.lac, jours: {} };
      for (const [jour, v] of Object.entries(s.jours)) if (!cible.jours[jour]) cible.jours[jour] = v;
      parLac.set(s.lac, cible);
    }
  }
  return [...parLac.values()];
}

/**
 * reponses = { deterministe, ensemble } (JSON Open-Meteo ; une source absente est ignorée)
 * -> { series: Serie[], soleil: Soleil[] } au format de core.js.
 */
export function normaliser(reponses, lacs, fuseau = FUSEAU_DEFAUT) {
  const parties = [];
  if (reponses.deterministe) parties.push(normaliserDeterministe(reponses.deterministe, lacs, fuseau));
  if (reponses.ensemble) parties.push(normaliserEnsemble(reponses.ensemble, lacs, fuseau));
  return {
    series: parties.flatMap((p) => p.series),
    soleil: fusionnerSoleil(parties.map((p) => p.soleil)),
  };
}

/**
 * Réponse OpenWindMap `/v1/live/<id>` -> Balise en nœuds ({ lac, t, vent, dir }) ou null.
 * Vitesses en km/h dans l'API (doc-v1.openwindmap.org/api/live/) ; moyenne sur les 4 minutes
 * qui précèdent `measurements.date`. Station éteinte ou mesure absente : null (indisponible).
 */
export function normaliserBalise(json, lacId) {
  const d = json && json.data;
  const m = d && d.measurements;
  if (!m) return null;
  if (d.status && d.status.state === 'off') return null;
  const t = Date.parse(m.date);
  const kmh = nombreOuNull(m.wind_speed_avg);
  if (!Number.isFinite(t) || kmh === null) return null;
  return { lac: lacId, t, vent: kmh / KMH_PAR_NOEUD, dir: nombreOuNull(m.wind_heading) };
}

// ---------------------------------------------------------------- partie avec effets

/**
 * Cache simple au-dessus d'un Storage (localStorage) : { get(cle), set(cle, valeur) } ; le quota
 * dépassé ou un stockage indisponible ne cassent rien (le cache est alors vide).
 */
export function cacheStockage(stockage, prefixe = 'quand-rider:') {
  return {
    get(cle) {
      try {
        const brut = stockage.getItem(prefixe + cle);
        return brut === null || brut === undefined ? null : JSON.parse(brut);
      } catch { return null; }
    },
    set(cle, valeur) {
      try { stockage.setItem(prefixe + cle, JSON.stringify(valeur)); } catch { /* quota : tant pis */ }
    },
  };
}

// Récupère un JSON, via le cache s'il est assez récent. Renvoie { donnees, horodatage }.
async function recuperer({ url, dureeMs, fetchFn, cache, maintenant, valider = null }) {
  if (cache) {
    let entree = null;
    try { entree = await cache.get(url); } catch { entree = null; }
    if (entree && Number.isFinite(entree.t) && entree.t <= maintenant && maintenant - entree.t < dureeMs) {
      // Une entrée de cache illisible est ignorée (on retourne au réseau).
      try {
        return { donnees: entree.donnees, horodatage: entree.t, valide: valider ? valider(entree.donnees) : null };
      } catch { /* entrée inutilisable : réseau */ }
    }
  }
  const reponse = await fetchFn(url);
  if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
  const donnees = await reponse.json();
  // Validation avant mise en cache : une réponse inexploitable n'est jamais conservée.
  const valide = valider ? valider(donnees) : null;
  if (cache) {
    try { await cache.set(url, { t: maintenant, donnees }); } catch { /* sans cache, on continue */ }
  }
  return { donnees, horodatage: maintenant, valide };
}

/**
 * Charge toutes les sources. Une source en échec ne casse pas les autres : elle est signalée
 * dans meta.erreurs ({ source, message }) et ses données manquent (jamais d'estimation).
 * Retour : { series, soleil, balises, meta: { horodatage: { deterministe, ensemble, balises }, erreurs } }
 * Horodatage = instant (ms) où les données ont été obtenues (du cache ou du réseau) ; null si échec.
 * Pour balises, le plus ancien des horodatages des balises obtenues.
 */
export async function charger({ lacs, profil, fetchFn = globalThis.fetch, cache = null, maintenant = Date.now() }) {
  const fuseau = (profil && profil.fuseau) || FUSEAU_DEFAUT;
  const urls = construireUrls(lacs, profil);
  const erreurs = [];
  const horodatage = { deterministe: null, ensemble: null, balises: null };
  const resultats = {};

  const signaler = (source, e) => erreurs.push({ source, message: e && e.message ? e.message : String(e) });
  const sourceGroupee = async (nom, normaliserFn) => {
    try {
      const { valide, horodatage: h } = await recuperer({
        url: urls[nom], dureeMs: DUREES_CACHE_MS[nom], fetchFn, cache, maintenant,
        valider: (donnees) => normaliserFn(donnees, lacs, fuseau),
      });
      resultats[nom] = valide;
      horodatage[nom] = h;
    } catch (e) { signaler(nom, e); }
  };

  const balisesDe = async () => {
    const out = [];
    const anciens = [];
    await Promise.all(lacs.map(async (lac, i) => {
      if (!lac.balise || lac.balise.id === undefined || lac.balise.id === null) return;
      try {
        const { valide: b, horodatage: h } = await recuperer({
          url: urlBalise(lac.balise.id), dureeMs: DUREES_CACHE_MS.balise, fetchFn, cache, maintenant,
          valider: (donnees) => normaliserBalise(donnees, lac.id),
        });
        anciens.push(h);
        if (b) out[i] = b;
      } catch (e) { signaler(`balise:${lac.id}`, e); }
    }));
    if (anciens.length) horodatage.balises = Math.min(...anciens);
    return out.filter(Boolean);
  };

  const [, , balises] = await Promise.all([
    sourceGroupee('deterministe', normaliserDeterministe),
    sourceGroupee('ensemble', normaliserEnsemble),
    balisesDe(),
  ]);

  // Ordre fixe (déterministe d'abord) : le soleil du déterministe prime sur celui des ensembles.
  const ordre = [resultats.deterministe, resultats.ensemble].filter(Boolean);
  return {
    series: ordre.flatMap((r) => r.series),
    soleil: fusionnerSoleil(ordre.map((r) => r.soleil)),
    balises,
    meta: { horodatage, erreurs },
  };
}
