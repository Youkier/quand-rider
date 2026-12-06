// composants.js : éléments d'affichage partagés (badge de statut, flèche de tendance, icône d'aile, lignes de résumé).
// Aucune règle de calcul : tout vient de core.js ; ici on ne fait que dessiner. Jamais d'innerHTML.

import { h, s } from './dom.js';
import {
  libelleStatut, libelleTendance, symboleTendance, formatIntervalle, formatDirection, formatValeur,
  formatHeure, jourLong, formatNombre, formatMarge, phraseMeteo, libelleCiel, libellePalier, libellePalierCourt, messagePalier,
  formatTemp, phraseBaisse,
} from './texte.js';
import { dansSecteurs, indicesSecteurs, POINTS_ROSE, PAS_ROSE_DEG, meteoCreneau } from './core.js';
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

/** Ligne « 14–17 nd · SO » d'un créneau (valeurs absentes : « indisponible »). La météo a sa propre ligne (ligneMeteo). */
export function ligneVent(e, c) {
  const r = resumeCreneau(c.creneau, serieDeLaCase(e, c), e.profil);
  const vent = intervalleVent(r.ventMin, r.ventMax, e.profil);
  const dir = r.dir === null ? 'direction indisponible' : formatDirection(r.dir);
  return { vent, dir, rafales: r.rafalesMax, ailes: r.ailes, texte: `${vent} · ${dir}` };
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

/**
 * Phrase de vent d'une évolution (core.js `convergence`) : « Moyenne de 4 modèles sur le créneau : 10 nd aujourd'hui, contre 8 nd
 * il y a 3 jours (vent : ça monte) ». Source : `evolution` = vent moyen, sur les heures du créneau, des `nb` modèles qui ont une
 * prévision aujourd'hui et il y a `de` jours (ce n'est donc pas le vent du seul modèle affiché en haut).
 */
export function phraseEvolution(ev) {
  if (!ev) return null;
  const quand = ev.de === 1 ? 'hier' : `il y a ${ev.de} jours`;
  const mot = ev.sens === 'baisse' ? 'ça baisse' : ev.sens === 'monte' ? 'ça monte' : 'stable';
  const qui = ev.nb > 1 ? `Moyenne de ${ev.nb} modèles sur le créneau` : 'Un seul modèle, sur le créneau';
  return `${qui} : ${formatValeur(ev.ventVers, 'nd')} aujourd'hui, contre ${formatValeur(ev.ventDe, 'nd')} ${quand} (vent : ${mot})`;
}

/** Verdict : une phrase qui dit combien de modèles voient un créneau, construite à partir des modèles de la case. */
export function verdict(c, { enAttente = false } = {}) {
  const couverts = c.parModele.filter((m) => m.couvert);
  const voient = couverts.filter((m) => m.creneau);
  const n = voient.length;
  const t = couverts.length;
  const pluriel = (x) => (x > 1 ? 's' : '');
  const sens = c.tendance && c.tendance.sens;
  // Statut baissé par les conditions extrêmes : les modèles se lisent d'après le statut d'origine ; la baisse a sa propre ligne.
  switch (c.baisse ? c.baisse.de : c.statut) {
    case 'go': return n > 1
      ? `AROME confirme le créneau, ${n - 1} autre${pluriel(n - 1)} modèle${pluriel(n - 1)} sur ${t - 1} le voi${n - 1 > 1 ? 'ent' : 't'} aussi`
      : 'AROME confirme le créneau, aucun autre modèle ne le voit';
    case 'probable': return `${c.accord.modeles.length} modèles sur ${t} voient le même créneau`;
    case 'possible':
      if (n === 1) return 'Un seul modèle voit un créneau';
      if (!c.accord) return `${n} modèles voient un créneau, mais pas aux mêmes heures`;
      if (sens === null && enAttente) return `${n} modèles sur ${t} voient un créneau ; tendances en cours de chargement`;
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
  const parts = [titreCase(e, c), c.statut === 'aucun' ? 'pas de créneau' : libelleStatut(c.statut)];
  const baisse = phraseBaisse(c.baisse);
  if (baisse) parts.push(baisse);
  if (sensAffiche(c)) parts.push(libelleTendance(sensAffiche(c)));
  if (c.statut === 'annule') parts.push(raisonAnnule(c));
  if (c.creneau) {
    parts.push(`${formatHeure(c.creneau.debut, e.profil.fuseau)} à ${formatHeure(c.creneau.fin, e.profil.fuseau)}`);
    const a = texteAiles(e, c);
    if (a) parts.push(`aile ${a}`);
  }
  return parts.join(', ');
}

// ---------------------------------------------------------------- rose des vents

const ROSE_C = 60; // centre du dessin (viewBox 0 0 120 120)
const pointRose = (rayon, deg) => {
  const a = (deg * Math.PI) / 180;
  return [ROSE_C + rayon * Math.sin(a), ROSE_C - rayon * Math.cos(a)];
};
const nombreSvg = (x) => String(Math.round(x * 100) / 100);

/** Secteur annulaire (anneau entre deux rayons) centré sur le point i de la rose, avec une fine séparation. */
function cheminSecteur(i, rayonInt, rayonExt, ecartDeg = 1.2) {
  const a0 = i * PAS_ROSE_DEG - PAS_ROSE_DEG / 2 + ecartDeg / 2;
  const a1 = i * PAS_ROSE_DEG + PAS_ROSE_DEG / 2 - ecartDeg / 2;
  const [x0, y0] = pointRose(rayonExt, a0);
  const [x1, y1] = pointRose(rayonExt, a1);
  const [x2, y2] = pointRose(rayonInt, a1);
  const [x3, y3] = pointRose(rayonInt, a0);
  const f = nombreSvg;
  return `M${f(x0)} ${f(y0)} A${rayonExt} ${rayonExt} 0 0 1 ${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)} A${rayonInt} ${rayonInt} 0 0 0 ${f(x3)} ${f(y3)} Z`;
}

const LETTRES_ROSE = { 0: 'N', 4: 'E', 8: 'S', 12: 'O' };

function lettresRose(police) {
  return Object.entries(LETTRES_ROSE).map(([i, lettre]) => {
    const [x, y] = pointRose(52, Number(i) * PAS_ROSE_DEG);
    return s('text', { x: nombreSvg(x), y: nombreSvg(y + police * 0.36), class: 'rose-lettre', 'font-size': police, 'text-anchor': 'middle', 'aria-hidden': 'true' }, lettre);
  });
}

/**
 * Rose des vents (SVG, 16 secteurs), d'où vient le vent. Secteurs favorables du lac en plein ; élargissement dû à la
 * tolérance en clair avec contour en tirets ; le reste en creux. La flèche (facultative) part de la direction prévue et
 * va vers le centre. Le test « dans un secteur » est celui de core.js (dansSecteurs). Rôle `img`, description dite.
 * `secteurs` : secteurs du lac ([{ debut, fin }]), `tolerance` : degrés, `dir` : degrés ou null.
 */
export function roseDesVents({ secteurs, tolerance = 0, dir = null, taille = 96, titre = 'Rose des vents' }) {
  const fav = new Set(indicesSecteurs(secteurs, 0));
  const large = new Set(indicesSecteurs(secteurs, tolerance));
  const secteursSvg = POINTS_ROSE.map((_, i) => s('path', {
    d: cheminSecteur(i, 22, 42),
    class: `rose-sect ${fav.has(i) ? 'rose-sect--fav' : large.has(i) ? 'rose-sect--tol' : 'rose-sect--non'}`,
  }));
  const noms = (ens) => POINTS_ROSE.filter((_, i) => ens.has(i)).join(', ');
  const toleres = new Set([...large].filter((i) => !fav.has(i)));
  let phrase;
  const aDir = typeof dir === 'number' && Number.isFinite(dir);
  if (!aDir) phrase = 'Direction prévue indisponible.';
  else {
    const dedans = dansSecteurs(dir, secteurs, tolerance);
    phrase = `Vent prévu ${formatDirection(dir)}, ${dedans ? 'dans une direction favorable' : 'hors des directions favorables'}.`;
  }
  const desc = `${phrase} Directions favorables du spot : ${noms(fav) || 'aucun'}${toleres.size ? `, plus ${noms(toleres)} avec la tolérance` : ''}.`;
  let fleche = null;
  if (aDir) {
    fleche = s('g', { class: 'rose-fleche', transform: `rotate(${nombreSvg(dir)} ${ROSE_C} ${ROSE_C})`, 'aria-hidden': 'true' },
      s('path', { d: `M${ROSE_C} 21 V50 M${ROSE_C - 8} 40 L${ROSE_C} 52 L${ROSE_C + 8} 40`, class: 'rose-fleche-halo' }),
      s('path', { d: `M${ROSE_C} 21 V50 M${ROSE_C - 8} 40 L${ROSE_C} 52 L${ROSE_C + 8} 40`, class: 'rose-fleche-trait' }));
  }
  return s('svg', { class: 'rose', viewBox: '0 0 120 120', width: taille, height: taille, role: 'img', focusable: 'false' },
    s('title', {}, titre), s('desc', {}, desc), ...secteursSvg, ...lettresRose(15), fleche);
}

/**
 * Rose à cliquer (réglages) : chaque point est une case à cocher (clic, Espace ou Entrée). `coches` : ensemble d'indices ;
 * `surBascule(i)` est appelé au changement (la rose n'a aucun état propre : l'appelant la redessine).
 * Zone de clic élargie vers l'extérieur pour viser du doigt ; une coche ✓ s'ajoute à la couleur.
 */
export function roseChoix({ coches, surBascule, taille = 300, titre = 'Choix des directions favorables' }) {
  const groupes = POINTS_ROSE.map((nom, i) => {
    const coche = coches.has(i);
    const [cx, cy] = pointRose(31, i * PAS_ROSE_DEG);
    const g = s('g', {
      role: 'checkbox', tabindex: 0, 'data-i': i, 'aria-checked': coche ? 'true' : 'false',
      'aria-label': `${nom}, ${formatNombre(i * PAS_ROSE_DEG, 1)} degrés`, class: `rose-case${coche ? ' rose-case--coche' : ''}`,
    },
    s('path', { d: cheminSecteur(i, 18, 44), class: `rose-sect ${coche ? 'rose-sect--fav' : 'rose-sect--non'}` }),
    coche ? s('path', {
      d: `M${nombreSvg(cx - 3.4)} ${nombreSvg(cy)} L${nombreSvg(cx - 0.8)} ${nombreSvg(cy + 2.8)} L${nombreSvg(cx + 3.6)} ${nombreSvg(cy - 3)}`,
      class: 'rose-coche', 'aria-hidden': 'true',
    }) : null,
    s('path', { d: cheminSecteur(i, 14, 60, 0.4), class: 'rose-zone' }));
    g.addEventListener('click', () => surBascule(i));
    g.addEventListener('keydown', (ev) => {
      if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); surBascule(i); }
    });
    return g;
  });
  return s('svg', { class: 'rose rose--choix', viewBox: '0 0 120 120', width: taille, height: taille, role: 'group', 'aria-label': titre, focusable: 'false' },
    ...groupes, ...lettresRose(11));
}

