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

// Identifiants Open-Meteo à demander : tous ceux de `parmi`, ou ceux de options.modeles (repli par modèle).
function listeModeles(parmi, options) {
  const apis = parmi.map((m) => m.api);
  return Array.isArray(options.modeles) ? apis.filter((a) => options.modeles.includes(a)) : apis;
}

/**
 * Les deux requêtes groupées (tous les lacs dans chacune) : { courant, historique }.
 * options (essais et enregistrement de fixtures) : { modeles: [identifiants API] } restreint les modèles (repli
 * par modèle de `charger`), { jours } ou { debut, fin } (« AAAA-MM-JJ »),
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
    + `&models=${listeModeles(MODELES, options).join(',')}`
    + `&${periode(options, portee)}`;
  const variablesHistorique = VARIABLES_HISTORIQUE
    .flatMap((v) => DECALAGES.map((n) => `${v}_previous_day${n}`));
  const optionsHistorique = { ...options, jours: options.joursHistorique || options.jours };
  const historique = `${URL_HISTORIQUE}?${commun}`
    + `&hourly=${variablesHistorique.join(',')}`
    + `&models=${listeModeles(MODELES_HISTORIQUE, options).join(',')}`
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
export const CACHE_AGE_MAX_MS = 30 * 86400000;
export const CACHE_PAR_SPOT_AGE_MAX_MS = 24 * 3600000;
export const CACHE_LIEUX_MAX = 50;
// Clé des réglages (site/src/reglages.js) : jamais touchée par le cache. Elle ne commence pas par le
// préfixe « quand-rider: » (point, pas deux-points), et la garde ci-dessous le garantit aussi pour un autre préfixe.
const CLE_REGLAGES_PROTEGEE = 'quand-rider.reglages';

export function cacheStockage(stockage, prefixe = 'quand-rider:') {
  // Clés du cache (jamais celle des réglages).
  const cles = () => {
    const out = [];
    for (let i = 0; i < stockage.length; i += 1) {
      const cle = stockage.key(i);
      if (typeof cle === 'string' && cle.startsWith(prefixe) && !cle.startsWith(CLE_REGLAGES_PROTEGEE)) out.push(cle);
    }
    return out;
  };
  const purger = (maintenant = Date.now()) => {
    try {
      const aRetirer = [];
      const lieux = [];
      for (const cle of cles()) {
        const nom = cle.slice(prefixe.length);
        if (nom.startsWith('http')) { aRetirer.push(cle); continue; } // cache d'avant la refonte
        let t = null;
        try {
          const e = JSON.parse(stockage.getItem(cle));
          t = e && Number.isFinite(e.t) ? e.t : null;
        } catch { /* illisible : on ne sait pas l'âge */ }
        if (nom.startsWith('lieu:')) { lieux.push({ cle, t: t === null ? -Infinity : t }); continue; }
        if (t === null) continue;
        if (nom === 'courant:par-spot' || nom === 'historique:par-spot') {
          if (maintenant - t > CACHE_PAR_SPOT_AGE_MAX_MS) aRetirer.push(cle);
        } else if (maintenant - t > CACHE_AGE_MAX_MS) aRetirer.push(cle);
      }
      lieux.sort((a, b) => b.t - a.t);
      for (const l of lieux.slice(CACHE_LIEUX_MAX)) aRetirer.push(l.cle);
      for (const l of lieux.slice(0, CACHE_LIEUX_MAX)) {
        if (l.t !== -Infinity && maintenant - l.t > CACHE_AGE_MAX_MS) aRetirer.push(l.cle);
      }
      for (const cle of new Set(aRetirer)) stockage.removeItem(cle);
    } catch { /* stockage indisponible : rien à purger */ }
  };
  return {
    get(cle) {
      try {
        const brut = stockage.getItem(prefixe + cle);
        return brut === null || brut === undefined ? null : JSON.parse(brut);
      } catch { return null; }
    },
    set(cle, valeur) {
      let texte;
      try { texte = JSON.stringify(valeur); } catch { return; }
      try { stockage.setItem(prefixe + cle, texte); return; } catch { /* quota probable */ }
      // Quota : on vide le cache (jetable, jamais les réglages) et on réessaie une fois, puis on abandonne.
      try {
        for (const k of cles()) stockage.removeItem(k);
        stockage.setItem(prefixe + cle, texte);
      } catch { /* abandon silencieux */ }
    },
    purger,
  };
}

