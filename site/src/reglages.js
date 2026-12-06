// reglages.js : réglages du visiteur = écarts par rapport aux valeurs par défaut du dépôt.
// Stockés en localStorage sous « quand-rider.reglages » (version 4), exportables et importables en JSON.
// Les valeurs par défaut restent dans config/*.json ; la fusion est faite par core.appliquerReglages.
// Module sans DOM : le stockage est passé en paramètre (localStorage ou un faux dans les tests).
//
// Format d'un écart (tous les champs sont facultatifs) :
//   { version: 4,
//     ailes: { "7m": { vent_min_nd, vent_max_nd } },
//     direction: { tolerance_deg }, creneau: { duree_min_h },
//     spots: [
//       { id: "<id d'un lac du dépôt>", actif?: false, secteurs?: [indices de la rose, 0 = N, 1 = NNE … 15 = NNO] },
//       { id: "perso-…", nom, lat, lon, secteurs: [...], balise: <id OpenWindMap>|null, balise_nom?, balise_km?,
//         temps_route_min?, actif: booléen } ],
//     groupes?: [ { id: "groupe-…", nom (40 caractères au plus), spots: [ids de spots existants] } ] (10 au plus) }
// Version 4 : liste de spots (les 6 lacs du dépôt, jamais supprimés mais décochables et modifiables, puis les spots
// personnels du visiteur). Les alertes gardent la configuration du dépôt.
// Migration de la version 3 : `lacs_masques` devient `actif: false`, `secteurs` devient `secteurs` de chaque entrée.
// Migration de la version 2 : rien à changer (aucun secteur choisi). Version 1 : les champs `eau` (température de l'eau,
// abandonnée) et `statuts.seuil_probabilite_possible_pct` (probabilité d'ensemble, abandonnée) sont jetés.
// Les seuils de tendance ne sont pas réglables par le visiteur (profile.json seulement).

import {
  appliquerReglages, lacsEffectifs, validerConfig, indicesSecteurs, erreurIndicesSecteurs, PREFIXE_PERSO, profilAvecRoutes,
} from './core.js';

export const CLE_REGLAGES = 'quand-rider.reglages';
export const VERSION_REGLAGES = 4;
export const NOM_SPOT_MAX = 60;
export const NOM_GROUPE_MAX = 40;
export const GROUPES_MAX = 10;
/** Nombre maximal de spots en tout (lacs du dépôt compris). */
export const SPOTS_MAX = 30;
const TAILLE_MAX = 40000;

const estNombre = (x) => typeof x === 'number' && Number.isFinite(x);
const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export const ecartsVides = () => ({ version: VERSION_REGLAGES });

/** Vrai s'il n'y a aucun écart (rien à enregistrer). */
export function sansEcart(ecarts) {
  return Object.keys(ecarts).every((k) => k === 'version');
}

/**
 * Contrôle un spot personnel (formulaire ou fichier importé). Rend { spot, erreurs } : `spot` est la forme
 * enregistrée (champs reconnus seulement), null s'il y a des erreurs. `actif` absent vaut vrai.
 */