// ---------------------------------------------------------------- météo visuelle : pictos et bonhomme

const TRAIT = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
const CHEMIN_NUAGE = 'M7 18 H17.2 A3.6 3.6 0 0 0 17.4 10.8 A5.4 5.4 0 0 0 7 12.1 A3.1 3.1 0 0 0 7 18 Z';
const nuage = (dy = 0, extra = {}) => s('g', { transform: `translate(0 ${dy})` }, s('path', { d: CHEMIN_NUAGE, ...TRAIT, ...extra }));

const PICTOS_CIEL = {
  clair: () => [
    s('circle', { cx: 12, cy: 12, r: 4.2, ...TRAIT }),
    s('path', { d: 'M12 2.8 V5 M12 19 V21.2 M2.8 12 H5 M19 12 H21.2 M5.5 5.5 L7 7 M17 17 L18.5 18.5 M18.5 5.5 L17 7 M7 17 L5.5 18.5', ...TRAIT })],
  nuageux: () => [nuage(0)],
  pluie: () => [nuage(-3), s('path', { d: 'M8.5 18.5 L7.5 21.5 M12.5 18.5 L11.5 21.5 M16.5 18.5 L15.5 21.5', ...TRAIT, 'stroke-width': 2 })],
  bruine: () => [nuage(-3), s('path', { d: 'M8 19.5 V19.6 M12 21 V21.1 M16 19.5 V19.6', ...TRAIT, 'stroke-width': 2.8 })],
  neige: () => [nuage(-3), s('path', { d: 'M8 18.8 V21.8 M6.5 20.3 H9.5 M12 18.8 V21.8 M10.5 20.3 H13.5 M16 18.8 V21.8 M14.5 20.3 H17.5', ...TRAIT, 'stroke-width': 1.5 })],
  brouillard: () => [s('path', { d: 'M5 8 H16 M3.5 12 H20.5 M6 16 H19 M9 20 H17', ...TRAIT, 'stroke-width': 2 })],
  orage: () => [nuage(-3), s('path', { d: 'M13 14 L9.2 19.4 H12.6 L11 23 L16 17.2 H12.4 Z', fill: 'currentColor', stroke: 'currentColor', 'stroke-width': 0.6, 'stroke-linejoin': 'round' })],
  nd: () => [nuage(0, { 'stroke-dasharray': '2.6 2.4' })],
};

