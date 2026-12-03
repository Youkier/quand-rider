// resume.js : petits calculs d'affichage sur le résultat de core.js (aucune règle de décision ici).
// Les seuils d'affichage (profile.json, section « affichage ») ne changent aucun statut : ils servent seulement
// à choisir une pastille, la couleur de la date des données et l'avertissement « proche du haut ».

import { formatNombre } from './texte.js';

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
    proche, depasse, rafales,
    texte: proche ? `Proche du haut de la ${nom} (max ${maxi} nd)${raf}`
      : `Rafales au-dessus du maximum de la ${nom} (${maxi} nd) : jusqu'à ${formatNombre(rafales)} nd`,
  };
}