export function validerSpotPerso(brut) {
  const erreurs = [];
  if (!estObjet(brut)) return { spot: null, erreurs: ['spot : objet attendu'] };
  const connus = ['id', 'nom', 'lat', 'lon', 'secteurs', 'balise', 'balise_nom', 'balise_km', 'temps_route_min', 'actif'];
  for (const k of Object.keys(brut)) if (!connus.includes(k)) erreurs.push(`champ inconnu : ${k}`);
  const nom = typeof brut.nom === 'string' ? brut.nom.trim() : '';
  // eslint-disable-next-line no-control-regex
  if (!nom || nom.length > NOM_SPOT_MAX || /[\u0000-\u001f]/.test(nom)) erreurs.push(`nom : de 1 à ${NOM_SPOT_MAX} caractères`);
  if (!estNombre(brut.lat) || brut.lat < -90 || brut.lat > 90) erreurs.push('latitude : un nombre de -90 à 90');
  if (!estNombre(brut.lon) || brut.lon < -180 || brut.lon > 180) erreurs.push('longitude : un nombre de -180 à 180');
  const faute = erreurIndicesSecteurs(brut.secteurs);
  if (faute) erreurs.push(faute);
  const balise = brut.balise === undefined ? null : brut.balise;
  if (balise !== null && (!Number.isInteger(balise) || balise < 0)) erreurs.push('balise : identifiant entier ou aucune');
  if (brut.balise_nom !== undefined && (typeof brut.balise_nom !== 'string' || brut.balise_nom.length > NOM_SPOT_MAX)) erreurs.push('nom de la balise invalide');
  if (brut.balise_km !== undefined && (!estNombre(brut.balise_km) || brut.balise_km < 0 || brut.balise_km > 1000)) erreurs.push('distance de la balise invalide');
  if (brut.temps_route_min !== undefined && brut.temps_route_min !== null
      && (!estNombre(brut.temps_route_min) || brut.temps_route_min < 0 || brut.temps_route_min > 1440)) erreurs.push('temps de route : de 0 à 1440 minutes');
  if (brut.actif !== undefined && typeof brut.actif !== 'boolean') erreurs.push('actif : vrai ou faux');
  if (erreurs.length) return { spot: null, erreurs };
  const spot = { id: brut.id, nom, lat: Math.round(brut.lat * 1e5) / 1e5, lon: Math.round(brut.lon * 1e5) / 1e5, secteurs: [...brut.secteurs].sort((a, b) => a - b), balise, actif: brut.actif !== false };
  if (balise !== null) {
    if (brut.balise_nom !== undefined) spot.balise_nom = brut.balise_nom;
    if (brut.balise_km !== undefined) spot.balise_km = brut.balise_km;
  }
  if (estNombre(brut.temps_route_min)) spot.temps_route_min = brut.temps_route_min;
  return { spot, erreurs: [] };
}

/** Identifiant neuf d'un spot personnel : « perso- » puis 8 caractères au hasard (a-z, 0-9). */
export function nouvelIdPerso(existants = [], hasard = Math.random) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  for (;;) {
    let id = PREFIXE_PERSO;
    for (let i = 0; i < 8; i++) id += alphabet[Math.floor(hasard() * alphabet.length) % alphabet.length];
    if (!existants.includes(id)) return id;
  }
}

/**
 * Contrôle la liste `spots` d'un réglage : lacs du dépôt (actif, secteurs) et spots personnels. Rend
 * { spots, erreurs } ; `spots` est normalisée (lacs du dépôt dans l'ordre du dépôt, sans entrée sans effet,
 * puis spots personnels dans l'ordre reçu).
 */
export function validerSpots(brut, lacs) {
  const erreurs = [];
  if (!Array.isArray(brut)) return { spots: [], erreurs: ['spots : liste attendue'] };
  const depot = new Map();
  const persos = [];
  const vus = new Set();
  for (const s of brut) {
    if (!estObjet(s) || typeof s.id !== 'string') { erreurs.push('spot sans identifiant'); continue; }
    if (vus.has(s.id)) { erreurs.push(`spot en double : ${s.id}`); continue; }
    vus.add(s.id);
    const lac = lacs.find((l) => l.id === s.id);
    if (lac) {
      for (const k of Object.keys(s)) if (!['id', 'actif', 'secteurs'].includes(k)) erreurs.push(`${s.id} : champ inconnu : ${k}`);
      if (s.actif !== undefined && typeof s.actif !== 'boolean') { erreurs.push(`${s.id} : actif : vrai ou faux`); continue; }
      const e = { id: s.id };
      if (s.actif === false) e.actif = false;
      if (s.secteurs !== undefined) {
        const faute = erreurIndicesSecteurs(s.secteurs);
        if (faute) { erreurs.push(`secteurs de ${s.id} : ${faute}`); continue; }
        const tries = [...s.secteurs].sort((a, b) => a - b);
        if (JSON.stringify(tries) !== JSON.stringify(indicesParDefaut(lac))) e.secteurs = tries;
      }
      if (e.actif === false || e.secteurs) depot.set(s.id, e);
    } else if (/^perso-[a-z0-9]{1,30}$/.test(s.id)) {
      const r = validerSpotPerso(s);
      if (r.erreurs.length) erreurs.push(...r.erreurs.map((m) => `spot ${s.id} : ${m}`));
      else persos.push(r.spot);
    } else erreurs.push(`spot inconnu : ${s.id}`);
  }
  if (lacs.length + persos.length > SPOTS_MAX) erreurs.push(`au plus ${SPOTS_MAX} spots en tout (dont les ${lacs.length} spots de départ)`);
  const ordonnes = lacs.filter((l) => depot.has(l.id)).map((l) => depot.get(l.id));
  return { spots: [...ordonnes, ...persos], erreurs };
}

