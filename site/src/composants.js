// composants.js : éléments d'affichage partagés (badge de statut, flèche de tendance, icône d'aile, lignes de résumé).
// Aucune règle de calcul : tout vient de core.js ; ici on ne fait que dessiner. Jamais d'innerHTML.

import { h, s } from './dom.js';
import {
  libelleStatut, libelleTendance, symboleTendance, formatIntervalle, formatDirection, formatValeur,
  formatHeure, jourLong, formatNombre, formatMarge,
} from './texte.js';
import { resumeCreneau, serieDe, nomAile, intervalleVent } from './resume.js';

const FORMES = {
  go: () => [s('circle', { cx: 8, cy: 8, r: 6.5, fill: 'currentColor' })],
  probable: () => [s('path', { d: 'M8 1 L15 8 L8 15 L1 8 Z', fill: 'currentColor' })],
  possible: () => [s('path', { d: 'M8 2.2 L13.8 8 L8 13.8 L2.2 8 Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-dasharray': '3 2' })],
  doute: () => [s('path', { d: 'M8 1.5 L15.2 14 L0.8 14 Z', fill: 'currentColor' })],
  annule: () => [s('path', { d: 'M3 3 L13 13 M13 3 L3 13', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.6, 'stroke-linecap': 'round' })],
  aucun: () => [s('path', { d: 'M4 8 H12', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' })],
  indisponible: () => [
    s('rect', { x: 1.5, y: 1.5, width: 13, height: 13, rx: 2, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 }),
    s('path', { d: 'M2 10 L10 2 M6 14 L14 6', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 })],
};

/** Forme du statut seule (SVG 16 px, décorative). */
export function formeStatut(statut, taille = 16) {
  const f = FORMES[statut] || FORMES.indisponible;
  return s('svg', { class: 'forme', viewBox: '0 0 16 16', width: taille, height: taille, 'aria-hidden': 'true', focusable: 'false' }, f());
}

/** Badge de statut : forme + mot + couleur (le mot est toujours écrit). `nu` : sans fond (dans une carte déjà colorée). */
export function badge(statut, { nu = false, mot = null } = {}) {
  const st = FORMES[statut] ? statut : 'indisponible';
  const texte = mot || (st === 'indisponible' ? 'n/d' : libelleStatut(st));
  return h('span', { class: `badge badge--${st}${nu ? ' badge--nu' : ''}` }, formeStatut(st), h('span', { class: 'badge-mot' }, texte));
}

/** Sens de tendance à afficher pour une case : seulement pour Go, Probable, Possible et Doute (sinon null). */
export function sensAffiche(c) {
  return ['go', 'probable', 'possible', 'doute'].includes(c.statut) && c.tendance ? c.tendance.sens : null;
}

/** Flèche de tendance (SVG 16 px) ; `sens` null : rien (pas de flèche quand la tendance est inconnue). */
export function fleche(sens, { decorative = false } = {}) {
  if (!symboleTendance(sens)) return null;
  const angle = sens === 'hausse' ? -45 : sens === 'baisse' ? 45 : 0;
  const attr = decorative
    ? { 'aria-hidden': 'true' }
    : { role: 'img', 'aria-label': `tendance : ${libelleTendance(sens)}` };
  return s('svg', { class: `tendance tendance--${sens}`, viewBox: '0 0 16 16', width: 16, height: 16, focusable: 'false', ...attr },
    s('g', { transform: `rotate(${angle} 8 8)`, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      s('path', { d: 'M2 8 H13 M9 4 L13 8 L9 12' })));
}

/** Icône d'aile (SVG 20 px, décorative). */
export function iconeAile() {
  return s('svg', { class: 'aile-icone', viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': 'true', focusable: 'false' },
    s('path', { d: 'M1 12 C3 3 17 3 19 12 C17 14 15 11 13 12 C11 13 9 13 7 12 C5 11 3 14 1 12 Z', fill: 'currentColor' }));
}

/** Série (décalage 0) du modèle de référence d'une case, ou null. */
export function serieDeLaCase(e, c) {
  return c.modele ? serieDe(e.donnees.series, c.lac, c.modele, 0) : null;
}

/** Ailes d'une case sous forme de texte : « 7 m » ou « 7 m puis 5 m » ; sans créneau : null. */
export function texteAiles(e, c) {
  if (!c.creneau) return null;
  const r = resumeCreneau(c.creneau, serieDeLaCase(e, c), e.profil);
  return r.ailes.length ? r.ailes.map((id) => nomAile(e.profil, id)).join(' puis ') : null;
}

/** « 10 h – 18 h » (début de la première heure, fin de la dernière). */
export function plageTexte(creneau, fuseau) {
  return `${formatHeure(creneau.debut, fuseau)} – ${formatHeure(creneau.fin, fuseau)}`;
}

/** Ligne « 14–17 nd ↗ SO · 5 °C air » d'un créneau (valeurs absentes : « indisponible »). */
export function ligneVent(e, c) {
  const r = resumeCreneau(c.creneau, serieDeLaCase(e, c), e.profil);
  const vent = intervalleVent(r.ventMin, r.ventMax, e.profil);
  const dir = r.dir === null ? 'direction indisponible' : formatDirection(r.dir);
  const temp = r.tempMin === null ? 'air : indisponible' : `${formatIntervalle(r.tempMin, r.tempMax, '°C')} air`;
  return { vent, dir, temp, rafales: r.rafalesMax, ailes: r.ailes, texte: `${vent} · ${dir} · ${temp}` };
}

/** Titre court d'une case : « Aydat, samedi 13 décembre ». */
export function titreCase(e, c) {
  const lac = e.lacs.find((l) => l.id === c.lac);
  return `${lac ? lac.nom : c.lac}, ${jourLong(c.jour)}`;
}

/** Raison d'un Annulé : plus aucun modèle ne voit de créneau, alors que certains en voyaient un hier. */
export function raisonAnnule(c) {
  const hier = (c.anciensModeles || []).length;
  return `plus aucun modèle ne voit de créneau (hier : ${hier} modèle${hier > 1 ? 's' : ''} en ${hier > 1 ? 'voyaient' : 'voyait'} un)`;
}

/** Phrase de vent d'une évolution (core.js `convergence`) : « Annoncé 13 nd ; il y a 3 jours on annonçait 17 nd : ça baisse ». */
export function phraseEvolution(ev) {
  if (!ev) return null;
  const quand = ev.de === 1 ? 'hier' : `il y a ${ev.de} jours`;
  const mot = ev.sens === 'baisse' ? 'ça baisse' : ev.sens === 'monte' ? 'ça monte' : 'stable';
  return `Annoncé ${formatValeur(ev.ventVers, 'nd')} ; ${quand} on annonçait ${formatValeur(ev.ventDe, 'nd')} : ${mot}`;
}

/** Verdict : une phrase qui dit combien de modèles voient un créneau, construite à partir des modèles de la case. */
export function verdict(c) {
  const couverts = c.parModele.filter((m) => m.couvert);
  const voient = couverts.filter((m) => m.creneau);
  const n = voient.length;
  const t = couverts.length;
  const pluriel = (x) => (x > 1 ? 's' : '');
  const sens = c.tendance && c.tendance.sens;
  switch (c.statut) {
    case 'go': return n > 1
      ? `AROME confirme le créneau, ${n - 1} autre${pluriel(n - 1)} modèle${pluriel(n - 1)} sur ${t - 1} le voi${n - 1 > 1 ? 'ent' : 't'} aussi`
      : 'AROME confirme le créneau, aucun autre modèle ne le voit';
    case 'probable': return `${c.accord.modeles.length} modèles sur ${t} voient le même créneau`;
    case 'possible':
      if (n === 1) return 'Un seul modèle voit un créneau';
      if (!c.accord) return `${n} modèles voient un créneau, mais pas aux mêmes heures`;
      if (sens === null) return `${n} modèles sur ${t} voient un créneau, mais il n'y a pas de recul à cette échéance`;
      return `${n} modèles sur ${t} voient un créneau, mais il se recoupe trop peu`;
    case 'doute':
      return sens === 'baisse'
        ? `${n} modèle${pluriel(n)} sur ${t} voi${n > 1 ? 'ent' : 't'} encore un créneau, mais la prévision se dégrade`
        : `${n} modèle${pluriel(n)} sur ${t} voi${n > 1 ? 'ent' : 't'} un créneau, mais un modèle l'a perdu depuis hier`;
    case 'annule': return raisonAnnule(c).replace(/^./, (x) => x.toUpperCase());
    case 'aucun': return c.raisons.includes('jour passé') ? 'Jour passé' : 'Aucun modèle ne voit de créneau ce jour-là';
    default: return 'Prévision indisponible pour ce jour';
  }
}

/** Nom accessible complet d'une case : « Aydat, mercredi 2 décembre, Go, s'améliore, 10 h à 18 h, aile 7 m ». */
export function nomAccessible(e, c) {
  const parts = [titreCase(e, c), libelleStatut(c.statut)];
  if (sensAffiche(c)) parts.push(libelleTendance(sensAffiche(c)));
  if (c.statut === 'annule') parts.push(raisonAnnule(c));
  if (c.creneau) {
    parts.push(`${formatHeure(c.creneau.debut, e.profil.fuseau)} à ${formatHeure(c.creneau.fin, e.profil.fuseau)}`);
    const a = texteAiles(e, c);
    if (a) parts.push(`aile ${a}`);
  }
  return parts.join(', ');
}

export { formatNombre, formatValeur };