// Entrée de cache valide (même URL, assez récente, pas dans le futur) ou null.
async function entreeCache({ cle, url, dureeMs, cache, maintenant }) {
  if (!cache) return null;
  let entree = null;
  try { entree = await cache.get(cle); } catch { entree = null; }
  if (entree && entree.url === url && Number.isFinite(entree.t) && entree.t <= maintenant
    && maintenant - entree.t < dureeMs) return entree;
  return null;
}

// Récupère un JSON, via le cache s'il est assez récent et s'il vient de la même URL.
// Entrée de cache : { t, url, donnees }. Renvoie { donnees, horodatage, valide }.
// Une réponse HTTP en erreur lève une Error portant `statut` (le code HTTP).
async function recuperer({ cle, url, dureeMs, fetchFn, cache, maintenant, valider = null }) {
  const entree = await entreeCache({ cle, url, dureeMs, cache, maintenant });
  if (entree) {
    // Une entrée de cache illisible est ignorée (on retourne au réseau).
    try {
      return { donnees: entree.donnees, horodatage: entree.t, valide: valider ? valider(entree.donnees) : null };
    } catch { /* entrée inutilisable : réseau */ }
  }
  const donnees = await jsonDe(fetchFn, url);
  // Validation avant mise en cache : une réponse inexploitable n'est jamais conservée.
  const valide = valider ? valider(donnees) : null;
  if (cache) {
    try { await cache.set(cle, { t: maintenant, url, donnees }); } catch { /* sans cache, on continue */ }
  }
  return { donnees, horodatage: maintenant, valide };
}

async function jsonDe(fetchFn, url) {
  const reponse = await fetchFn(url);
  if (!reponse.ok) {
    const e = new Error(`HTTP ${reponse.status}`);
    e.statut = reponse.status;
    throw e;
  }
  return reponse.json();
}

// ---------------------------------------------------------------- repli par spot (HTTP 400)

// Une requête à UN seul modèle renvoie des clés sans suffixe (constaté 2026-12-04) : on les suffixe
// pour retrouver le format d'une requête multi-modèles, que lisent les normaliseurs.
function fusionnerModeles(parts) {
  const element = { hourly: {}, hourly_units: {}, daily: {} };
  const retenus = [];
  for (const { api, json } of parts) {
    const h = json && json.hourly;
    if (!h || !Array.isArray(h.time)) continue;
    const t0 = element.hourly.time;
    if (t0 && (t0.length !== h.time.length || t0[0] !== h.time[0])) continue; // grille différente : écartée
    for (const [k, v] of Object.entries(h)) {
      if (k === 'time') element.hourly.time = element.hourly.time || v;
      else element.hourly[`${k}_${api}`] = v;
    }
    for (const [k, v] of Object.entries(json.hourly_units || {})) {
      if (k !== 'time') element.hourly_units[`${k}_${api}`] = v;
    }
    for (const [k, v] of Object.entries(json.daily || {})) {
      if (k === 'time') element.daily.time = element.daily.time || v;
      else element.daily[`${k}_${api}`] = v;
    }
    retenus.push(api);
  }
  return { element: retenus.length ? element : null, retenus };
}