/** Picto du ciel (SVG 24 px, décoratif : le mot « Dégagé », « Pluie »... est toujours écrit à côté). Ciel inconnu : nuage en pointillé. */
export function pictoCiel(ciel, taille = 24) {
  const k = PICTOS_CIEL[ciel] ? ciel : 'nd';
  return s('svg', { class: `picto picto--ciel picto--${k}`, viewBox: '0 0 24 24', width: taille, height: taille, 'aria-hidden': 'true', focusable: 'false' }, ...PICTOS_CIEL[k]());
}

// Pictos du froid : soleil (Doux), demi-soleil sur l'horizon (Frais), un flocon (Ça caille), deux flocons (Gelé).
const arrondi = (x) => Math.round(x * 100) / 100;
const branchesFlocon = (cx, cy, r) => {
  const dx = arrondi(r * 0.866);
  const dy = arrondi(r / 2);
  return `M${cx} ${cy - r} V${cy + r} M${arrondi(cx - dx)} ${cy - dy} L${arrondi(cx + dx)} ${cy + dy} M${arrondi(cx + dx)} ${cy - dy} L${arrondi(cx - dx)} ${cy + dy}`;
};
const soleilPlein = () => [
  s('circle', { cx: 12, cy: 12, r: 4.6, fill: 'currentColor', stroke: 'currentColor', 'stroke-width': 1 }),
  s('path', { d: 'M12 2.5 V5.2 M12 18.8 V21.5 M2.5 12 H5.2 M18.8 12 H21.5 M5.3 5.3 L7.2 7.2 M16.8 16.8 L18.7 18.7 M18.7 5.3 L16.8 7.2 M7.2 16.8 L5.3 18.7', ...TRAIT, 'stroke-width': 2 })];