/**
 * Contrôle la liste `groupes` : { id, nom, spots } ; `idsSpots` = ensemble des identifiants de spots existants.
 * Rend { groupes, erreurs } (groupes normalisés : nom rogné, ids en liste sans doublon).
 */
export function validerGroupes(brut, idsSpots) {
  const erreurs = [];
  if (!Array.isArray(brut)) return { groupes: [], erreurs: ['groupes : liste attendue'] };
  if (brut.length > GROUPES_MAX) erreurs.push(`au plus ${GROUPES_MAX} groupes`);
  const groupes = [];
  const vus = new Set();
  for (const g of brut) {
    if (!estObjet(g) || Object.keys(g).some((k) => !['id', 'nom', 'spots'].includes(k))) { erreurs.push('groupe invalide'); continue; }
    const nom = typeof g.nom === 'string' ? g.nom.trim() : '';
    // eslint-disable-next-line no-control-regex
    if (!nom || nom.length > NOM_GROUPE_MAX || /[\u0000-\u001f]/.test(nom)) { erreurs.push(`groupe : nom de 1 à ${NOM_GROUPE_MAX} caractères`); continue; }
    if (typeof g.id !== 'string' || !/^groupe-[a-z0-9]{1,30}$/.test(g.id) || vus.has(g.id)) { erreurs.push(`groupe « ${nom} » : identifiant invalide ou en double`); continue; }
    vus.add(g.id);
    if (!Array.isArray(g.spots) || g.spots.some((x) => typeof x !== 'string')) { erreurs.push(`groupe « ${nom} » : liste de spots attendue`); continue; }
    if (new Set(g.spots).size !== g.spots.length) { erreurs.push(`groupe « ${nom} » : spot en double`); continue; }
    const inconnu = g.spots.find((x) => !idsSpots.has(x));
    if (inconnu !== undefined) { erreurs.push(`groupe « ${nom} » : spot inconnu (${inconnu})`); continue; }
    groupes.push({ id: g.id, nom, spots: [...g.spots] });
  }
  return { groupes, erreurs };
}

/**
 * Contrôle un objet de réglages (lu du stockage ou importé). Rend { ecarts, erreurs } : `ecarts` ne contient
 * que des champs reconnus et valides ; toute erreur est listée (l'appelant refuse alors l'ensemble).
 */
