// openmeteo.js : appels Open-Meteo (prévisions de 7 modèles + historique des prévisions) et balise
// OpenWindMap, normalisés pour core.js. Module ES sans dépendance, fonctionne dans le navigateur et
// sous Node 24 (fetch natif). Aucune règle de décision ici : on fournit des séries propres, core.js
// décide. Cahier des charges : docs/refonte-tendances.md.
//
// Constats vérifiés (docs/meteo-findings.md, 2026-12-02 et 2026-12-03) :
//  - timeformat=unixtime, SANS `timezone` : les `daily` (lever, coucher) sont de vrais instants
//    UTC ; l'heure et le jour de Paris sont calculés par core.js (jourLocal). Ne pas ajouter
//    `timezone=Europe/Paris` (un seul décalage appliqué à toute la réponse).
//  - plusieurs lieux : la réponse est un tableau, dans l'ordre demandé (un objet si un seul lieu).
//  - `previous_dayN` = run le plus récent à l'instant T − N jours. Si cet instant est postérieur à
//    l'arrivée du run courant, l'API recopie le run courant (pas de null) : le décalage est donc
//    livré tel quel (`decalage`), et c'est core.js qui écarte les décalages N <= k.
//  - un champ d'orage (cape, code) vide sur une fin de série continue ou entièrement (code
//    d'AROME, cape de GEM au-delà de 24-48 h) est retiré de la série (un trou isolé le garde) : core.js ignore un champ absent, mais jugerait « indisponible »
//    une heure dont le champ est null.
//  - balise OpenWindMap : vitesses en km/h, converties en nœuds (division par 1,852).

import { jourLocal } from './core.js';

const URL_COURANT = 'https://api.open-meteo.com/v1/forecast';
const URL_HISTORIQUE = 'https://previous-runs-api.open-meteo.com/v1/forecast';
const URL_BALISE = 'https://api.openwindmap.org/v1/live/';

// Identifiant Open-Meteo -> nom de core.js. L'ordre est celui de la précision (AROME d'abord).
export const MODELES = [
  { api: 'meteofrance_arome_france_hd', modele: 'arome_hd' },
  { api: 'meteofrance_arpege_europe', modele: 'arpege' },
  { api: 'icon_eu', modele: 'icon_eu' },
  { api: 'icon_global', modele: 'icon_global' },
  { api: 'ecmwf_ifs', modele: 'ecmwf_ifs' },
  { api: 'gfs_seamless', modele: 'gfs' },
  { api: 'gem_global', modele: 'gem' },
];
// L'historique n'existe pas pour AROME (previous_day1 seulement, pas d'archive utile).
export const MODELES_HISTORIQUE = MODELES.filter((m) => m.modele !== 'arome_hd');
const DECALAGES = [1, 2, 3, 4, 5, 6, 7];

// Variable Open-Meteo -> champ d'une heure de core.js.
const CHAMPS = {
  wind_speed_10m: 'vent',
  wind_gusts_10m: 'rafales',
  wind_direction_10m: 'dir',
  temperature_2m: 'temp',
  precipitation: 'pluie',
  cape: 'cape',
  weather_code: 'code',
  pressure_msl: 'pression',
};
const VARIABLES_COURANT = Object.keys(CHAMPS);
const VARIABLES_HISTORIQUE = ['wind_speed_10m', 'wind_direction_10m'];
// Champs d'orage : retirés d'une série s'ils sont vides sur toute sa fin (voir construireSerie).
const CHAMPS_ORAGE = ['cape', 'code'];

export const DUREES_CACHE_MS = {
  courant: 3 * 3600000,
  historique: 6 * 3600000,
  balise: 10 * 60000,
};
const JOURS_HISTORIQUE = 7;
const KMH_PAR_NOEUD = 1.852;
const FUSEAU_DEFAUT = 'Europe/Paris';

// ---------------------------------------------------------------- partie pure : URL

function periode(options, joursParDefaut) {
  if (options.debut && options.fin) return `start_date=${options.debut}&end_date=${options.fin}`;
  return `forecast_days=${options.jours || joursParDefaut}`;
}