// Un spot : d'abord tous les modèles ensemble ; si l'API refuse, un modèle à la fois. Un modèle sans
// donnée pour ce point est « indisponible » (jamais remplacé). Renvoie { element|null, manquants:[api], raison }.
async function chargerUnSpot(nom, lac, profil, modelesApi, fetchFn) {
  try {
    const json = await jsonDe(fetchFn, construireUrls([lac], profil)[nom]);
    return { element: Array.isArray(json) ? json[0] : json, manquants: [], raison: null };
  } catch (e) {
    // Seul un HTTP 400 (un modèle ne couvre pas ce point) justifie d'essayer un modèle à la fois ; un quota
    // dépassé (429), une panne (5xx) ou le réseau coupé n'y changeraient rien et multiplieraient les requêtes.
    if (!e || e.statut !== 400) return { element: null, manquants: [], raison: e && e.message ? e.message : String(e) };
  }
  const parts = await Promise.all(modelesApi.map(async (api) => {
    try { return { api, json: await jsonDe(fetchFn, construireUrls([lac], profil, { modeles: [api] })[nom]) }; }
    catch (e) { return { api, raison: e && e.message ? e.message : String(e) }; }
  }));
  const { element, retenus } = fusionnerModeles(parts.filter((p) => p.json));
  const manquants = modelesApi.filter((a) => !retenus.includes(a));
  const premiere = parts.find((p) => p.raison);
  return { element, manquants, raison: premiere ? premiere.raison : 'réponse inexploitable' };
}

/**
 * Charge toutes les sources. Une source en échec ne casse pas les autres : elle est signalée
 * dans meta.erreurs ({ source, message }) et ses données manquent (jamais d'estimation).
 * Retour : { series, soleil, balises, meta: { horodatage: { courant, historique, balises },
 *            historiqueIndisponible, erreurs } }
 * - series : séries du run courant (decalage 0) puis de l'historique (decalage 1 à 7).
 * - historiqueIndisponible : true si R2 a échoué ; la page affiche « tendances indisponibles » et
 *   le script d'alertes n'envoie rien (core.js ne peut pas calculer de tendance).
 * - Un HTTP 400 de la requête groupée (un spot hors domaine d'un modèle) déclenche un repli : une requête par
 *   spot, puis par modèle pour un spot refusé. meta.modelesIndisponibles = [{ source, lac, modele }] ; un spot sans
 *   aucune donnée est dans meta.erreurs (source « courant:<lac> »). Cas normal : une seule requête groupée.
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
  if (cache && typeof cache.purger === 'function') cache.purger(maintenant);

  const modelesIndisponibles = [];
  const signaler = (source, e) => erreurs.push({ source, message: e && e.message ? e.message : String(e) });

  // Repli après un HTTP 400 de la requête groupée : un point hors domaine d'un modèle la fait échouer
  // en entier. Un spot à la fois (tous modèles), puis un modèle à la fois pour un spot refusé. Le
  // résultat, mis en cache sous « <source>:par-spot », est rejoué sans refaire la requête groupée.
  const normaliserParSpot = (nom, normaliserFn, donnees) => {
    const gardes = lacs.filter((_, i) => donnees.elements[i]);
    for (const e of donnees.erreurs) signaler(`${nom}:${e.lac}`, new Error(e.message));
    if (!gardes.length) throw new Error('aucun spot servi par cette source');
    const apis = (nom === 'courant' ? MODELES : MODELES_HISTORIQUE);
    for (const m of donnees.manquants) {
      const court = apis.find((a) => a.api === m.api);
      modelesIndisponibles.push({ source: nom, lac: m.lac, modele: court ? court.modele : m.api });
    }
    return normaliserFn(donnees.elements.filter(Boolean), gardes, fuseau);
  };
  const repliParSpot = async (nom, normaliserFn) => {
    const apis = (nom === 'courant' ? MODELES : MODELES_HISTORIQUE).map((m) => m.api);
    const partiels = await Promise.all(lacs.map((lac) => chargerUnSpot(nom, lac, profil, apis, fetchFn)));
    const donnees = {
      elements: partiels.map((p) => p.element),
      manquants: partiels.flatMap((p, i) => (p.element ? p.manquants : []).map((api) => ({ lac: lacs[i].id, api }))),
      erreurs: partiels.flatMap((p, i) => (p.element ? [] : [{ lac: lacs[i].id, message: p.raison }])),
    };
    const valide = normaliserParSpot(nom, normaliserFn, donnees);
    if (cache) {
      try { await cache.set(`${nom}:par-spot`, { t: maintenant, url: urls[nom], donnees }); } catch { /* sans cache */ }
    }
    return { valide, horodatage: maintenant };
  };
  const sourceGroupee = async (nom, normaliserFn) => {
    try {
      const rejoue = await entreeCache({ cle: `${nom}:par-spot`, url: urls[nom], dureeMs: DUREES_CACHE_MS[nom], cache, maintenant });
      if (rejoue) {
        try {
          resultats[nom] = normaliserParSpot(nom, normaliserFn, rejoue.donnees);
          horodatage[nom] = rejoue.t;
          return;
        } catch { /* entrée inutilisable : réseau */ }
      }
      let r;
      try {
        r = await recuperer({
          cle: nom, url: urls[nom], dureeMs: DUREES_CACHE_MS[nom], fetchFn, cache, maintenant,
          valider: (donnees) => normaliserFn(donnees, lacs, fuseau),
        });
      } catch (e) {
        if (e.statut !== 400) throw e;
        r = await repliParSpot(nom, normaliserFn);
      }
      resultats[nom] = r.valide;
      horodatage[nom] = r.horodatage;
    } catch (e) { signaler(nom, e); }
  };

  const balisesDe = async () => {
    const out = [];
    const anciens = [];
    // Une requête par identifiant de balise (deux lacs sur la même balise la partagent), à la suite :
    // la doc OpenWindMap demande de ne pas répéter une requête plus d'une fois par 60 s sans dire si
    // c'est par balise ou par client (voir docs/meteo-findings.md).
    const parId = new Map(); // id -> { reponse } | { erreur }
    for (let i = 0; i < lacs.length; i += 1) {
      const lac = lacs[i];
      if (!lac.balise || lac.balise.id === undefined || lac.balise.id === null) continue;
      const id = lac.balise.id;
      if (!parId.has(id)) {
        try {
          const { donnees, horodatage: h } = await recuperer({
            cle: `balise:${id}`, url: urlBalise(id), dureeMs: DUREES_CACHE_MS.balise,
            fetchFn, cache, maintenant,
          });
          parId.set(id, { donnees, h });
        } catch (e) { parId.set(id, { erreur: e }); }
      }
      const r = parId.get(id);
      if (r.erreur) { signaler(`balise:${lac.id}`, r.erreur); continue; }
      anciens.push(r.h);
      const b = normaliserBalise(r.donnees, lac.id);
      if (b) out[i] = b;
    }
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
          meta: { horodatage: { ...horodatage }, historiqueIndisponible: false, historiqueEnAttente: true, erreurs: [...erreurs], modelesIndisponibles: [...modelesIndisponibles] },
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
    meta: { horodatage, historiqueIndisponible: !resultats.historique, erreurs, modelesIndisponibles },
  };
}

