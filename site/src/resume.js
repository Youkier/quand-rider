// resume.js : petits calculs d'affichage sur le résultat de core.js (aucune règle de décision ici).
// Les seuils d'affichage (profile.json, section « affichage ») ne changent aucun statut : ils servent seulement
// à choisir une pastille, la couleur de la date des données et l'avertissement « proche du haut ».

import { formatNombre, formatIntervalle, causesBaisse, libelleStatut } from './texte.js';

/** Série d'un lac pour un modèle et un décalage (0 = run courant), ou null. */
export function serieDe(series, lacId, modele, decalage = 0) {
  return series.find((s) => s.lac === lacId && s.modele === modele && (s.decalage ?? 0) === decalage) || null;
}

const nombres = (xs) => xs.filter((x) => typeof x === 'number' && Number.isFinite(x));

/** Catégorie de pastille d'une marge : 'confortable' (>= seuil), 'faible' (0 à < seuil), 'hors' (< 0), 'nd'. */
export function categorieMarge(marge, seuilConfortable) {
  if (typeof marge !== 'number' || !Number.isFinite(marge)) return 'nd';
  if (marge >= seuilConfortable) return 'confortable';
  return marge >= 0 ? 'faible' : 'hors';
}

/** Les données ont-elles plus de `ageMaxH` heures ? Horodatage inconnu : vrai (jamais « à jour » en silence). */
export function donneesPerimees(horodatage, maintenant, ageMaxH) {
  if (typeof horodatage !== 'number' || !Number.isFinite(horodatage)) return true;
  return maintenant - horodatage > ageMaxH * 3600000;
}