const demiSoleil = () => [
  s('path', { d: 'M6.6 17 A5.4 5.4 0 0 1 17.4 17 Z', fill: 'currentColor', stroke: 'currentColor', 'stroke-width': 1, 'stroke-linejoin': 'round' }),
  s('path', { d: 'M12 4.5 V7 M4.4 8.8 L6.2 10.4 M19.6 8.8 L17.8 10.4 M2.8 14 H4.6 M19.4 14 H21.2', ...TRAIT, 'stroke-width': 2 }),
  s('path', { d: 'M2.5 20 H21.5', ...TRAIT, 'stroke-width': 2 })];
const PICTOS_FROID = {
  doux: soleilPlein,
  frais: demiSoleil,
  caille: () => [s('path', { d: branchesFlocon(12, 12, 9.5), ...TRAIT, 'stroke-width': 2.2 })],
  gele: () => [
    s('path', { d: branchesFlocon(8.5, 14.5, 6.6), ...TRAIT, 'stroke-width': 2.2 }),
    s('path', { d: branchesFlocon(17.5, 6.5, 4.3), ...TRAIT, 'stroke-width': 2 })],
};

/** Picto du froid (SVG 24 px, décoratif) : soleil (Doux), demi-soleil (Frais), un flocon (Ça caille), deux flocons (Gelé). */
export function pictoFroid(palier, taille = 24) {
  const k = PICTOS_FROID[palier] ? palier : null;
  const dessin = k ? PICTOS_FROID[k]() : [s('path', { d: 'M5 12 H19', ...TRAIT, 'stroke-dasharray': '2.6 2.4' })];
  return s('svg', { class: `picto picto--froid picto--${k || 'nd'}`, viewBox: '0 0 24 24', width: taille, height: taille, 'aria-hidden': 'true', focusable: 'false' }, ...dessin);
}

