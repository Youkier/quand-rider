// reglages.js : réglages du visiteur = écarts par rapport aux valeurs par défaut du dépôt.
// Stockés en localStorage sous « quand-rider.reglages » (version 3), exportables et importables en JSON.
// Les valeurs par défaut restent dans config/*.json ; la fusion est faite par core.appliquerReglages.
// Module sans DOM : le stockage est passé en paramètre (localStorage ou un faux dans les tests).
//
// Format d'un écart (tous les champs sont facultatifs) :
//   { version: 2,
//     ailes: { "7m": { vent_min_nd, vent_max_nd } },
//     direction: { tolerance_deg }, creneau: { duree_min_h },
//     lacs_masques: ["<id lac>"],
//     secteurs: { "<id lac>": [indices de points de la rose, 0 = N, 1 = NNE … 15 = NNO] } }
// Version 3 : secteurs favorables choisis par lac (rose des vents). Les alertes gardent les secteurs par défaut.
// Migration de la version 2 : rien à changer (aucun secteur choisi), la version est seulement relevée.
// Migration de la version 1 : les champs `eau` (température de l'eau, abandonnée) et
// `statuts.seuil_probabilite_possible_pct` (probabilité d'ensemble, abandonnée) sont jetés ; le reste est repris.
// Les seuils de tendance ne sont pas réglables par le visiteur (profile.json seulement).

import {
  appliquerReglages, appliquerReglagesLacs, validerConfig, indicesSecteurs, erreurIndicesSecteurs,
} from './core.js';

export const CLE_REGLAGES = 'quand-rider.reglages';
export const VERSION_REGLAGES = 3;
const TAILLE_MAX = 20000;

const estNombre = (x) => typeof x === 'number' && Number.isFinite(x);
const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export const ecartsVides = () => ({ version: VERSION_REGLAGES });

/** Vrai s'il n'y a aucun écart (rien à enregistrer). */
export function sansEcart(ecarts) {
  return Object.keys(ecarts).every((k) => k === 'version');
}

/**
 * Contrôle un objet de réglages (lu du stockage ou importé). Rend { ecarts, erreurs } : `ecarts` ne contient
 * que des champs reconnus et valides ; toute erreur est listée (l'appelant refuse alors l'ensemble).
 */