/**
 * Les deux requêtes groupées (tous les lacs dans chacune) : { courant, historique }.
 * options (essais et enregistrement de fixtures) : { jours } ou { debut, fin } (« AAAA-MM-JJ »),
 * appliqué aux deux requêtes ; `joursHistorique` ne change que l'historique.
 * R1 demande `profil.previsions.portee_jours` jours (J à J+10 inclus = 11) ; R2 reste à 7 jours.
 */
export function construireUrls(lacs, profil, options = {}) {
  const portee = profil && profil.previsions && profil.previsions.portee_jours;
  if (!Number.isInteger(portee) || portee < 1) throw new Error('profil.previsions.portee_jours invalide');
  const latitude = lacs.map((l) => l.coordonnees.lat).join(',');
  const longitude = lacs.map((l) => l.coordonnees.lon).join(',');
  const commun = `latitude=${latitude}&longitude=${longitude}&wind_speed_unit=kn&timeformat=unixtime`;
  const courant = `${URL_COURANT}?${commun}`
    + `&hourly=${VARIABLES_COURANT.join(',')}&daily=sunrise,sunset`
    + `&models=${MODELES.map((m) => m.api).join(',')}`
    + `&${periode(options, portee)}`;
  const variablesHistorique = VARIABLES_HISTORIQUE
    .flatMap((v) => DECALAGES.map((n) => `${v}_previous_day${n}`));
  const optionsHistorique = { ...options, jours: options.joursHistorique || options.jours };
  const historique = `${URL_HISTORIQUE}?${commun}`
    + `&hourly=${variablesHistorique.join(',')}`
    + `&models=${MODELES_HISTORIQUE.map((m) => m.api).join(',')}`
    + `&${periode(optionsHistorique, JOURS_HISTORIQUE)}`;
  return { courant, historique };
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

// Construit une série à partir de colonnes { champ -> tableau } ; retire les champs d'orage vides.
function construireSerie(lacId, modele, decalage, temps, colonnes) {
  const champs = { ...colonnes };
  // Règle de sécurité (orage) : un champ d'orage n'est retiré que s'il est vide sur une fin de
  // série continue (de la première heure vide à la dernière heure où le vent est connu : code
  // d'AROME, cape de GEM au-delà de 24-48 h) ou entièrement. Un trou isolé au milieu garde le
  // champ : l'heure reste « indéterminée » dans core.js (jamais ignorée en silence).
  // Seule la fin vide est retirée : les heures où le champ est renseigné le gardent (une CAPE
  // d'orage des 24 premières heures de GEM doit bloquer l'heure).
  const vent = champs.vent;
  const finOrage = {}; // champ d'orage -> indice de la dernière valeur renseignée
  if (vent) {
    let derniere = -1;
    vent.forEach((v, i) => { if (nombreOuNull(v) !== null) derniere = i; });
    if (derniere >= 0) {
      for (const nom of CHAMPS_ORAGE) {
        const col = champs[nom];
        if (!col || nombreOuNull(col[derniere]) !== null) continue;
        let dernierRenseigne = -1;
        col.forEach((v, i) => { if (i <= derniere && nombreOuNull(v) !== null) dernierRenseigne = i; });
        if (dernierRenseigne < 0) delete champs[nom];
        else finOrage[nom] = dernierRenseigne;
      }
    }
  }
  const noms = Object.keys(champs);
  const heures = temps.map((t, i) => {
    const h = { t: t * 1000 };
    for (const nom of noms) {
      if (nom in finOrage && i > finOrage[nom]) continue; // fin vide : champ absent (non fourni)
      h[nom] = nombreOuNull(champs[nom][i]);
    }
    return h;
  });
  return { lac: lacId, modele, decalage, heures };
}

// Lever et coucher par jour de Paris, depuis les clés `sunrise_<modèle>` / `sunset_<modèle>`.
// Le premier modèle renseigné pour un jour gagne (ordre de MODELES : le plus précis d'abord).
function soleilDe(daily, fuseau) {
  const jours = {};
  if (!daily) return jours;
  for (const { api } of MODELES) {
    const levers = daily[`sunrise_${api}`];
    const couchers = daily[`sunset_${api}`];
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

/** Réponse R1 (prévision courante, 7 modèles) -> { series, soleil }. Une série par modèle et par lac, decalage 0. */
export function normaliserCourant(json, lacs, fuseau = FUSEAU_DEFAUT) {
  const elements = elementsParLac(json, lacs, 'courant');
  const series = [];
  const soleil = [];
  elements.forEach((element, i) => {
    verifierUnites(element, 'courant');
    const lacId = lacs[i].id;
    const temps = element.hourly && element.hourly.time;
    if (!Array.isArray(temps)) throw new Error(`courant : horodatages absents pour ${lacId}`);
    for (const { api, modele } of MODELES) {
      const colonnes = {};
      for (const [variable, champ] of Object.entries(CHAMPS)) {
        const col = element.hourly[`${variable}_${api}`];
        if (Array.isArray(col)) colonnes[champ] = col;
      }
      if (!colonnes.vent) continue; // modèle absent de la réponse : pas de série (jamais inventée)
      series.push(construireSerie(lacId, modele, 0, temps, colonnes));
    }
    soleil.push({ lac: lacId, jours: soleilDe(element.daily, fuseau) });
  });
  return { series, soleil };
}

/**
 * Réponse R2 (previous-runs, 6 modèles) -> { series }. Une série par lac, modèle et décalage N
 * (1 à 7) avec vent et direction seulement. N est celui de l'API : le décalage brut, sans
 * correspondance avec un jour. Une série sans aucune valeur de vent (hors portée du modèle pour ce
 * décalage) n'est pas produite.
 */
export function normaliserHistorique(json, lacs) {
  const elements = elementsParLac(json, lacs, 'historique');
  const series = [];
  elements.forEach((element, i) => {
    verifierUnites(element, 'historique');
    const lacId = lacs[i].id;
    const temps = element.hourly && element.hourly.time;
    if (!Array.isArray(temps)) throw new Error(`historique : horodatages absents pour ${lacId}`);
    for (const { api, modele } of MODELES_HISTORIQUE) {
      for (const n of DECALAGES) {
        const vent = element.hourly[`wind_speed_10m_previous_day${n}_${api}`];
        const dir = element.hourly[`wind_direction_10m_previous_day${n}_${api}`];
        if (!Array.isArray(vent) || !vent.some((v) => nombreOuNull(v) !== null)) continue;
        const colonnes = { vent };
        if (Array.isArray(dir)) colonnes.dir = dir;
        series.push(construireSerie(lacId, modele, n, temps, colonnes));
      }
    }
  });
  return { series };
}

/**
 * reponses = { courant, historique } (JSON Open-Meteo ; une source absente est ignorée)
 * -> { series: Serie[], soleil: Soleil[] } au format de core.js.
 */
export function normaliser(reponses, lacs, fuseau = FUSEAU_DEFAUT) {
  const c = reponses.courant ? normaliserCourant(reponses.courant, lacs, fuseau) : { series: [], soleil: [] };
  const h = reponses.historique ? normaliserHistorique(reponses.historique, lacs) : { series: [] };
  return { series: [...c.series, ...h.series], soleil: c.soleil };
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
 * Cache simple au-dessus d'un Storage (localStorage) : { get(cle), set(cle, valeur), purger() } ;
 * le quota dépassé ou un stockage indisponible ne cassent rien (le cache est alors vide).
 * `purger()` supprime les anciennes entrées « <prefixe>http… » (cache d'avant la refonte, une clé
 * par URL).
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
    purger() {
      try {
        const anciennes = [];
        for (let i = 0; i < stockage.length; i += 1) {
          const cle = stockage.key(i);
          if (typeof cle === 'string' && cle.startsWith(`${prefixe}http`)) anciennes.push(cle);
        }
        for (const cle of anciennes) stockage.removeItem(cle);
      } catch { /* stockage indisponible : rien à purger */ }
    },
  };
}

// Récupère un JSON, via le cache s'il est assez récent et s'il vient de la même URL.
// Entrée de cache : { t, url, donnees }. Renvoie { donnees, horodatage, valide }.
async function recuperer({ cle, url, dureeMs, fetchFn, cache, maintenant, valider = null }) {
  if (cache) {
    let entree = null;
    try { entree = await cache.get(cle); } catch { entree = null; }
    if (entree && entree.url === url && Number.isFinite(entree.t) && entree.t <= maintenant
      && maintenant - entree.t < dureeMs) {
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
    try { await cache.set(cle, { t: maintenant, url, donnees }); } catch { /* sans cache, on continue */ }
  }
  return { donnees, horodatage: maintenant, valide };
}

/**
 * Charge toutes les sources. Une source en échec ne casse pas les autres : elle est signalée
 * dans meta.erreurs ({ source, message }) et ses données manquent (jamais d'estimation).
 * Retour : { series, soleil, balises, meta: { horodatage: { courant, historique, balises },
 *            historiqueIndisponible, erreurs } }
 * - series : séries du run courant (decalage 0) puis de l'historique (decalage 1 à 7).
 * - historiqueIndisponible : true si R2 a échoué ; la page affiche « tendances indisponibles » et
 *   le script d'alertes n'envoie rien (core.js ne peut pas calculer de tendance).
 * Horodatage = instant (ms) où les données ont été obtenues (du cache ou du réseau) ; null si échec.
 * Pour balises, le plus ancien des horodatages des balises obtenues.
 *
 * Chargement en deux temps : `surCourant(partiel)` (facultatif) est appelé une fois, dès que la prévision
 * courante et les balises sont là mais AVANT l'historique, avec le même format que le résultat final, sans
 * série d'historique et avec `meta.historiqueEnAttente: true` (et `historiqueIndisponible: false` : l'historique
 * n'a pas échoué, il n'est pas encore arrivé). Il n'est pas appelé si l'historique est déjà là (cache) ou si le
 * courant a échoué. Une exception du rappel est ignorée. Le résultat final et le cache sont inchangés.
 */
export async function charger({
  lacs, profil, fetchFn = globalThis.fetch, cache = null, maintenant = Date.now(), surCourant = null,
}) {
  const fuseau = (profil && profil.fuseau) || FUSEAU_DEFAUT;
  const urls = construireUrls(lacs, profil);
  const erreurs = [];
  const horodatage = { courant: null, historique: null, balises: null };
  const resultats = {};
  if (cache && typeof cache.purger === 'function') cache.purger();

  const signaler = (source, e) => erreurs.push({ source, message: e && e.message ? e.message : String(e) });
  const sourceGroupee = async (nom, normaliserFn) => {
    try {
      const { valide, horodatage: h } = await recuperer({
        cle: nom, url: urls[nom], dureeMs: DUREES_CACHE_MS[nom], fetchFn, cache, maintenant,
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
          cle: `balise:${lac.balise.id}`, url: urlBalise(lac.balise.id), dureeMs: DUREES_CACHE_MS.balise,
          fetchFn, cache, maintenant, valider: (donnees) => normaliserBalise(donnees, lac.id),
        });
        anciens.push(h);
        if (b) out[i] = b;
      } catch (e) { signaler(`balise:${lac.id}`, e); }
    }));
    if (anciens.length) horodatage.balises = Math.min(...anciens);
    return out.filter(Boolean);
  };

  let historiqueFini = false;
  const pCourant = sourceGroupee('courant', normaliserCourant);
  const pHistorique = sourceGroupee('historique', normaliserHistorique).then(() => { historiqueFini = true; });
  const pBalises = balisesDe();
  if (typeof surCourant === 'function') {
    Promise.all([pCourant, pBalises]).then(([, bal]) => {
      if (historiqueFini || !resultats.courant) return;
      try {
        surCourant({
          series: [...resultats.courant.series],
          soleil: resultats.courant.soleil,
          balises: bal,
          meta: { horodatage: { ...horodatage }, historiqueIndisponible: false, historiqueEnAttente: true, erreurs: [...erreurs] },
        });
      } catch { /* un affichage raté ne doit pas empêcher la suite du chargement */ }
    });
  }
  const [, , balises] = await Promise.all([pCourant, pHistorique, pBalises]);

  const courant = resultats.courant || { series: [], soleil: [] };
  const historique = resultats.historique || { series: [] };
  return {
    series: [...courant.series, ...historique.series],
    soleil: courant.soleil,
    balises,
    meta: { horodatage, historiqueIndisponible: !resultats.historique, erreurs },
  };
}