// ---------------------------------------------------------------- spots personnels : coordonnées

const LONGUEUR_COORDONNEES_MAX = 100;
const LONGUEUR_LIEN_MAX = 2083;
const NB = '\\d+(?:[.,]\\d+)?';
const aNombre = (s) => Number(String(s).replace(',', '.'));
const coordonneesValides = (lat, lon) => (Number.isFinite(lat) && Number.isFinite(lon)
  && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 ? { lat, lon } : null);

// « 45.6652, 2.9859 » ou « 45,6652 2,9859 » (virgule décimale séparée par une espace ou un point-virgule).
function depuisDecimaux(texte) {
  // « 45,2 » seul est un nombre décimal, pas un couple : ambigu, refusé.
  if (/^[+-]?\d+,\d+$/.test(texte)) return null;
  const m = new RegExp(`^([+-]?${NB})\\s*(?:[;,]|\\s)\\s*([+-]?${NB})$`).exec(texte);
  return m ? coordonneesValides(aNombre(m[1]), aNombre(m[2])) : null;
}

// Degrés, minutes, secondes avec un point cardinal (N S E W, O = ouest) avant ou après les nombres.
function depuisDms(texte) {
  const corps = `(${NB})\\s*[°º˚]?\\s*(?:(${NB})\\s*['′’]\\s*)?(?:(${NB})\\s*(?:"|″|”|''|’’)\\s*)?`;
  const essais = [
    { re: new RegExp(`${corps}([NSEWOnsewo])(?![A-Za-z])`, 'g'), lettre: 4, d: 1 },
    { re: new RegExp(`(?<![A-Za-z])([NSEWOnsewo])\\s*${corps}`, 'g'), lettre: 1, d: 2 },
  ];
  for (const { re, lettre, d } of essais) {
    const trouves = [...texte.matchAll(re)];
    if (trouves.length !== 2) continue;
    if (texte.replace(re, '').replace(/[\s,;/]/g, '') !== '') continue; // du texte inattendu
    let lat = null;
    let lon = null;
    let ok = true;
    for (const m of trouves) {
      const l = m[lettre].toUpperCase();
      const deg = aNombre(m[d]);
      const min = m[d + 1] === undefined ? 0 : aNombre(m[d + 1]);
      const sec = m[d + 2] === undefined ? 0 : aNombre(m[d + 2]);
      if (min >= 60 || sec >= 60) { ok = false; break; }
      const valeur = deg + min / 60 + sec / 3600;
      if (l === 'N' || l === 'S') {
        if (lat !== null) ok = false;
        lat = l === 'S' ? -valeur : valeur;
      } else {
        if (lon !== null) ok = false;
        lon = l === 'W' || l === 'O' ? -valeur : valeur;
      }
    }
    if (ok && lat !== null && lon !== null) return coordonneesValides(lat, lon);
  }
  return null;
}