export function validerEcarts(brut, defauts, lacs) {
  const erreurs = [];
  const ecarts = ecartsVides();
  if (!estObjet(brut)) return { ecarts, erreurs: ['les réglages doivent être un objet JSON'] };
  if (![1, 2, VERSION_REGLAGES].includes(brut.version)) {
    return { ecarts, erreurs: [`version de réglages non reconnue (attendu : ${VERSION_REGLAGES})`] };
  }
  const v1 = brut.version === 1;
  const idsLacs = new Set(lacs.map((l) => l.id));
  const connus = new Set(['version', 'ailes', 'direction', 'creneau', 'lacs_masques']);
  if (brut.version === VERSION_REGLAGES) connus.add('secteurs');
  if (v1) { connus.add('eau'); connus.add('statuts'); } // v1 : champs abandonnés, jetés plus bas
  for (const k of Object.keys(brut)) if (!connus.has(k)) erreurs.push(`champ inconnu : ${k}`);

  const dansIntervalle = (x, min, max) => estNombre(x) && x >= min && x <= max;

  if (brut.ailes !== undefined) {
    if (!estObjet(brut.ailes)) erreurs.push('ailes : objet attendu');
    else {
      const sortie = {};
      for (const [id, v] of Object.entries(brut.ailes)) {
        if (!defauts.ailes.some((a) => a.id === id)) { erreurs.push(`aile inconnue : ${id}`); continue; }
        if (!estObjet(v) || !dansIntervalle(v.vent_min_nd, 0, 60) || !dansIntervalle(v.vent_max_nd, 0, 60)
            || v.vent_min_nd >= v.vent_max_nd) {
          erreurs.push(`aile ${id} : la plage de vent doit aller de 0 à 60 nœuds, minimum sous maximum`);
          continue;
        }
        sortie[id] = { vent_min_nd: v.vent_min_nd, vent_max_nd: v.vent_max_nd };
      }
      if (Object.keys(sortie).length) ecarts.ailes = sortie;
    }
  }
  const simple = (section, cle, ok, message) => {
    if (brut[section] === undefined) return;
    if (!estObjet(brut[section]) || !ok(brut[section][cle])) { erreurs.push(message); return; }
    ecarts[section] = { [cle]: brut[section][cle] };
  };
  simple('direction', 'tolerance_deg', (x) => dansIntervalle(x, 0, 90), 'tolérance de direction : de 0 à 90°');
  simple('creneau', 'duree_min_h', (x) => Number.isInteger(x) && x >= 1 && x <= 6, 'durée minimale : de 1 à 6 heures');

  if (brut.lacs_masques !== undefined) {
    const l = brut.lacs_masques;
    if (!Array.isArray(l) || l.some((id) => typeof id !== 'string' || !idsLacs.has(id))) {
      erreurs.push('lacs masqués : liste d\'identifiants de lacs connus attendue');
    } else {
      const uniques = [...new Set(l)];
      if (uniques.length >= lacs.length) erreurs.push('au moins un lac doit rester affiché');
      else if (uniques.length) ecarts.lacs_masques = uniques;
    }
  }

  if (brut.secteurs !== undefined && brut.version === VERSION_REGLAGES) {
    if (!estObjet(brut.secteurs)) erreurs.push('secteurs : objet attendu');
    else {
      const sortie = {};
      for (const [id, indices] of Object.entries(brut.secteurs)) {
        if (!idsLacs.has(id)) { erreurs.push(`secteurs : lac inconnu (${id})`); continue; }
        const faute = erreurIndicesSecteurs(indices);
        if (faute) { erreurs.push(`secteurs de ${id} : ${faute}`); continue; }
        sortie[id] = [...indices].sort((a, b) => a - b);
      }
      if (Object.keys(sortie).length) ecarts.secteurs = sortie;
    }
  }
  return { ecarts, erreurs };
}

/**
 * Profil effectif = valeurs par défaut + écarts (via core.appliquerReglages), puis contrôle par validerConfig.
 * En cas d'erreur, le profil par défaut est rendu avec la liste des erreurs.
 */
export function construireProfil(defauts, lacs, ecarts) {
  const sur = {};
  if (ecarts.ailes) sur.ailes = defauts.ailes.map((a) => (ecarts.ailes[a.id] ? { ...a, ...ecarts.ailes[a.id] } : a));
  for (const [section, cle] of [['direction', 'tolerance_deg'], ['creneau', 'duree_min_h']]) {
    if (ecarts[section] && cle in ecarts[section]) sur[section] = { [cle]: ecarts[section][cle] };
  }
  const profil = appliquerReglages(defauts, sur);
  const erreurs = validerConfig(profil, lacs);
  return erreurs.length ? { profil: defauts, erreurs } : { profil, erreurs: [] };
}

/** Lacs avec les secteurs choisis par le visiteur (core.appliquerReglagesLacs) ; les défauts restent intacts. */
export function construireLacs(lacs, ecarts) {
  return appliquerReglagesLacs(lacs, ecarts);
}

/** Points de la rose cochés par défaut pour un lac (ceux dont le centre est dans ses secteurs favorables). */
export function indicesParDefaut(lac) {
  return indicesSecteurs(lac.secteurs);
}

/** Lacs affichés (hors lacs masqués). */
export function lacsVisibles(lacs, ecarts) {
  const masques = new Set(ecarts.lacs_masques || []);
  return lacs.filter((l) => !masques.has(l.id));
}

/**
 * Écarts à partir des valeurs saisies dans le formulaire (seules les différences avec les défauts sont gardées).
 * saisie = { ailes:{id:{min,max}}, tolerance, duree, masques:[ids], secteurs:{id:[indices]} }.
 * `lacs` : lacs par défaut, pour reconnaître un choix de secteurs identique aux valeurs par défaut (pas d'écart).
 */