/** Direction moyenne (moyenne circulaire) de directions en degrés ; aucune direction : null. */
export function dirMoyenne(dirs) {
  const ok = nombres(dirs);
  if (!ok.length) return null;
  const rad = (d) => (d * Math.PI) / 180;
  const x = ok.reduce((a, d) => a + Math.cos(rad(d)), 0);
  const y = ok.reduce((a, d) => a + Math.sin(rad(d)), 0);
  return (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
}

/**
 * Résumé d'un créneau pour l'affichage : ailes (dans l'ordre du créneau), vent, rafales, direction, température
 * de l'air. `serie` = série (décalage 0) du modèle du créneau, pour la température (absente des évaluations de
 * core.js), ou null. Une valeur absente vaut null (affichée « indisponible »).
 */
export function resumeCreneau(creneau, serie, profil) {
  const hs = creneau.heures;
  const vents = nombres(hs.map((e) => e.vent));
  const rafs = nombres(hs.map((e) => e.rafales));
  const parT = new Map(serie ? serie.heures.map((x) => [x.t, x]) : []);
  const temps = hs.map((e) => (parT.has(e.t) ? parT.get(e.t).temp : null));
  const tempsOk = nombres(temps);
  const ailes = [];
  for (const e of hs) if (e.aile !== null && !ailes.includes(e.aile)) ailes.push(e.aile);
  return {
    ailes,
    ventMin: vents.length ? Math.min(...vents) : null,
    ventMax: vents.length ? Math.max(...vents) : null,
    rafalesMax: rafs.length ? Math.max(...rafs) : null,
    dir: dirMoyenne(hs.map((e) => e.dir)),
    tempMin: tempsOk.length === hs.length ? Math.min(...tempsOk) : null,
    tempMax: tempsOk.length === hs.length ? Math.max(...tempsOk) : null,
  };
}

/** Nom d'aile pour l'affichage : « 7 m » (taille de l'aile du profil). */
export function nomAile(profil, id) {
  const a = profil.ailes.find((x) => x.id === id);
  return a ? `${formatNombre(a.taille_m2, 1)} m` : String(id);
}

/**
 * Avertissement factuel sur un créneau : vent moyen à profil.affichage.proche_haut_aile_nd ou moins du maximum de l'aile conseillée,
 * ou rafales au-dessus de ce maximum. Ne change aucun statut. Rien à signaler : null.
 */
export function alerteAile(creneau, profil) {
  if (!creneau || !Array.isArray(creneau.heures)) return null;
  const hs = creneau.heures.filter((e) => e.aile !== null && typeof e.vent === 'number');
  if (!hs.length) return null;
  const fort = hs.reduce((a, b) => (b.vent > a.vent ? b : a));
  const aile = profil.ailes.find((a) => a.id === fort.aile);
  if (!aile) return null;
  const rafs = nombres(creneau.heures.map((e) => e.rafales));
  const rafales = rafs.length ? Math.max(...rafs) : null;
  const proche = fort.vent >= aile.vent_max_nd - profil.affichage.proche_haut_aile_nd;
  const depasse = rafales !== null && rafales > aile.vent_max_nd;
  if (!proche && !depasse) return null;
  const nom = `${formatNombre(aile.taille_m2, 1)} m`;
  const maxi = formatNombre(aile.vent_max_nd, 1);
  const raf = rafales === null ? '' : ` · rafales jusqu'à ${formatNombre(rafales)} nd`;
  return {
    proche, depasse, rafales, nom, maxi,
    texte: proche ? `Proche du haut de la ${nom} (max ${maxi} nd)${raf}`
      : `Rafales au-dessus du maximum de la ${nom} (${maxi} nd) : jusqu'à ${formatNombre(rafales)} nd`,
  };
}

/**
 * La phrase de sécurité d'une carte de créneau : une seule phrase courte, sans répétition. Par ordre de gravité :
 * orage ; statut baissé (rafales et/ou ressenti, avec le maximum de l'aile quand les rafales le dépassent) ;
 * avertissement d'aile seul (proche du haut, rafales au-dessus du maximum). Rien à signaler : null.
 * `baisse` = c.baisse de core.js ; `alerte` = alerteAile ; `orage` : vrai si la météo du créneau annonce un orage.
 */
export function phraseSecurite({ baisse = null, alerte = null, orage = false, statut = null, autres = [] } = {}) {
  if (orage) return 'Orage annoncé : ne pas naviguer.';
  const liste = causesBaisse(baisse);
  const rafalesEnCause = liste.some((x) => x.type === 'rafales');
  const suite = autres.length ? ` · ${autres.join(' · ')}` : '';
  if (liste.length) {
    // « Statut baissé de Probable à Possible : rafales jusqu'à 36 nd (max de la 7 m : 18 nd), ressenti −8 °C »
    const de = baisse.de && statut ? ` de ${libelleStatut(baisse.de)} à ${libelleStatut(statut)}` : '';
    const causes = liste.map((c) => (c.type === 'rafales' && alerte && alerte.depasse
      ? `${c.texte} (max de la ${alerte.nom} : ${alerte.maxi} nd)` : c.texte)).join(', ');
    const phrase = `Statut baissé${de} : ${causes}`;
    return (alerte && !rafalesEnCause ? `${phrase}. ${alerte.texte}` : phrase) + suite;
  }
  return alerte ? alerte.texte + suite : null;
}

/**
 * La phrase de sécurité est-elle « forte » (encadré) ? Oui : orage, statut baissé, ou rafales au-dessus du maximum de l'aile.
 * Non : simple « proche du haut de l'aile », affiché discrètement.
 */
export function securiteForte({ baisse = null, alerte = null, orage = false } = {}) {
  return !!orage || causesBaisse(baisse).length > 0 || !!(alerte && alerte.depasse);
}

// ---------------------------------------------------------------- ligne d'aile, heures regroupées

const HEURE = 3600000;
const plageAile = (a) => `${formatNombre(a.vent_min_nd, 1)}–${formatNombre(a.vent_max_nd, 1)} nd`;

/** Autres ailes qui couvrent les rafales du créneau quand elles dépassent sa plage : « la 5 m couvre 18–25 nd » (liste). */
export function ailesCouvrantRafales(creneau, profil) {
  if (!creneau || !Array.isArray(creneau.heures)) return [];
  const ids = [];
  for (const e of creneau.heures) if (e.aile !== null && !ids.includes(e.aile)) ids.push(e.aile);
  const utilisees = ids.map((id) => profil.ailes.find((a) => a.id === id)).filter(Boolean);
  const rafs = nombres(creneau.heures.map((e) => e.rafales));
  if (!utilisees.length || !rafs.length) return [];
  const rafales = Math.max(...rafs);
  if (rafales <= Math.max(...utilisees.map((a) => a.vent_max_nd))) return [];
  return profil.ailes.filter((a) => !ids.includes(a.id) && a.vent_min_nd <= rafales && rafales <= a.vent_max_nd)
    .map((a) => `la ${nomAile(profil, a.id)} couvre ${plageAile(a)}`);
}

/**
 * Ligne d'aile d'un créneau, tirée du profil : « Aile 7 m (12–18 nd) · rafales jusqu'à 21 nd, au-dessus de sa plage ·
 * la 5 m couvre 18–25 nd ». Aucun conseil : la comparaison des rafales à la plage de l'aile et le rappel des autres
 * ailes qui couvrent ces rafales. Pas d'aile : null.
 */
export function ligneAile(creneau, profil) {
  if (!creneau || !Array.isArray(creneau.heures)) return null;
  const ids = [];
  for (const e of creneau.heures) if (e.aile !== null && !ids.includes(e.aile)) ids.push(e.aile);
  const utilisees = ids.map((id) => profil.ailes.find((a) => a.id === id)).filter(Boolean);
  if (!utilisees.length) return null;
  const parts = [`${utilisees.length > 1 ? 'Ailes' : 'Aile'} ${utilisees.map((a) => `${nomAile(profil, a.id)} (${plageAile(a)})`).join(' puis ')}`];
  const rafs = nombres(creneau.heures.map((e) => e.rafales));
  if (!rafs.length) parts.push('rafales indisponibles');
  else {
    const rafales = Math.max(...rafs);
    const maxi = Math.max(...utilisees.map((a) => a.vent_max_nd));
    const dessus = rafales > maxi;
    const sa = utilisees.length > 1 ? 'la plage' : 'sa plage';
    parts.push(`rafales jusqu'à ${formatNombre(rafales)} nd, ${dessus ? `au-dessus de ${sa}` : `dans ${sa}`}`);
    if (dessus) {
      const autres = profil.ailes.filter((a) => !ids.includes(a.id) && a.vent_min_nd <= rafales && rafales <= a.vent_max_nd);
      for (const a of autres) parts.push(`la ${nomAile(profil, a.id)} couvre ${plageAile(a)}`);
    }
  }
  return parts.join(' · ');
}

const MOT_RAISON = { 'vent trop faible': 'trop faible', 'vent hors plage': 'trop fort', 'direction hors secteur': 'hors direction' };

/** Mots courts d'une heure non navigable : « trop faible », « trop fort », « hors direction » (vide si autre raison). */
export function motsRaisons(ev) {
  return ev.raisons.map((r) => MOT_RAISON[r]).filter(Boolean);
}

/**
 * Regroupe les heures consécutives de même état (créneau d'une aile, navigable mais trop court, orage, indisponible,
 * mêmes raisons de refus). `creneau` = celui à surligner (ou null). Groupe : { type, aile, mots, debut, fin (ms),
 * heures, ventMin, ventMax, rafMin, rafMax, dir }.
 */
export function grouperHeures(evaluations, creneau) {
  const dedans = (t) => !!creneau && t >= creneau.debut && t < creneau.fin;
  const groupes = [];
  for (const ev of evaluations) {
    let type;
    let mots = [];
    if (ev.orage) type = 'orage';
    else if (ev.etat === 'indisponible') type = 'indisponible';
    else if (ev.etat === 'navigable') type = dedans(ev.t) ? 'creneau' : 'court';
    else { type = 'hors'; mots = motsRaisons(ev); }
    const cle = `${type}|${ev.aile}|${mots.join('+')}`;
    const g = groupes[groupes.length - 1];
    if (g && g.cle === cle && ev.t === g.fin) { g.heures.push(ev); g.fin = ev.t + HEURE; }
    else groupes.push({ cle, type, aile: ev.aile, mots, debut: ev.t, fin: ev.t + HEURE, heures: [ev] });
  }
  for (const g of groupes) {
    const vs = nombres(g.heures.map((e) => e.vent));
    const rs = nombres(g.heures.map((e) => e.rafales));
    g.ventMin = vs.length ? Math.min(...vs) : null;
    g.ventMax = vs.length ? Math.max(...vs) : null;
    g.rafMin = rs.length ? Math.min(...rs) : null;
    g.rafMax = rs.length ? Math.max(...rs) : null;
    g.dir = dirMoyenne(g.heures.map((e) => e.dir));
    delete g.cle;
  }
  return groupes;
}

/** Pourquoi il n'y a aucun créneau, en vent : « 9–10 nd, trop faible » (heures de jour évaluées) ; rien à dire : null. */
export function resumeAucun(evaluations, profil) {
  const hs = evaluations.filter((e) => e.etat !== 'indisponible' || e.vent !== null);
  const vs = nombres(hs.map((e) => e.vent));
  if (!vs.length) return null;
  // Une heure d'orage ne doit jamais disparaître du résumé : elle compte comme raison « orage ».
  const listes = hs.filter((e) => e.vent !== null).map((e) => (e.orage ? ['orage'] : motsRaisons(e)));
  const uniques = [...new Set(listes.map((l) => l.join(' et ')))];
  let mots;
  if (uniques.length === 1 && uniques[0]) mots = uniques[0];
  else {
    const tous = [...new Set(listes.flat())];
    mots = tous.length ? tous.join(' ou ') : 'hors plage';
  }
  return `${intervalleVent(Math.min(...vs), Math.max(...vs), profil)}, ${mots}`;
}

// ---------------------------------------------------------------- vent affiché sans contredire l'état

/**
 * Texte d'un vent en nœuds. Arrondi à l'entier, sauf si l'arrondi tombe sur une borne de plage d'aile alors que la valeur
 * n'y est pas (11,6 arrondi à 12 = le minimum d'une aile, mais « trop faible ») : on ajoute alors des décimales.
 */
export function ventTexte(v, profil) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'indisponible';
  const bornes = profil.ailes.flatMap((a) => [a.vent_min_nd, a.vent_max_nd]);
  for (const d of [0, 1, 2]) {
    const r = Number(v.toFixed(d));
    if (r === v || !bornes.includes(r)) return formatNombre(v, d);
  }
  return formatNombre(v, 2);
}

/** Intervalle « 12–13 nd » (une seule valeur si les deux bornes affichées sont égales), avec la règle de ventTexte. */
export function intervalleVent(min, max, profil, unite = 'nd') {
  if (typeof min !== 'number' || typeof max !== 'number') return 'indisponible';
  const a = ventTexte(min, profil);
  const b = ventTexte(max, profil);
  return a === b ? `${a} ${unite}` : `${a}–${b} ${unite}`;
}
