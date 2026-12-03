// vue-detail.js : « pourquoi on y croit » pour un lac et un jour (lien profond ?lac=<id>&jour=AAAA-MM-JJ).
// Verdict, bandeau AROME, frise des échéances, grille des modèles par run, jauge de concordance,
// barres heure par heure (SVG), chiffres, balise. Aucune règle de calcul : tout vient de core.js.

import { h, s } from './dom.js';
import {
  analyserJour, dansSecteurs, ajouterJours, ecartJours, margeJour, tendance as calculerTendance,
} from './core.js';
import {
  libelleTendance, libelleStatut, formatModele, formatModeleResolution, formatModeleCourt, resolutionModele, descriptionModele,
  formatNombre, formatValeur, formatHeure, formatHeureMinute, formatDirection, formatDateHeure, formatMarge,
  jourLong, jourRelatif,
} from './texte.js';
import { serieDe, nomAile, categorieMarge, alerteAile } from './resume.js';
import { MODELES_HISTORIQUE } from './openmeteo.js';
import {
  badge, formeStatut, fleche, iconeAile, texteAiles, plageTexte, ligneVent, sensAffiche, verdict,
} from './composants.js';

// ---------------------------------------------------------------- bandeau AROME

const ICONES_ETAT = {
  ok: () => s('path', { d: 'M3 8.5 L6.6 12 L13 4.2', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
  info: () => s('path', { d: 'M8 1.5 L14.5 8 L8 14.5 L1.5 8 Z', fill: 'currentColor' }),
  warn: () => s('path', { d: 'M8 1.5 L15.2 14 L0.8 14 Z', fill: 'currentColor' }),
  attente: () => s('path', { d: 'M4 2 H12 M4 14 H12 M5 2 C5 7 11 7 11 14 M11 2 C11 7 5 7 5 14', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' }),
};

/** Bandeau AROME : son message dépend du statut, pour ne jamais montrer du vert à côté d'un Doute ou d'un Annulé. */
function bandeauArome(e, c, k) {
  const id = e.profil.previsions.modele_go;
  const a = c.parModele.find((m) => m.modele === id);
  if (!a) return null;
  const nom = formatModele(id);
  const voit = a.couvert && !!a.creneau;
  let etat;
  let texte;
  if (!a.couvert) {
    etat = 'attente';
    texte = k > 0 ? `${nom} ne couvre pas encore ce jour : il le verra à partir de J-2` : `${nom} : prévision indisponible aujourd'hui`;
  } else if (c.statut === 'go') {
    etat = 'ok'; texte = `${nom} confirme le créneau · ${resolutionModele(id)}, le plus fiable`;
  } else if (c.statut === 'doute' || c.statut === 'annule') {
    etat = 'warn';
    texte = voit ? `${nom} voit encore le créneau, mais la tendance baisse` : `${nom} ne voit plus le créneau`;
  } else if (voit) {
    etat = 'info'; texte = `${nom} voit aussi le créneau · la confirmation se fait le jour même`;
  } else {
    etat = 'warn'; texte = `${nom} ne voit pas de créneau`;
  }
  return h('p', { class: `arome arome--${etat}` },
    s('svg', { viewBox: '0 0 16 16', width: 24, height: 24, 'aria-hidden': 'true', focusable: 'false' }, ICONES_ETAT[etat]()),
    h('span', {}, texte));
}

// ---------------------------------------------------------------- frise des échéances

/** Étapes relatives à aujourd'hui ; « acquis » se lit sur les données : AROME couvre-t-il ce jour, la balise mesure-t-elle ? */
function frise(e, c, lac, k) {
  const go = formatModeleCourt(e.profil.previsions.modele_go);
  const arome = c.parModele.find((m) => m.modele === e.profil.previsions.modele_go);
  const aromeCouvre = !!arome && arome.couvert;
  const avecBalise = !!lac.balise;
  const mesure = avecBalise && e.donnees.balises.some((b) => b.lac === lac.id);
  const etapes = [
    { nom: 'Repérage', modeles: ['ecmwf_ifs', 'gfs', 'gem'].map(formatModeleCourt).join(', '), acquis: true },
    { nom: 'Dès 2 jours avant', modeles: go, acquis: aromeCouvre },
    { nom: 'Le jour même', modeles: go, acquis: aromeCouvre && k === 0 },
  ];
  if (avecBalise) etapes.push({ nom: 'Sur place', modeles: 'Balise', acquis: k === 0 && mesure });
  return h('div', { class: 'frise-bloc' },
    h('ol', { class: 'frise' }, etapes.map((et) => h('li', { class: et.acquis ? 'acquis' : 'attente' },
      h('span', { class: 'frise-rond', 'aria-hidden': 'true' }),
      h('span', { class: 'frise-nom' }, et.nom),
      h('span', { class: 'frise-modeles' }, et.modeles),
      h('span', { class: 'sr' }, et.acquis ? ' : acquis' : ' : pas encore')))),
    avecBalise ? null : h('p', { class: 'aide' }, 'Pas de balise ici : le jour même, la confirmation repose sur AROME seul.'));
}

// ---------------------------------------------------------------- grille des modèles

const COLONNES = [
  { index: 3, titre: 'il y a 3 j', long: 'il y a 3 jours' },
  { index: 2, titre: 'avant-hier', long: 'avant-hier' },
  { index: 1, titre: 'hier', long: 'hier' },
  { index: 0, titre: "aujourd'hui", long: "aujourd'hui" },
];

function pastille(categorie) {
  const base = { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true', focusable: 'false', class: `pastille pastille--${categorie}` };
  if (categorie === 'confortable') return s('svg', base, s('circle', { cx: 8, cy: 8, r: 6.5, fill: 'currentColor' }));
  if (categorie === 'faible') {
    return s('svg', base, s('circle', { cx: 8, cy: 8, r: 6, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8 }),
      s('path', { d: 'M8 2 A6 6 0 0 0 8 14 Z', fill: 'currentColor' }));
  }
  return s('svg', base, s('circle', { cx: 8, cy: 8, r: 6, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8 }));
}

const MOTS_CATEGORIE = { confortable: 'confortable', faible: 'faible', hors: 'hors de la plage navigable', nd: 'indisponible' };

function grille(e, c, lac, ctx) {
  const lignes = c.parModele.filter((m) => m.couvert);
  if (!lignes.length) return null;
  const seuil = e.profil.tendance.seuil_nd_par_jour;
  const encart = h('p', { class: 'encart-marge', id: 'encart-marge', role: 'status', 'aria-live': 'polite' },
    'Touchez une pastille pour lire le détail de cette prévision.');

  const cellule = (m, col) => {
    const marge = m.marges[col.index];
    const nom = formatModeleResolution(m.modele);
    if (col.index > 0 && !MODELES_HISTORIQUE.some((x) => x.modele === m.modele)) {
      return h('span', { class: 'cellule cellule--sans', 'aria-label': `${nom}, ${col.long} : pas d'archive pour ce modèle` }, '─');
    }
    const cat = categorieMarge(marge, e.profil.affichage.ecart_confortable_nd);
    const dire = () => {
      if (cat === 'nd') return `${nom}, ${col.long} : donnée indisponible.`;
      let txt = `${nom}, ${col.long} : écart ${formatMarge(marge)} nd, ${MOTS_CATEGORIE[cat]}.`;
      if (col.index === 0) {
        const serie = serieDe(e.donnees.series, lac.id, m.modele, 0);
        const mj = serie ? margeJour(serie, c.jour, ctx) : null;
        if (mj && typeof mj.vent === 'number') txt += ` Vent moyen du meilleur créneau : ${formatValeur(mj.vent, 'nd')}.`;
      }
      return txt;
    };
    const b = h('button', {
      type: 'button', class: `cellule cellule--${cat}`, 'aria-describedby': 'encart-marge', 'aria-pressed': 'false',
      'aria-label': `${nom}, ${col.long} : ${cat === 'nd' ? 'indisponible' : `écart ${formatMarge(marge)} nd, ${MOTS_CATEGORIE[cat]}`}`,
    }, pastille(cat), h('span', { class: 'cellule-val' }, formatMarge(marge)));
    b.addEventListener('click', () => {
      encart.textContent = dire();
      for (const x of encart.parentNode.querySelectorAll('.cellule[aria-pressed="true"]')) x.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-pressed', 'true');
    });
    return b;
  };

  const liste = h('ul', { class: 'grille' }, lignes.map((m) => {
    const sens = Number.isFinite(m.pente) ? calculerTendance([m.pente], seuil).sens : null;
    return h('li', { class: 'grille-ligne' },
      h('span', { class: 'grille-modele' }, h('strong', {}, formatModele(m.modele)), h('span', {}, descriptionModele(m.modele))),
      COLONNES.map((col) => cellule(m, col)),
      h('span', { class: 'grille-pente' }, fleche(sens) || h('span', { class: 'sr' }, 'pas de tendance')));
  }));
  const perdus = lignes.filter((m) => m.perdu).map((m) => formatModele(m.modele));
  const absents = c.parModele.filter((m) => !m.couvert).map((m) => formatModele(m.modele));
  return h('div', { class: 'grille-bloc' },
    h('p', { class: 'aide' }, 'Écart à ta plage de vent. +4 : 4 nd au-dessus de ton minimum ou sous ton maximum (+4 est le plus élevé affiché) ; 0 : pile au bord ; négatif : hors de ta plage.'),
    h('div', { class: 'grille-entete', 'aria-hidden': 'true' },
      h('span', {}, 'Modèle'), COLONNES.map((col) => h('span', {}, col.titre)), h('span', {}, '')),
    liste,
    h('p', { class: 'legende-pastilles' },
      pastille('confortable'), ` écart d'au moins ${formatNombre(e.profil.affichage.ecart_confortable_nd)} nd `, pastille('faible'), ' écart faible ', pastille('hors'), ' hors plage'),
    encart,
    perdus.length ? h('p', { class: 'perdu' }, `${perdus.join(', ')} ${perdus.length > 1 ? 'ont perdu' : 'a perdu'} le créneau qu'${perdus.length > 1 ? 'ils voyaient' : 'il voyait'} hier.`) : null,
    absents.length ? h('p', { class: 'aide' }, `Ne couvrent pas encore ce jour : ${absents.join(', ')}.`) : null);
}

// ---------------------------------------------------------------- jauge de concordance

function jauge(c) {
  const couverts = c.parModele.filter((m) => m.couvert);
  if (!couverts.length) return null;
  const n = couverts.filter((m) => m.creneau).length;
  const texte = `${n} modèle${n > 1 ? 's' : ''} sur ${couverts.length} voi${n > 1 ? 'ent' : 't'} un créneau`;
  return h('div', { class: 'jauge' },
    h('span', { class: 'jauge-cases', role: 'img', 'aria-label': texte },
      couverts.map((m) => h('span', { class: m.creneau ? 'jauge-case jauge-case--oui' : 'jauge-case jauge-case--non' }))),
    h('span', { class: 'jauge-texte' }, texte));
}

// ---------------------------------------------------------------- barres heure par heure

const COL = 36;
const GAUCHE = 58;
const ETIQ = 34; // place des noms d'ailes, à gauche des barres
const Y_HAUT = 44;
const H_GRAPHE = 120;

function graphe(e, c, lac, serie, heures) {
  const { profil } = e;
  const parT = new Map(serie.heures.map((x) => [x.t, x]));
  const ailes = [...profil.ailes].sort((a, b) => a.vent_min_nd - b.vent_min_nd);
  const plusHaut = Math.max(...ailes.map((a) => a.vent_max_nd)) + 3;
  const ymax = Math.ceil(Math.max(plusHaut, ...heures.map((ev) => Math.max(ev.vent ?? 0, ev.rafales ?? 0))) / 5) * 5;
  const yv = (v) => Y_HAUT + H_GRAPHE - (v / ymax) * H_GRAPHE;
  const x0 = GAUCHE + ETIQ;
  const droite = x0 + heures.length * COL;
  const largeur = droite + 6;
  const hauteur = 300;
  const yBas = Y_HAUT + H_GRAPHE;
  const dedans = (t) => !!c.creneau && t >= c.creneau.debut && t < c.creneau.fin;
  const classeBarre = (ev) => (dedans(ev.t) ? `barre barre--${c.statut}` : 'barre barre--hors');
  const texte = (x, y, contenu, classe, ancre = 'middle') => s('text', { x, y, class: `svg-txt ${classe}`, 'text-anchor': ancre }, contenu);

  const enfants = [];
  // Bandes des ailes (7 m, 5 m...) : la plage de vent où chaque aile convient.
  ailes.forEach((a, i) => {
    enfants.push(s('rect', { x: GAUCHE, y: yv(a.vent_max_nd), width: droite - GAUCHE, height: yv(a.vent_min_nd) - yv(a.vent_max_nd), class: `aile-bande aile-bande--${i % 2}` }));
    enfants.push(texte(GAUCHE + 4, yv(a.vent_max_nd) + 15, nomAile(profil, a.id), 'svg-aile', 'start'));
  });
  // Graduation tous les 5 nœuds.
  for (let v = 0; v <= ymax; v += 5) {
    enfants.push(s('line', { x1: GAUCHE, x2: droite, y1: yv(v), y2: yv(v), class: 'grad' }));
    enfants.push(texte(GAUCHE - 6, yv(v) + 4, String(v), 'svg-axe', 'end'));
  }
  enfants.push(texte(GAUCHE - 6, Y_HAUT - 10, 'nd', 'svg-axe', 'end'));
  // Bande du créneau retenu.
  heures.forEach((ev, i) => {
    if (dedans(ev.t)) enfants.push(s('rect', { x: x0 + i * COL, y: Y_HAUT - 4, width: COL, height: H_GRAPHE + 4, class: 'bande' }));
  });
  // Colonnes.
  heures.forEach((ev, i) => {
    const cx = x0 + i * COL + COL / 2;
    if (ev.vent !== null) {
      const haut = yv(ev.vent);
      enfants.push(s('rect', { x: cx - 9, y: haut, width: 18, height: yBas - haut, class: classeBarre(ev) }));
      if (ev.rafales !== null) {
        enfants.push(s('line', { x1: cx, x2: cx, y1: haut, y2: yv(ev.rafales), class: 'rafale' }));
        enfants.push(s('circle', { cx, cy: yv(ev.rafales), r: 3.5, class: 'rafale-point' }));
      }
      enfants.push(texte(cx, yBas - haut >= 22 ? haut + 15 : haut - 8, formatNombre(ev.vent), 'svg-val'));
    } else {
      enfants.push(texte(cx, yBas - 6, 'n/d', 'svg-axe'));
    }
    if (ev.orage) {
      enfants.push(s('path', { d: `M${cx + 1} 4 L${cx - 10} 20 H${cx - 2} L${cx - 5} 34 L${cx + 10} 14 H${cx + 2} Z`, class: 'eclair' }));
    }
    enfants.push(texte(cx, yBas + 18, String(formatHeure(ev.t, profil.fuseau)).replace(' h', ''), 'svg-heure'));
    // Direction : flèche (là où le vent va), verte en secteur favorable, grise sinon.
    const brut = parT.get(ev.t);
    const favorable = ev.dir !== null && dansSecteurs(ev.dir, lac.secteurs, profil.direction.tolerance_deg);
    if (ev.dir !== null) {
      enfants.push(s('path', {
        d: 'M0 -12 L8 4 H3 V12 H-3 V4 H-8 Z', class: favorable ? 'dir dir--ok' : 'dir dir--hors',
        transform: `translate(${cx} ${yBas + 52}) rotate(${(ev.dir + 180) % 360})`,
      }));
      if (!favorable) enfants.push(texte(cx, yBas + 80, 'hors', 'svg-axe'));
    } else {
      enfants.push(texte(cx, yBas + 56, 'n/d', 'svg-axe'));
    }
    enfants.push(texte(cx, yBas + 102, brut && typeof brut.temp === 'number' ? `${Math.round(brut.temp)}°` : 'n/d', ''));
    enfants.push(texte(cx, yBas + 122, ev.pluie === null ? 'n/d' : formatNombre(ev.pluie, 1), ''));
  });
  for (const [txt, y] of [['h', yBas + 18], ['dir.', yBas + 56], ['air °C', yBas + 102], ['pluie mm', yBas + 122]]) {
    enfants.push(texte(GAUCHE - 6, y, txt, 'svg-axe', 'end'));
  }

  const resume = c.creneau ? `Créneau ${plageTexte(c.creneau, profil.fuseau)}.` : 'Aucun créneau navigable.';
  const plages = ailes.map((a) => `${nomAile(profil, a.id)} : ${formatNombre(a.vent_min_nd)} à ${formatNombre(a.vent_max_nd)} nœuds`).join(' ; ');
  const svg = s('svg', {
    class: 'graphe-svg', role: 'img', width: largeur, height: hauteur, viewBox: `0 0 ${largeur} ${hauteur}`, focusable: 'false',
  },
  s('title', {}, `Vent heure par heure, ${lac.nom}, ${jourLong(c.jour)} (${formatModele(serie.modele)})`),
  s('desc', {}, `${resume} Barres : vent moyen en nœuds ; trait et point : rafale ; bandes : plage de chaque aile (${plages}). Valeurs dans le tableau « Voir les chiffres ».`),
  ...enfants);
  return h('div', { class: 'graphe', role: 'region', 'aria-label': 'Vent heure par heure, à faire défiler si besoin', tabindex: '0' }, svg);
}

function legendeGraphe(profil, statut, avecCreneau) {
  const ailes = [...profil.ailes].sort((a, b) => a.vent_min_nd - b.vent_min_nd);
  const plages = ailes.map((a) => `${nomAile(profil, a.id)} de ${formatNombre(a.vent_min_nd)} à ${formatNombre(a.vent_max_nd)} nd`).join(', ');
  return h('ul', { class: 'legende-graphe' },
    avecCreneau ? h('li', {}, h('span', { class: `sw sw--${statut}`, 'aria-hidden': 'true' }), ` Barre colorée : heure du créneau retenu (couleur du statut ${libelleStatut(statut)})`) : null,
    h('li', {}, h('span', { class: 'sw sw--hors', 'aria-hidden': 'true' }), avecCreneau ? ' Barre grise : heure hors créneau (vent hors plage, mauvaise direction ou créneau trop court)' : ' Barre grise : aucune heure ne fait un créneau (vent hors plage, mauvaise direction ou créneau trop court)'),
    h('li', {}, 'Le chiffre dans la barre est le vent moyen en nœuds ; le trait et le point au-dessus sont la rafale.'),
    h('li', {}, `Bandes bleutées : la plage de vent de chaque aile (${plages}).`),
    h('li', {}, 'Flèche verte : le vent vient d\'un secteur favorable. Flèche grise « hors » : secteur défavorable.'));
}

// ---------------------------------------------------------------- chiffres

function tableauChiffres(e, c, lac, serie, heures) {
  const { profil } = e;
  const parT = new Map(serie.heures.map((x) => [x.t, x]));
  const dedans = (t) => !!c.creneau && t >= c.creneau.debut && t < c.creneau.fin;
  const lignes = heures.map((ev) => {
    const favorable = ev.dir !== null && dansSecteurs(ev.dir, lac.secteurs, profil.direction.tolerance_deg);
    const etat = ev.etat === 'indisponible' ? `indisponible : ${ev.raisons.join(', ')}`
      : ev.etat === 'navigable' ? (dedans(ev.t) ? `créneau · aile ${nomAile(profil, ev.aile)}` : 'navigable, trop court pour un créneau')
        : ev.raisons.join(', ');
    const brut = parT.get(ev.t);
    return h('tr', { class: dedans(ev.t) ? 'creneau' : ev.etat === 'indisponible' ? 'indispo' : '' },
      h('th', { scope: 'row' }, h('span', { class: 'heure' }, formatHeure(ev.t, profil.fuseau)), h('span', { class: 'etat' }, etat)),
      h('td', {}, formatNombre(ev.vent)),
      h('td', { class: ev.rafaleux ? 'rafaleux' : '' }, formatNombre(ev.rafales), ev.rafaleux ? h('span', { class: 'etat' }, 'rafaleux') : null),
      h('td', {}, ev.dir === null ? 'indisponible' : [formatDirection(ev.dir), h('span', { class: 'etat' }, favorable ? 'favorable' : 'hors secteur')]),
      h('td', {}, brut && typeof brut.temp === 'number' ? formatNombre(brut.temp, 1) : 'indisponible'),
      h('td', {}, ev.pluie === null ? 'indisponible' : formatNombre(ev.pluie, 1),
        ev.orage ? h('span', { class: 'orage' }, 'orage') : null,
        ev.pluieForte ? h('span', { class: 'etat' }, 'pluie forte') : null));
  });
  return h('details', { class: 'repli repli--chiffres' },
    h('summary', {}, 'Voir les chiffres'),
    h('div', { class: 'tableau tableau--heures', role: 'region', 'aria-label': 'Chiffres heure par heure, à faire défiler si besoin', tabindex: '0' },
      h('table', {},
        h('caption', {}, `Prévision heure par heure · ${formatModeleResolution(serie.modele)}`),
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col' }, 'Heure'), h('th', { scope: 'col' }, 'Vent (nd)'), h('th', { scope: 'col' }, 'Rafales (nd)'),
          h('th', { scope: 'col' }, 'Direction'), h('th', { scope: 'col' }, 'Air (°C)'), h('th', { scope: 'col' }, 'Pluie (mm)'))),
        h('tbody', {}, lignes))));
}

// ---------------------------------------------------------------- balise, liens, navigation

function blocBalise(e, lac) {
  if (!lac.balise) return h('p', { class: 'aide' }, 'Pas de balise assez proche de ce lac pour être utile.');
  const mesure = e.donnees.balises.find((b) => b.lac === lac.id);
  const nom = lac.balise.nom || 'balise';
  const url = lac.balise.url;
  const lien = url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, `Voir la balise ${nom} (OpenWindMap)`) : null;
  let texte;
  if (!mesure) texte = 'Mesure de la balise indisponible.';
  else {
    const dir = typeof mesure.dir === 'number' ? ` · ${formatDirection(mesure.dir)}` : '';
    texte = `Dernière mesure : ${formatValeur(mesure.vent, 'nd')}${dir}, le ${formatDateHeure(mesure.t, e.profil.fuseau)}.`;
  }
  return h('div', { class: 'balise' }, h('p', {}, texte), lien ? h('p', {}, lien) : null,
    h('p', { class: 'aide' }, 'La balise est représentative du lac seulement si son exposition est comparable.'));
}

function liensExternes(lac) {
  const { lat, lon } = lac.coordonnees;
  const windy = `https://www.windy.com/${lat}/${lon}?${lat},${lon},11`;
  return h('p', {}, h('a', { href: windy, target: '_blank', rel: 'noopener noreferrer' }, `Voir ${lac.nom} sur Windy`));
}

function resumeSecteurs(e, lac) {
  const tol = e.profil.direction.tolerance_deg;
  const parts = lac.secteurs.map((x) => `${x.nom} (${formatNombre(x.debut, 1)}° à ${formatNombre(x.fin, 1)}°)`);
  return `Vents favorables : ${parts.join(', ')}, avec une tolérance de ${formatNombre(tol, 1)}°.`;
}

function navigationJours(e, lac, jour) {
  const i = e.bilan.jours.indexOf(jour);
  const veille = i > 0 ? e.bilan.jours[i - 1] : null;
  const lendemain = i >= 0 && i < e.bilan.jours.length - 1 ? ajouterJours(jour, 1) : null;
  return h('nav', { class: 'jours-nav', 'aria-label': 'Changer de jour' },
    veille ? e.a(e.hrefDetail(lac.id, veille), { class: 'bouton bouton--secondaire' }, `← ${jourRelatif(veille, e.aujourdhui)}`) : h('span', {}),
    lendemain ? e.a(e.hrefDetail(lac.id, lendemain), { class: 'bouton bouton--secondaire' }, `${jourRelatif(lendemain, e.aujourdhui)} →`) : h('span', {}));
}

function message(e, texte, lien) {
  return h('section', { class: 'detail' },
    e.a(e.hrefAccueil(), { class: 'retour' }, '← Retour'),
    h('p', { class: 'vide' }, texte), lien || null);
}

// ---------------------------------------------------------------- navigation entre lacs

/** Même jour, autres lacs : une pastille par lac avec la forme de son statut. */
function navigationLacs(e, lac, jour) {
  return h('nav', { class: 'lacs-nav', 'aria-label': 'Autres lacs, même jour' },
    h('span', { class: 'lacs-nav-titre' }, 'Ce jour-là, ailleurs :'),
    h('ul', {}, e.bilan.lacs.map((l) => {
      const cl = l.cases.find((x) => x.jour === jour);
      const ici = l.id === lac.id;
      return h('li', {}, e.a(e.hrefDetail(l.id, jour), {
        class: `pastille-lac${ici ? ' pastille-lac--ici' : ''}`, 'aria-current': ici ? 'page' : null,
        'aria-label': `${l.nom}, ${libelleStatut(cl.statut)}`,
      }, formeStatut(cl.statut), h('span', {}, l.nom)));
    })));
}

// Le vent du modèle qui baisse le plus faiblit-il ou forcit-il d'une prévision à l'autre ? (pour le verdict d'un Doute)
function ventQuiBouge(e, c, lac, ctx, k) {
  if (c.statut !== 'doute') return null;
  const candidats = c.parModele.filter((m) => m.couvert && Number.isFinite(m.pente)).sort((a, b) => a.pente - b.pente);
  if (!candidats.length) return null;
  const m = candidats[0];
  const actuel = serieDe(e.donnees.series, lac.id, m.modele, 0);
  const mj0 = actuel ? margeJour(actuel, c.jour, ctx) : null;
  for (const j of [2, 1]) {
    if (m.marges[j] === null) continue;
    const ancienne = serieDe(e.donnees.series, lac.id, m.modele, k + j);
    const mj = ancienne ? margeJour(ancienne, c.jour, ctx, k === 0 && mj0 ? mj0.debut : null) : null;
    if (mj0 && mj && Number.isFinite(mj0.vent) && Number.isFinite(mj.vent) && mj0.vent !== mj.vent) {
      return mj0.vent < mj.vent ? 'faiblit' : 'forcit';
    }
  }
  return null;
}

// ---------------------------------------------------------------- vue

/** Modèle de référence du détail : celui du statut, sinon le premier modèle qui couvre le jour. */
function modeleReference(c) {
  if (c.modele) return c.modele;
  const m = c.parModele.find((x) => x.couvert);
  return m ? m.modele : null;
}

/** `lien` = { lac, jour } lu dans l'adresse. */
export function vueDetail(e, lien) {
  const lac = e.lacs.find((l) => l.id === lien.lac);
  if (!lac) return message(e, 'Ce lac n\'existe pas dans la configuration.');
  if (!e.bilan.jours.includes(lien.jour)) {
    return message(e, `Le ${jourLong(lien.jour)} est hors de la prévision (aujourd'hui à J+${e.bilan.jours.length - 1}).`);
  }
  const ligneLac = e.bilan.lacs.find((l) => l.id === lac.id);
  if (!ligneLac) {
    return message(e, `${lac.nom} est masqué dans vos réglages.`,
      e.a(e.hrefReglages(), { class: 'bouton' }, 'Ouvrir les réglages'));
  }
  const c = ligneLac.cases.find((x) => x.jour === lien.jour);
  const k = ecartJours(e.aujourdhui, c.jour);
  const soleilLac = e.donnees.soleil.find((x) => x.lac === lac.id) || null;
  const ctx = { profil: e.profil, lac, soleil: soleilLac, maintenant: e.maintenant };
  const idRef = modeleReference(c);
  const serie = idRef ? serieDe(e.donnees.series, lac.id, idRef, 0) : null;
  const analyse = serie ? analyserJour(serie, c.jour, ctx) : null;
  const heures = analyse ? analyse.evaluations.filter((ev) => !ev.raisons.includes('nuit')) : [];
  const orages = heures.filter((ev) => ev.orage);
  const jourSoleil = soleilLac && soleilLac.jours[c.jour];
  const sens = sensAffiche(c);
  const ailes = texteAiles(e, c);
  const infos = c.creneau ? ligneVent(e, c) : null;
  const avecPreuve = c.parModele.length > 0;
  const alerte = c.creneau ? alerteAile(c.creneau, e.profil) : null;

  const orage = orages.length
    ? h('p', { class: 'bandeau-orage', role: 'alert' },
      h('strong', {}, 'ORAGE prévu'),
      ` vers ${orages.map((ev) => formatHeure(ev.t, e.profil.fuseau)).join(', ')} : ${c.creneau ? 'ces heures sont exclues du créneau' : 'créneau non navigable'}.`)
    : null;

  return h('section', { class: 'detail', 'aria-labelledby': 'titre-detail' },
    e.a(e.hrefAccueil(), { class: 'retour' }, '← Retour'),
    orage,
    h('h2', { id: 'titre-detail', tabindex: '-1' }, lac.nom,
      h('span', { class: 'sous-titre' }, k <= 1 ? `${jourLong(c.jour)} (${jourRelatif(c.jour, e.aujourdhui)})` : jourLong(c.jour))),
    h('div', { class: `detail-tete detail-tete--${c.statut}` },
      h('p', { class: 'detail-statut' }, badge(c.statut, { nu: true }), sens ? fleche(sens) : null,
        sens ? h('span', { class: 'tendance-texte' }, libelleTendance(sens)) : null),
      h('p', { class: 'verdict' }, verdict(c, ventQuiBouge(e, c, lac, ctx, k))),
      jauge(c),
      c.creneau ? h('p', { class: 'detail-creneau' }, h('strong', {}, plageTexte(c.creneau, e.profil.fuseau)),
        ailes ? h('span', { class: 'aile' }, iconeAile(), h('span', {}, ailes)) : null) : null,
      infos ? h('p', { class: 'detail-vent' },
        `${infos.vent} · ${infos.dir} · ${infos.temp}${infos.rafales === null ? ' · rafales indisponibles' : ` · rafales jusqu'à ${formatValeur(infos.rafales, 'nd')}`}`) : null,
      alerte ? h('p', { class: 'alerte-aile' }, alerte.texte) : null),
    c.statut === 'indisponible' && c.raisons.length ? h('p', { class: 'aide' }, c.raisons.join(' ; ')) : null,
    navigationLacs(e, lac, c.jour),

    avecPreuve ? h('section', { 'aria-labelledby': 'titre-preuve' },
      h('h3', { id: 'titre-preuve' }, 'Pourquoi on y croit'),
      bandeauArome(e, c, k),
      c.creneau || c.statut === 'annule' ? [h('h4', {}, 'Les échéances'), frise(e, c, lac, k)] : null,
      h('h4', {}, 'Ce que chaque modèle prévoit, jour après jour'),
      grille(e, c, lac, ctx)) : null,

    heures.length ? h('section', { 'aria-labelledby': 'titre-heures' },
      h('h3', { id: 'titre-heures' }, 'Heure par heure'),
      h('p', { class: 'aide' }, `Modèle de référence : ${formatModeleResolution(idRef)}.`),
      graphe(e, c, lac, serie, heures),
      legendeGraphe(e.profil, c.statut, !!c.creneau),
      tableauChiffres(e, c, lac, serie, heures)) : null,

    h('section', { 'aria-labelledby': 'titre-infos' },
      h('h3', { id: 'titre-infos' }, 'Balise et cartes'),
      blocBalise(e, lac),
      liensExternes(lac),
      jourSoleil ? h('p', { class: 'aide' }, `Jour : lever ${formatHeureMinute(jourSoleil.lever, e.profil.fuseau)}, coucher ${formatHeureMinute(jourSoleil.coucher, e.profil.fuseau)}. Seules les heures de jour comptent.`) : null,
      h('p', { class: 'aide' }, resumeSecteurs(e, lac))),
    navigationJours(e, lac, c.jour),
    h('p', { class: 'avertissement-pied' }, 'Aide à la décision : vérifiez une balise en temps réel et les règles du plan d\'eau. Un orage rend toujours le créneau non navigable.'));
}