/** Pastille du palier : picto, nom et teinte du palier ; le mot porte l'information. `court` : nom abrégé (bons plans). */
export function pastillePalier(palier, { court = false } = {}) {
  const k = PALIERS_CONNUS.includes(palier) ? palier : 'nd';
  return h('span', { class: `palier-puce palier--${k}` }, pictoFroid(palier, 18),
    h('span', {}, court ? libellePalierCourt(palier) : libellePalier(palier)));
}
const PALIERS_CONNUS = ['doux', 'frais', 'caille', 'gele'];

const rect = (x, y, w, hh, classe, rx = 6, extra = {}) => s('rect', { x, y, width: w, height: hh, rx, class: classe, ...extra });
const FLOCON = (x, y) => s('path', { d: `M${x} ${y - 6} V${y + 6} M${x - 5.2} ${y - 3} L${x + 5.2} ${y + 3} M${x + 5.2} ${y - 3} L${x - 5.2} ${y + 3}`, class: 'bh-flocon' });

/**
 * Bonhomme illustré (SVG), dont la tenue suit le palier : t-shirt et short (Doux), combi (Frais), combi, bonnet et gants
 * (Ça caille), plus cagoule, nez rouge, frissons et flocons (Gelé). Décoratif : le palier est écrit à côté.
 */