// Lien Google Maps ou OpenStreetMap (adresse longue) ; les liens courts (maps.app.goo.gl) demandent un
// appel réseau pour être résolus : non gérés (null).
function depuisLien(texte) {
  const h = /^https?:\/\/([^/?#\s]+)/i.exec(texte);
  if (!h) return null;
  const hote = h[1].toLowerCase().replace(/:\d+$/, '');
  const google = /(^|\.)google\.[a-z.]+$/.test(hote);
  const osm = /(^|\.)(openstreetmap\.org|osm\.org)$/.test(hote);
  if (!google && !osm) return null;
  let t = texte;
  try { t = decodeURIComponent(texte); } catch { /* garde le texte brut */ }
  const N = '(-?\\d+(?:\\.\\d+)?)';
  const motifs = [];
  if (google) {
    motifs.push(new RegExp(`!3d${N}!4d${N}`)); // le lieu lui-même, avant la vue
    motifs.push(new RegExp(`@${N},${N}`));
    motifs.push(new RegExp(`[?&](?:q|ll|query|center|sll|destination|daddr)=\\s*${N}\\s*,\\+?\\s*${N}(?![\\d.])`));
  } else {
    motifs.push(new RegExp(`[?&]mlat=${N}&(?:amp;)?mlon=${N}`));
    motifs.push(new RegExp(`[?&]lat=${N}&(?:amp;)?lon=${N}`));
    motifs.push(new RegExp(`#map=\\d+(?:\\.\\d+)?/${N}/${N}`));
  }
  for (const re of motifs) {
    const m = re.exec(t);
    if (m) return coordonneesValides(Number(m[1]), Number(m[2]));
  }
  if (osm) {
    const lat = /[?&]mlat=(-?\d+(?:\.\d+)?)/.exec(t);
    const lon = /[?&]mlon=(-?\d+(?:\.\d+)?)/.exec(t);
    if (lat && lon) return coordonneesValides(Number(lat[1]), Number(lon[1]));
  }
  return null;
}

/**
 * Coordonnées écrites par l'utilisateur -> { lat, lon } ou null. Formats : « 45.6652, 2.9859 »,
 * « 45,6652 2,9859 », « 45°39'54.7"N 2°59'09.2"E » (et variantes), lien Google Maps ou OpenStreetMap.
 * Fonction pure ; lat dans [-90, 90], lon dans [-180, 180], sinon null.
 */
export function lireCoordonnees(texte) {
  if (typeof texte !== 'string') return null;
  const t = texte.trim();
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return t.length <= LONGUEUR_LIEN_MAX ? depuisLien(t) : null;
  // Des coordonnées tiennent en moins de 100 caractères ; au-delà, l'expression des degrés, minutes et secondes
  // devient très lente (5 000 chiffres collés : plus d'une minute de gel de la page).
  if (t.length > LONGUEUR_COORDONNEES_MAX) return null;
  return depuisDecimaux(t) || depuisDms(t);
}

// ---------------------------------------------------------------- spots personnels : recherche de lieu

const URL_NOMINATIM = 'https://nominatim.openstreetmap.org/search';
export const DELAI_NOMINATIM_MS = 1000; // politique OSMF : 1 requête/s au plus
const DUREE_CACHE_LIEUX_MS = 30 * 86400000;
const MAX_RESULTATS_LIEUX = 8;

let chaineNominatim = Promise.resolve();
let dernierDepartNominatim = 0;
// File d'attente : deux départs de requête Nominatim sont toujours espacés d'au moins 1 s.
function espacerNominatim() {
  const p = chaineNominatim.then(async () => {
    const attente = dernierDepartNominatim + DELAI_NOMINATIM_MS - Date.now();
    if (attente > 0) await new Promise((resolve) => setTimeout(resolve, attente));
    dernierDepartNominatim = Date.now();
  });
  chaineNominatim = p.catch(() => {});
  return p;
}

// Résultats Nominatim (jsonv2) -> [{ nom, detail, lat, lon, type, source }], plans d'eau en tête.
function normaliserLieux(json) {
  if (!Array.isArray(json)) throw new Error('réponse de recherche inattendue');
  const lieux = [];
  for (const r of json) {
    const lat = Number(r && r.lat);
    const lon = Number(r && r.lon);
    if (!coordonneesValides(lat, lon)) continue;
    const affiche = typeof r.display_name === 'string' ? r.display_name : '';
    const nom = (typeof r.name === 'string' && r.name) || affiche.split(',')[0].trim();
    if (!nom) continue;
    const detail = affiche.startsWith(`${nom}, `) ? affiche.slice(nom.length + 2) : affiche;
    const eau = r.category === 'water' || r.category === 'natural';
    lieux.push({ lieu: { nom, detail, lat, lon, type: typeof r.type === 'string' ? r.type : '', source: 'osm' }, eau });
  }
  return [...lieux.filter((l) => l.eau), ...lieux.filter((l) => !l.eau)].map((l) => l.lieu);
}

/**
 * Recherche d'un lieu par son nom (Nominatim, OpenStreetMap). À appeler sur une action de l'utilisateur
 * (bouton), jamais à la frappe. 1 requête/s au plus ; résultats en cache 30 jours (clé : texte en minuscules,
 * espaces réduits). options : { fetchFn, cache, pays (countrycodes, ex. 'fr'), maintenant }.
 * Retour : [{ nom, detail, lat, lon, type, source: 'osm' }]. Échec : Error au message explicite.
 */
export async function chercherLieu(texte, {
  fetchFn = globalThis.fetch, cache = null, pays = null, maintenant = Date.now(),
} = {}) {
  const q = String(texte || '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (q.length < 2) return [];
  const params = new URLSearchParams({ q, format: 'jsonv2', limit: String(MAX_RESULTATS_LIEUX), 'accept-language': 'fr' });
  if (pays) params.set('countrycodes', String(pays).toLowerCase());
  const url = `${URL_NOMINATIM}?${params}`;
  const cle = `lieu:${q}${pays ? `:${String(pays).toLowerCase()}` : ''}`;
  const entree = await entreeCache({ cle, url, dureeMs: DUREE_CACHE_LIEUX_MS, cache, maintenant });
  if (entree) {
    try { return normaliserLieux(entree.donnees); } catch { /* entrée inutilisable : réseau */ }
  }
  let donnees;
  try {
    await espacerNominatim();
    donnees = await jsonDe(fetchFn, url);
  } catch (e) {
    throw new Error(`Recherche de lieu impossible (${e && e.message ? e.message : e})`);
  }
  const lieux = normaliserLieux(donnees);
  if (cache) {
    try { await cache.set(cle, { t: maintenant, url, donnees }); } catch { /* sans cache */ }
  }
  return lieux;
}

// ---------------------------------------------------------------- spots personnels : balises proches

const URL_BALISES = 'https://api.openwindmap.org/v1/live-with-meta/all';
const DUREE_CACHE_BALISES_MS = 6 * 3600000;
const INTERVALLE_BALISES_MS = 60000; // doc OpenWindMap : pas plus d'une requête par minute
const RAYON_TERRE_KM = 6371;
let dernierChargementBalises = { t: -Infinity, liste: null };

/** Remet à zéro la mémoire de la liste des balises (essais). */
export function reinitialiserBalises() { dernierChargementBalises = { t: -Infinity, liste: null }; }

/** Distance à vol d'oiseau en km (haversine). */
export function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * RAYON_TERRE_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Réponse live-with-meta/all ({ data: [...] }) -> liste compacte (la réponse brute fait ~650 Ko).
function compacterBalises(json) {
  const data = json && json.data;
  if (!Array.isArray(data)) throw new Error('liste des balises inattendue');
  const liste = [];
  for (const s of data) {
    const lat = Number(s && s.location && s.location.latitude);
    const lon = Number(s && s.location && s.location.longitude);
    if (!s || s.id === undefined || s.id === null || !coordonneesValides(lat, lon)) continue;
    const t = Date.parse(s.measurements && s.measurements.date);
    liste.push({
      id: s.id,
      nom: (s.meta && s.meta.name) || `Balise ${s.id}`,
      description: (s.meta && s.meta.description) || '',
      lat,
      lon,
      active: !!(s.status && s.status.state === 'on'),
      derniereMesure: Number.isFinite(t) ? t : null,
    });
  }
  return liste;
}

/**
 * Balises OpenWindMap à moins de `rayonKm` d'un point (profil : balise.rayon_max_km), de la plus proche à la plus
 * lointaine : [{ id, nom, description, distanceKm, active, derniereMesure (ms | null) }]. La liste complète est
 * chargée côté navigateur (cache 6 h, 1 requête/60 s au plus). Échec réseau : Error explicite.
 */
export async function balisesProches(lat, lon, {
  fetchFn = globalThis.fetch, cache = null, rayonKm, maintenant = Date.now(),
} = {}) {
  if (!coordonneesValides(lat, lon)) throw new Error('coordonnées invalides');
  if (!Number.isFinite(rayonKm) || rayonKm <= 0) throw new Error('rayonKm invalide (profil.balise.rayon_max_km)');
  let liste = null;
  const entree = await entreeCache({ cle: 'balises:liste', url: URL_BALISES, dureeMs: DUREE_CACHE_BALISES_MS, cache, maintenant });
  if (entree && Array.isArray(entree.donnees)) liste = entree.donnees;
  if (!liste && dernierChargementBalises.liste
    && maintenant - dernierChargementBalises.t >= 0 && maintenant - dernierChargementBalises.t < INTERVALLE_BALISES_MS) {
    liste = dernierChargementBalises.liste;
  }
  if (!liste) {
    try {
      liste = compacterBalises(await jsonDe(fetchFn, URL_BALISES));
    } catch (e) {
      throw new Error(`Liste des balises indisponible (${e && e.message ? e.message : e})`);
    }
    dernierChargementBalises = { t: maintenant, liste };
    if (cache) {
      try { await cache.set('balises:liste', { t: maintenant, url: URL_BALISES, donnees: liste }); } catch { /* sans cache */ }
    }
  }
  return liste
    .map((s) => ({
      id: s.id, nom: s.nom, description: s.description, distanceKm: distanceKm(lat, lon, s.lat, s.lon),
      active: s.active, derniereMesure: s.derniereMesure,
    }))
    .filter((s) => s.distanceKm <= rayonKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}