export function validerEcarts(brut, defauts, lacs) {
  const erreurs = [];
  const ecarts = ecartsVides();
  if (!estObjet(brut)) return { ecarts, erreurs: ['les réglages doivent être un objet JSON'] };
  if (![1, 2, 3, VERSION_REGLAGES].includes(brut.version)) {
    return { ecarts, erreurs: [`version de réglages non reconnue (attendu : ${VERSION_REGLAGES})`] };
  }
  const v1 = brut.version === 1;
  const idsLacs = new Set(lacs.map((l) => l.id));
  const v4 = brut.version === VERSION_REGLAGES;
  const connus = new Set(['version', 'ailes', 'direction', 'creneau']);
  if (v4) { connus.add('spots'); connus.add('groupes'); }
  else connus.add('lacs_masques'); // versions 1 à 3
  if (brut.version === 3) connus.add('secteurs');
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

  // Versions 1 à 3 : lacs masqués et secteurs par lac deviennent des entrées de la liste de spots.
  let spotsBruts = v4 ? brut.spots : undefined;
  if (!v4) {
    const entrees = new Map();
    const entree = (id) => { if (!entrees.has(id)) entrees.set(id, { id }); return entrees.get(id); };
    if (brut.lacs_masques !== undefined) {
      const l = brut.lacs_masques;
      if (!Array.isArray(l) || l.some((id) => typeof id !== 'string' || !idsLacs.has(id))) {
        erreurs.push('lacs masqués : liste d\'identifiants de lacs connus attendue');
      } else for (const id of l) entree(id).actif = false;
    }
    if (brut.secteurs !== undefined && brut.version === 3) {
      if (!estObjet(brut.secteurs)) erreurs.push('secteurs : objet attendu');
      else {
        for (const [id, indices] of Object.entries(brut.secteurs)) {
          if (!idsLacs.has(id)) { erreurs.push(`secteurs : spot inconnu (${id})`); continue; }
          entree(id).secteurs = indices;
        }
      }
    }
    if (entrees.size) spotsBruts = [...entrees.values()];
  }
  if (spotsBruts !== undefined) {
    const r = validerSpots(spotsBruts, lacs);
    erreurs.push(...r.erreurs);
    if (r.spots.length) ecarts.spots = r.spots;
  }
  if (v4 && brut.groupes !== undefined) {
    const idsSpots = new Set([...lacs.map((l) => l.id), ...(ecarts.spots || []).map((x) => x.id)]);
    const r = validerGroupes(brut.groupes, idsSpots);
    erreurs.push(...r.erreurs);
    if (r.groupes.length) ecarts.groupes = r.groupes;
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

/** Liste effective des spots (lacs du dépôt + spots personnels, cochés ou non) : core.lacsEffectifs. */
export function construireLacs(lacs, ecarts) {
  return lacsEffectifs(lacs, ecarts.spots);
}

/**
 * Configuration effective, la même pour la page et pour le script d'alertes : profil (défauts + écarts, avec les temps
 * de route des spots) et liste des spots (lacs du dépôt + spots personnels, cochés ou non). Écarts vides : le dépôt tel quel.
 * `erreurs` : problèmes des écarts (le profil par défaut est alors utilisé). Le filtre des spots cochés reste à faire
 * (lacsVisibles).
 */
export function configurationEffective(defauts, lacs, ecarts) {
  const r = construireProfil(defauts, lacs, ecarts || {});
  const effectifs = construireLacs(lacs, ecarts || {});
  return { profil: profilAvecRoutes(r.profil, effectifs), lacs: effectifs, erreurs: r.erreurs };
}

/** Points de la rose cochés par défaut pour un lac (ceux dont le centre est dans ses secteurs favorables). */
export function indicesParDefaut(lac) {
  return indicesSecteurs(lac.secteurs);
}

/** Spots cochés (ceux qui sont chargés et affichés). */
export function lacsVisibles(lacs) {
  return lacs.filter((l) => l.actif !== false);
}

/**
 * Écarts à partir des valeurs saisies dans le formulaire des réglages (seules les différences avec les défauts
 * sont gardées). saisie = { ailes:{id:{min,max}}, tolerance, duree, spots } ; `spots` (liste enregistrée) est
 * repris tel quel : la liste des spots se modifie dans l'écran « Mes spots », pas dans ce formulaire.
 */
export function ecartsDepuisSaisie(saisie, defauts) {
  const brut = ecartsVides();
  const ailes = {};
  for (const a of defauts.ailes) {
    const s = saisie.ailes && saisie.ailes[a.id];
    if (s && (s.min !== a.vent_min_nd || s.max !== a.vent_max_nd)) ailes[a.id] = { vent_min_nd: s.min, vent_max_nd: s.max };
  }
  if (Object.keys(ailes).length) brut.ailes = ailes;
  if (saisie.tolerance !== defauts.direction.tolerance_deg) brut.direction = { tolerance_deg: saisie.tolerance };
  if (saisie.duree !== defauts.creneau.duree_min_h) brut.creneau = { duree_min_h: saisie.duree };
  if (saisie.spots && saisie.spots.length) brut.spots = saisie.spots;
  if (saisie.groupes && saisie.groupes.length) brut.groupes = saisie.groupes;
  return brut;
}

// ---------------------------------------------------------------- modifier la liste de spots (fonctions pures)
// Chacune rend de nouveaux écarts (l'argument n'est pas modifié) ; la liste est normalisée par validerSpots.

function avecSpots(ecarts, lacs, spots) {
  const r = validerSpots(spots, lacs);
  const sortie = { ...ecarts };
  if (r.spots.length) sortie.spots = r.spots; else delete sortie.spots;
  // Un spot retiré de la liste est retiré des groupes.
  if (ecarts.groupes) {
    const ids = new Set([...lacs.map((l) => l.id), ...r.spots.map((x) => x.id)]);
    const groupes = ecarts.groupes.map((g) => ({ ...g, spots: g.spots.filter((x) => ids.has(x)) }));
    if (groupes.length) sortie.groupes = groupes; else delete sortie.groupes;
  }
  return { ecarts: sortie, erreurs: r.erreurs };
}

/** Entrée de la liste pour un spot (lac du dépôt ou personnel), ou { id } si le spot n'y figure pas encore. */
const entreeDe = (ecarts, id) => (ecarts.spots || []).find((s) => s.id === id) || { id };

/** Coche ou décoche un spot. */
export function definirActif(ecarts, lacs, id, actif) {
  const reste = (ecarts.spots || []).filter((s) => s.id !== id);
  const e = { ...entreeDe(ecarts, id), actif: !!actif };
  const avant = (ecarts.spots || []).findIndex((s) => s.id === id);
  if (avant >= 0) reste.splice(avant, 0, e); else reste.push(e);
  return avecSpots(ecarts, lacs, reste);
}

/** Coche ou décoche tous les spots. */
export function definirActifTous(ecarts, lacs, actif) {
  const deja = new Map((ecarts.spots || []).map((s) => [s.id, s]));
  const spots = [...lacs.map((l) => ({ ...(deja.get(l.id) || { id: l.id }), actif: !!actif })),
    ...(ecarts.spots || []).filter((s) => !lacs.some((l) => l.id === s.id)).map((s) => ({ ...s, actif: !!actif }))];
  return avecSpots(ecarts, lacs, spots);
}

/**
 * Enregistre un spot. Lac du dépôt : seuls les secteurs changent (`spot.secteurs`). Spot personnel : ajout s'il
 * n'existe pas, sinon remplacement. Refuse (erreurs) si le spot est invalide ou si la liste dépasse SPOTS_MAX.
 */
export function enregistrerSpot(ecarts, lacs, spot) {
  if (lacs.some((l) => l.id === spot.id)) {
    const spots = (ecarts.spots || []).filter((s) => s.id !== spot.id);
    spots.unshift({ ...entreeDe(ecarts, spot.id), id: spot.id, secteurs: spot.secteurs });
    return avecSpots(ecarts, lacs, spots);
  }
  const r = validerSpotPerso(spot);
  if (r.erreurs.length) return { ecarts, erreurs: r.erreurs };
  const spots = [...(ecarts.spots || [])];
  const i = spots.findIndex((s) => s.id === spot.id);
  if (i >= 0) spots[i] = r.spot; else spots.push(r.spot);
  return avecSpots(ecarts, lacs, spots);
}

// ---------------------------------------------------------------- groupes de spots

/** Identifiants des spots cochés (lacs du dépôt dans l'ordre du dépôt, puis spots personnels). */
export function selectionActuelle(ecarts, lacs) {
  return lacsEffectifs(lacs, ecarts.spots).filter((l) => l.actif).map((l) => l.id);
}

/** Identifiant du groupe dont les spots sont exactement la sélection actuelle, ou null. */
export function groupeCorrespondant(ecarts, lacs) {
  const sel = new Set(selectionActuelle(ecarts, lacs));
  const g = (ecarts.groupes || []).find((x) => x.spots.length === sel.size && x.spots.every((id) => sel.has(id)));
  return g ? g.id : null;
}

/** Identifiant neuf d'un groupe : « groupe- » puis 8 caractères au hasard. */
export function nouvelIdGroupe(existants = [], hasard = Math.random) {
  return nouvelIdPerso(existants.map((x) => x.replace(/^groupe-/, PREFIXE_PERSO)), hasard).replace(PREFIXE_PERSO, 'groupe-');
}

/** Coche exactement les spots d'un groupe et décoche tous les autres. */
export function appliquerGroupe(ecarts, lacs, idGroupe) {
  const g = (ecarts.groupes || []).find((x) => x.id === idGroupe);
  if (!g) return { ecarts, erreurs: ['groupe inconnu'] };
  const voulus = new Set(g.spots);
  const deja = new Map((ecarts.spots || []).map((s) => [s.id, s]));
  const spots = [...lacs.map((l) => ({ ...(deja.get(l.id) || { id: l.id }), actif: voulus.has(l.id) })),
    ...(ecarts.spots || []).filter((s) => !lacs.some((l) => l.id === s.id)).map((s) => ({ ...s, actif: voulus.has(s.id) }))];
  return avecSpots(ecarts, lacs, spots);
}

function avecGroupes(ecarts, lacs, groupes) {
  const ids = new Set([...lacs.map((l) => l.id), ...(ecarts.spots || []).map((x) => x.id)]);
  const r = validerGroupes(groupes, ids);
  if (r.erreurs.length) return { ecarts, erreurs: r.erreurs };
  const sortie = { ...ecarts };
  if (r.groupes.length) sortie.groupes = r.groupes; else delete sortie.groupes;
  return { ecarts: sortie, erreurs: [] };
}

/**
 * Enregistre un groupe : `groupe` = { id?, nom?, spots? }. Sans id : nouveau groupe ; sans `spots` : la sélection
 * actuelle (nouveau groupe, ou mise à jour d'un groupe existant, dont le nom est alors gardé si `nom` manque).
 */
export function enregistrerGroupe(ecarts, lacs, groupe) {
  const liste = [...(ecarts.groupes || [])];
  const i = groupe.id ? liste.findIndex((x) => x.id === groupe.id) : -1;
  if (groupe.id && i < 0) return { ecarts, erreurs: ['groupe inconnu'] };
  const spots = Array.isArray(groupe.spots) ? groupe.spots : selectionActuelle(ecarts, lacs);
  const nom = groupe.nom === undefined && i >= 0 ? liste[i].nom : groupe.nom;
  const nouveau = { id: i >= 0 ? liste[i].id : nouvelIdGroupe(liste.map((x) => x.id)), nom, spots };
  if (i >= 0) liste[i] = nouveau; else liste.push(nouveau);
  return avecGroupes(ecarts, lacs, liste);
}

/** Renomme un groupe (ses spots ne changent pas). */
export function renommerGroupe(ecarts, lacs, id, nom) {
  const g = (ecarts.groupes || []).find((x) => x.id === id);
  if (!g) return { ecarts, erreurs: ['groupe inconnu'] };
  return enregistrerGroupe(ecarts, lacs, { id, nom, spots: g.spots });
}

/** Supprime un groupe (les spots restent tels quels). */
export function supprimerGroupe(ecarts, lacs, id) {
  return avecGroupes(ecarts, lacs, (ecarts.groupes || []).filter((x) => x.id !== id));
}

/** Retire un spot personnel (un lac du dépôt ne se supprime pas : erreur). */
export function supprimerSpot(ecarts, lacs, id) {
  if (lacs.some((l) => l.id === id)) return { ecarts, erreurs: ['un spot du dépôt ne peut pas être supprimé, seulement décoché'] };
  return avecSpots(ecarts, lacs, (ecarts.spots || []).filter((s) => s.id !== id));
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
    // Migration : une v1, v2 ou v3 valide est réécrite en v4 (une fois ; un échec d'écriture est sans importance).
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