export function bonhomme(palier, taille = 120) {
  const long = palier !== 'doux';
  const bonnet = palier === 'caille' || palier === 'gele';
  const gele = palier === 'gele';
  const tenue = long ? 'bh bh-combi' : 'bh bh-tshirt';
  const bras = (x, rot, cx) => s('g', { transform: `rotate(${rot} ${cx} 58)` },
    rect(x, 56, 13, 40, 'bh bh-peau'),
    rect(x, 56, 13, long ? 40 : 15, tenue),
    s('circle', { cx: x + 6.5, cy: 98, r: 7, class: bonnet ? 'bh bh-gant' : 'bh bh-peau' }));
  let bouche;
  if (palier === 'doux') bouche = s('path', { d: 'M52 40 Q60 48 68 40', class: 'bh-ligne' });
  else if (palier === 'frais') bouche = s('path', { d: 'M54 42 H66', class: 'bh-ligne' });
  else if (palier === 'caille') bouche = s('path', { d: 'M52 43 Q56 39 60 43 T68 43', class: 'bh-ligne' });
  else bouche = s('path', { d: 'M52 43 L55 39 L58 43 L61 39 L64 43 L67 39', class: 'bh-ligne' });
  const yeux = palier === 'doux'
    ? s('path', { d: 'M48 29 H58 M62 29 H72 M50 29 L52 25 M70 29 L68 25', class: 'bh-lunettes' })
    : [s('circle', { cx: 53, cy: 29, r: 2.2, class: 'bh-oeil' }), s('circle', { cx: 67, cy: 29, r: 2.2, class: 'bh-oeil' })];
  return s('svg', { class: `bonhomme bonhomme--${palier || 'nd'}`, viewBox: '0 0 120 150', width: taille, height: Math.round(taille * 1.25), 'aria-hidden': 'true', focusable: 'false' },
    // jambes et pieds
    rect(46, 98, 13, 42, 'bh bh-peau'), rect(61, 98, 13, 42, 'bh bh-peau'),
    long ? [rect(46, 98, 13, 42, tenue), rect(61, 98, 13, 42, tenue)] : rect(44, 96, 32, 18, 'bh bh-short', 5),
    s('ellipse', { cx: 51, cy: 142, rx: 10, ry: 5, class: 'bh bh-pied' }), s('ellipse', { cx: 69, cy: 142, rx: 10, ry: 5, class: 'bh bh-pied' }),
    // torse, bras
    rect(42, 54, 36, 50, tenue, 10),
    bras(26, 12, 32), bras(81, -12, 88),
    // tête
    s('circle', { cx: 60, cy: 32, r: 17, class: 'bh bh-peau' }),
    yeux, bouche,
    gele ? s('circle', { cx: 60, cy: 36, r: 3, class: 'bh bh-nez' }) : null,
    gele ? rect(43, 46, 34, 10, 'bh bh-cagoule', 5) : null,
    bonnet ? [s('path', { d: 'M43 28 A17 17 0 0 1 77 28 Z', class: 'bh bh-bonnet' }), rect(42, 24, 36, 8, 'bh bh-bonnet', 4), s('circle', { cx: 60, cy: 11, r: 6, class: 'bh bh-bonnet' })] : null,
    gele ? [FLOCON(16, 28), FLOCON(104, 40), FLOCON(14, 96), FLOCON(106, 104),
      s('path', { d: 'M10 60 q-4 4 0 8 M110 66 q4 4 0 8', class: 'bh-ligne bh-frisson' })] : null,
    palier === 'doux' ? [s('circle', { cx: 100, cy: 20, r: 8, class: 'bh bh-soleil' }),
      s('path', { d: 'M100 6 V9 M100 31 V34 M86 20 H89 M111 20 H114 M90 10 L92 12 M108 28 L110 30 M110 10 L108 12 M90 30 L92 28', class: 'bh-ligne bh-rayon' })] : null);
}

/**
 * Ligne météo d'un créneau (carte « Meilleur créneau », détail) : picto du ciel et son mot, température et ressenti, pastille du
 * palier et son message, pluie, puis le modèle. `m` = core.meteoCreneau (ou null : rien).
 */
export function ligneMeteo(m, fuseau, { masquerCiel = false } = {}) {
  const p = phraseMeteo(m, fuseau, { masquerCiel });
  if (!p) return null;
  return h('span', { class: 'meteo' },
    h('span', { class: 'meteo-ligne' },
      p.ciel ? h('span', { class: 'meteo-ciel' }, pictoCiel(m.averseVers !== null ? 'pluie' : m.ciel, 22), h('span', {}, p.ciel)) : null,
      h('span', { class: 'meteo-temp' }, p.temp, p.ressenti ? `, ${p.ressenti}` : null),
      m.palier ? h('span', { class: 'meteo-froid' }, pastillePalier(m.palier), h('span', { class: 'meteo-message' }, p.message)) : null),
    h('span', { class: 'meteo-sous' }, [p.pluie, p.modele, p.inconnues].filter(Boolean).join(' · ')));
}

/**
 * Météo « en gros » d'une carte de créneau : picto et mot du ciel, puis le froid sur une seule ligne
 * (« −2 °C, ressenti −8 °C · [Gelé] »). `m` = core.meteoCreneau ; null : rien.
 */