export function ecartsDepuisSaisie(saisie, defauts, lacs = []) {
  const brut = ecartsVides();
  const ailes = {};
  for (const a of defauts.ailes) {
    const s = saisie.ailes && saisie.ailes[a.id];
    if (s && (s.min !== a.vent_min_nd || s.max !== a.vent_max_nd)) ailes[a.id] = { vent_min_nd: s.min, vent_max_nd: s.max };
  }
  if (Object.keys(ailes).length) brut.ailes = ailes;
  if (saisie.tolerance !== defauts.direction.tolerance_deg) brut.direction = { tolerance_deg: saisie.tolerance };
  if (saisie.duree !== defauts.creneau.duree_min_h) brut.creneau = { duree_min_h: saisie.duree };
  if (saisie.masques && saisie.masques.length) brut.lacs_masques = saisie.masques;
  const secteurs = {};
  for (const lac of lacs) {
    const choix = saisie.secteurs && saisie.secteurs[lac.id];
    if (!Array.isArray(choix)) continue;
    const tries = [...choix].sort((a, b) => a - b);
    if (JSON.stringify(tries) !== JSON.stringify(indicesParDefaut(lac))) secteurs[lac.id] = tries;
  }
  if (Object.keys(secteurs).length) brut.secteurs = secteurs;
  return brut;
}

// ---------------------------------------------------------------- stockage, export, import

/** Lit les réglages du stockage. Toute erreur (stockage absent, JSON abîmé, valeur invalide) : valeurs par défaut. */
export function lireReglages(stockage, defauts, lacs) {
  try {
    if (!stockage) return { ecarts: ecartsVides(), erreurs: [] };
    const texte = stockage.getItem(CLE_REGLAGES);
    if (texte === null || texte === undefined) return { ecarts: ecartsVides(), erreurs: [] };
    if (texte.length > TAILLE_MAX) throw new Error('trop long');
    const brut = JSON.parse(texte);
    const r = validerEcarts(brut, defauts, lacs);
    if (r.erreurs.length) return { ecarts: ecartsVides(), erreurs: r.erreurs };
    // Migration : une v1 ou v2 valide est réécrite en v3 (une fois ; un échec d'écriture est sans importance).
    if (brut.version !== VERSION_REGLAGES) ecrireReglages(stockage, r.ecarts);
    return r;
  } catch {
    return { ecarts: ecartsVides(), erreurs: ['réglages enregistrés illisibles : valeurs par défaut utilisées'] };
  }
}

/** Enregistre les écarts (rien à enregistrer : la clé est retirée). Vrai si le stockage a accepté. */
export function ecrireReglages(stockage, ecarts) {
  try {
    if (!stockage) return false;
    if (sansEcart(ecarts)) stockage.removeItem(CLE_REGLAGES);
    else stockage.setItem(CLE_REGLAGES, JSON.stringify(ecarts));
    return true;
  } catch { return false; }
}

/** JSON d'export (lisible, avec retours à la ligne). */
export function exporterReglages(ecarts) {
  return JSON.stringify(ecarts, null, 2) + '\n';
}

/** Lit un JSON importé : { ecarts, erreurs } ; une seule erreur suffit à refuser tout l'import. */
export function importerReglages(texte, defauts, lacs) {
  if (typeof texte !== 'string' || texte.length > TAILLE_MAX) {
    return { ecarts: ecartsVides(), erreurs: ['fichier absent ou trop volumineux'] };
  }
  let brut;
  try { brut = JSON.parse(texte); } catch { return { ecarts: ecartsVides(), erreurs: ['ce fichier n\'est pas du JSON valide'] }; }
  const r = validerEcarts(brut, defauts, lacs);
  if (!r.erreurs.length) {
    const test = construireProfil(defauts, lacs, r.ecarts);
    if (test.erreurs.length) return { ecarts: ecartsVides(), erreurs: test.erreurs };
  }
  return r;
}
