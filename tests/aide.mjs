// Aide aux tests : constructeurs d'heures et de séries normalisées.
// Aucun seuil en dur : tout vient de site/config/profile.json et lakes.json.
import { readFileSync } from 'node:fs';
import { jourLocal, heureLocale } from '../site/src/core.js';

const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url), 'utf8'));
export const profil = lire('../site/config/profile.json');
export const lacs = lire('../site/config/lakes.json').lacs;
export const lac = (id) => lacs.find((l) => l.id === id);

export const H = 3600000;
export const FUSEAU = profil.fuseau;
export const vmin = Math.min(...profil.ailes.map((a) => a.vent_min_nd));
export const vmax = Math.max(...profil.ailes.map((a) => a.vent_max_nd));
export const tol = profil.direction.tolerance_deg;
// Frontière entre deux ailes : le vent max de la plus petite plage.
export const frontiere = profil.ailes.find((a) => a.id === '7m').vent_max_nd;
export const ventCentre = (id) => {
  const a = profil.ailes.find((x) => x.id === id);
  return (a.vent_min_nd + a.vent_max_nd) / 2;
};
export const CAPE = profil.orage.cape_seuil_j_kg;
export const CODE_ORAGE = profil.orage.codes_meteo_orage[0];

/** Instant (ms) de l'heure locale `h` du jour local « AAAA-MM-JJ » (heure entière). */
export function ts(jour, h) {
  const [a, m, j] = jour.split('-').map(Number);
  for (const decalage of [2, 1]) {
    const t = Date.UTC(a, m - 1, j, h) - decalage * H;
    if (jourLocal(t, FUSEAU) === jour && heureLocale(t, FUSEAU) === h) return t;
  }
  throw new Error(`heure locale inexistante : ${jour} ${h} h`);
}

/** Direction au centre du secteur n° i du lac (toujours favorable). */
export function dirFavorable(lacId, i = 0) {
  const s = lac(lacId).secteurs[i];
  const largeur = (((s.fin - s.debut) % 360) + 360) % 360;
  return (s.debut + largeur / 2) % 360;
}

/** Soleil d'un lac pour une liste de jours : lever et coucher à heures locales entières. */
export function soleil(lacId, jours, lever = 6, coucher = 21) {
  const o = {};
  for (const j of jours) o[j] = { lever: ts(j, lever), coucher: ts(j, coucher) };
  return { lac: lacId, jours: o };
}

/** Une heure normalisée, navigable par défaut sur ce lac ; `sur` remplace des champs (undefined = champ absent). */
export function heure(lacId, jour, h, sur = {}) {
  const vent = ventCentre('7m');
  const base = {
    t: ts(jour, h), vent, rafales: vent + 2, dir: dirFavorable(lacId), pluie: 0, cape: 0, code: 0, ressenti: 12,
  };
  const r = { ...base, ...sur };
  for (const k of Object.keys(r)) if (r[k] === undefined) delete r[k];
  return r;
}

/** Les 24 heures d'un jour : calme partout, sauf les heures de `bonnes` (liste de numéros) qui sont navigables. */
export function jourComplet(lacId, jour, bonnes = [], sur = {}, surBonnes = {}) {
  const hs = [];
  for (let h = 0; h < 24; h++) {
    hs.push(bonnes.includes(h)
      ? heure(lacId, jour, h, { ...sur, ...surBonnes })
      : heure(lacId, jour, h, { vent: 0, rafales: 0, ...sur }));
  }
  return hs;
}

/** Série normalisée ; `decalage` 0 = run courant, N = run d'il y a N jours (previous_dayN). */
export function serie(lacId, modele, heures, decalage = 0) {
  return { lac: lacId, modele, decalage, heures };
}

export const plage = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** Contexte de calcul pour un lac et des jours donnés. */
export function ctx(lacId, jours, extra = {}) {
  return { profil, lac: lac(lacId), soleil: soleil(lacId, jours), balise: null, maintenant: null, ...extra };
}