export function meteoGros(m, fuseau, { masquerCiel = false } = {}) {
  const p = phraseMeteo(m, fuseau, { masquerCiel });
  if (!p) return null;
  return h('span', { class: 'carte-meteo' },
    p.ciel ? h('span', { class: 'chip meteo-ciel' }, pictoCiel(m.averseVers !== null ? 'pluie' : m.ciel, 22), h('span', {}, p.ciel)) : null,
    // Température et ressenti dans une pastille ; le palier se lit juste après (ce n'est pas de la glace sur l'eau).
    h('span', { class: 'chip' }, p.temp, p.ressenti ? `, ${p.ressenti}` : null),
    m.palier ? h('span', { class: 'carte-ressenti' },
      h('span', { class: 'sr' }, 'froid ressenti : '), pastillePalier(m.palier)) : null);
}

// ---------------------------------------------------------------- vent en grand, manche à air

/** Nombre d'anneaux de la manche à air (dessin : 5 bandes au plus). */
export const ANNEAUX_MANCHE = 5;

/**
 * Niveau de vent 0 à 5 pour la manche à air et la bande du tableau, lu dans le profil : la plage va du minimum au maximum
 * des plages d'ailes (profil.ailes). Sous le minimum : 0 ; ensuite 1 à 5 par cinquièmes de la plage. Affichage seulement.
 */
export function niveauVent(v, profil) {
  if (typeof v !== 'number' || !Number.isFinite(v) || !profil || !profil.ailes || !profil.ailes.length) return null;
  const vmin = Math.min(...profil.ailes.map((a) => a.vent_min_nd));
  const vmax = Math.max(...profil.ailes.map((a) => a.vent_max_nd));
  if (v < vmin) return 0;
  if (v >= vmax || vmax <= vmin) return ANNEAUX_MANCHE;
  return 1 + Math.min(ANNEAUX_MANCHE - 1, Math.floor(((v - vmin) / (vmax - vmin)) * ANNEAUX_MANCHE));
}

/** Manche à air décorative (SVG) : plus le vent est fort, plus il y a d'anneaux gonflés et plus elle est horizontale. */
export function mancheAAir(niveau) {
  if (niveau === null || niveau === undefined) return null;
  const k = Math.max(1, niveau);
  const mou = niveau === 0 ? 0.4 : 1;
  const affaissement = 85 * (1 - niveau / ANNEAUX_MANCHE);
  const segments = [];
  for (let i = 0; i < k; i += 1) {
    const x0 = i * 11;
    const x1 = x0 + 11;
    const h0 = (7.5 - i * 1) * mou;
    const h1 = (7.5 - (i + 1) * 1) * mou;
    segments.push(s('path', { d: `M${x0} ${-h0} L${x1} ${-h1} L${x1} ${h1} L${x0} ${h0} Z`, class: `manche-bande manche-bande--${i % 2 ? 'b' : 'a'}` }));
  }
  return s('svg', { class: 'manche', viewBox: '0 0 68 50', width: 68, height: 50, 'aria-hidden': 'true', focusable: 'false' },
    s('path', { d: 'M7 4 V48', class: 'manche-mat' }),
    s('g', { transform: `translate(7 9) rotate(${affaissement})` }, ...segments));
}

/** Pastille de direction : petite flèche (vers où va le vent) et le point cardinal écrit. */
function pastilleDirection(dir) {
  if (typeof dir !== 'number' || !Number.isFinite(dir)) return h('span', { class: 'chip chip--dir' }, 'direction indisponible');
  return h('span', { class: 'chip chip--dir' },
    s('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true', focusable: 'false' },
      s('g', { transform: `rotate(${Math.round(dir + 180)} 8 8)`, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
        s('path', { d: 'M8 14 V2 M3.5 6.5 L8 2 L12.5 6.5' }))),
    h('span', {}, `vent du ${formatDirection(dir)}`));
}

/**
 * Le vent du créneau en grand : étiquette, chiffre (vent moyen) et unité, pastille de direction, manche à air.
 * Les valeurs viennent de resumeCreneau ; une valeur absente s'écrit « indisponible ».
 */
export function ventGros(e, c, { manche = true } = {}) {
  const r = resumeCreneau(c.creneau, serieDeLaCase(e, c), e.profil);
  const texte = intervalleVent(r.ventMin, r.ventMax, e.profil);
  const dispo = r.ventMin !== null;
  const nombre = dispo ? texte.replace(/ nd$/, '') : texte;
  const milieu = dispo ? (r.ventMin + r.ventMax) / 2 : null;
  return h('span', { class: 'cle cle--vent' },
    h('span', { class: 'cle-texte' },
      h('span', { class: 'etiq' }, 'Vent moyen'),
      h('span', { class: 'grand' }, h('span', { class: `grand-num${nombre.length > 5 ? ' grand-num--long' : ''}` }, nombre), dispo ? h('span', { class: 'grand-unite' }, 'nd') : null)),
    manche ? mancheAAir(niveauVent(milieu, e.profil)) : null,
    pastilleDirection(r.dir));
}

/** Heures et aile du créneau, en étiquette et chiffre. */
export function heuresEtAile(e, c) {
  const a = texteAiles(e, c);
  return h('span', { class: 'cles cles--bas' },
    h('span', { class: 'cle' }, h('span', { class: 'etiq' }, 'Créneau'), h('span', { class: 'moyen' }, plageTexte(c.creneau, e.profil.fuseau))),
    a ? h('span', { class: 'cle' }, h('span', { class: 'etiq' }, 'Aile'),
      h('span', { class: 'moyen aile' }, iconeAile(), h('span', {}, a))) : null);
}

/** Détails de la météo en petit : conseil de tenue, pluie, modèle, heures sans donnée (liste de textes). */
export function meteoPetit(m, fuseau, { masquerCiel = false, conseil = true } = {}) {
  const p = phraseMeteo(m, fuseau, { masquerCiel });
  if (!p) return [];
  return [conseil && m.palier ? p.message : null, p.pluie, p.modele, p.inconnues].filter(Boolean);
}

/** Groupe compact (bons plans, groupes d'heures) : ciel (picto et mot), température, palier abrégé. */
export function groupeMeteo(m, fuseau, { modele = false, masquerCiel = false } = {}) {
  const p = phraseMeteo(m, fuseau, { masquerCiel });
  if (!p) return null;
  return h('span', { class: 'meteo-groupe' },
    p.ciel ? h('span', { class: 'meteo-ciel' }, pictoCiel(m.averseVers !== null ? 'pluie' : m.ciel, 18), h('span', {}, p.ciel)) : null,
    h('span', {}, p.compact),
    m.palier ? pastillePalier(m.palier, { court: true }) : null,
    p.pluie ? h('span', {}, p.pluie) : null,
    modele ? h('span', { class: 'meteo-sous' }, p.modele) : null);
}

/**
 * Météo d'un créneau de case (résultat de core.meteoCreneau) ; null sans créneau. `emprunt` : le ciel peut venir du modèle
 * suivant qui a un code (détail) ; sans emprunt (accueil), le ciel d'AROME reste « ciel n/d ».
 */
export function meteoDeCase(e, c, { emprunt = false } = {}) {
  if (!c.creneau || !c.modele) return null;
  const series = e.donnees.series.filter((x) => x.lac === c.lac);
  return meteoCreneau(series, c.modele, c.creneau.debut, c.creneau.fin, { profil: e.profil, emprunterCiel: emprunt });
}

/** Bloc du détail : petit bonhomme et une phrase sur le ressenti et l'eau (le palier et son message sont dans l'en-tête). */
export function blocPalier(m) {
  if (!m || !m.palier) return null;
  return h('div', { class: `palier-bloc palier--${m.palier}` },
    bonhomme(m.palier, 44),
    h('p', { class: 'palier-aide' }, `Ressenti ${formatTemp(m.ressentiMin)} au plus bas (air et vent moyen). L'eau n'est pas comptée.`));
}

export { formatNombre, formatValeur };
