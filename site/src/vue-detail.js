// vue-detail.js : détail d'un spot et d'un jour (lien profond ?lac=<id>&jour=AAAA-MM-JJ).
// De haut en bas : en-tête fixe (retour, spot, jour et flèches), carte du créneau, heure par heure, puis trois replis :
// « Modèles » (une ligne par modèle, choix d'un autre modèle), « Courbes et analyse » (convergence, commentaire automatique),
// « Plus d'infos ».
// Aucune règle de calcul : tout vient de core.js (la page dessine et met en forme).

import { h, s, remplacer } from './dom.js';
import {
  analyserJour, analyseSituation, pluieAnnoncee, dansSecteurs, ecartJours, margeJour, tendance as calculerTendance, convergence, heureLocale,
  meteoCreneau,
} from './core.js';
import {
  libelleTendance, libelleStatut, formatModele, formatModeleResolution, formatModeleCourt, descriptionModele,
  formatNombre, formatDuree, formatValeur, formatIntervalle, formatHeure, formatHeureMinute, formatDirection, formatDateHeure, formatMarge,
  jourLong, jourCourt, jourMoyen, distanceJour, phraseBaisse, phraseAnalyse, detailAnalyse, phraseMeteo,
} from './texte.js';
import {
  serieDe, nomAile, categorieMarge, ligneAile, grouperHeures, resumeAucun, motsRaisons, ventTexte, intervalleVent,
  resumeCreneau, dirMoyenne, alerteAile, phraseSecurite, ailesCouvrantRafales,
} from './resume.js';
import { MODELES_HISTORIQUE } from './openmeteo.js';
import {
  badge, fleche, iconeAile, texteAiles, plageTexte, ligneVent, sensAffiche, verdict, phraseEvolution, roseDesVents,
  meteoGros, meteoPetit, groupeMeteo, blocPalier, meteoDeCase, pictoCiel,
} from './composants.js';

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

// ---------------------------------------------------------------- balise, liens, navigation

function blocBalise(e, lac) {
  if (!lac.balise) return h('p', { class: 'aide' }, 'Pas de balise assez proche de ce spot pour être utile.');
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
    h('p', { class: 'aide' }, 'La balise est représentative du spot seulement si son exposition est comparable.'));
}

function liensExternes(lac) {
  const { lat, lon } = lac.coordonnees;
  const windy = `https://www.windy.com/${lat}/${lon}?${lat},${lon},11`;
  return h('p', {}, h('a', { href: windy, target: '_blank', rel: 'noopener noreferrer' }, `Voir ${lac.nom} sur Windy`));
}

function resumeSecteurs(e, lac) {
  const tol = e.profil.direction.tolerance_deg;
  const parts = lac.secteurs.map((x) => `${x.nom} (${formatNombre(x.debut, 1)}° à ${formatNombre(x.fin, 1)}°)`);
  const perso = lac.secteurs_personnalises ? ' (choisies dans Mes spots)' : '';
  return `Vents favorables${perso} : ${parts.join(', ')}, avec une tolérance de ${formatNombre(tol, 1)}°.`;
}

function message(e, texte, lien) {
  return h('section', { class: 'detail' },
    e.a(e.hrefAccueil(), { class: 'retour' }, '← Retour'),
    h('p', { class: 'vide' }, texte), lien || null);
}

// ---------------------------------------------------------------- en-tête

/** Haut de page qui défile : retour et choix du spot (libellé visible). */
function enteteHaut(e, lac, jour) {
  const choix = h('select', { class: 'choix-lac', id: 'choix-lac' },
    e.bilan.lacs.map((l) => {
      const cl = l.cases.find((x) => x.jour === jour);
      return h('option', { value: l.id, selected: l.id === lac.id }, `${l.nom} · ${libelleStatut(cl.statut)}`);
    }));
  choix.addEventListener('change', () => e.aller(e.hrefDetail(choix.value, jour)));
  return h('div', { class: 'detail-haut' },
    e.a(e.hrefAccueil(), { class: 'retour' }, '← Retour'),
    h('label', { class: 'choix-lac-label', for: 'choix-lac' }, 'Spot :'),
    choix);
}

/** Seule la ligne « ‹ jour et distance › » reste collée en haut de l'écran. */
function barreJour(e, lac, jour) {
  const i = e.bilan.jours.indexOf(jour);
  const veille = i > 0 ? e.bilan.jours[i - 1] : null;
  const lendemain = i >= 0 && i < e.bilan.jours.length - 1 ? e.bilan.jours[i + 1] : null;
  const fl = (cible, sens) => {
    if (!cible) return h('span', { class: 'jour-fleche jour-fleche--vide', 'aria-hidden': 'true' });
    return e.a(e.hrefDetail(lac.id, cible), {
      class: 'jour-fleche', 'aria-label': `${sens === 'avant' ? 'Jour précédent' : 'Jour suivant'} : ${jourLong(cible)}`,
    }, sens === 'avant' ? '‹' : '›');
  };
  const k = ecartJours(e.aujourdhui, jour);
  return h('div', { class: 'detail-entete' },
    h('div', { class: 'detail-jour' },
      fl(veille, 'avant'),
      h('div', { class: 'detail-jour-texte' },
        h('h2', { id: 'titre-detail', tabindex: '-1' }, jourLong(jour)),
        h('p', { class: `detail-distance${k === 0 ? ' detail-distance--auj' : ''}` }, distanceJour(jour, e.aujourdhui))),
      fl(lendemain, 'apres')));
}

// ---------------------------------------------------------------- résumé

/**
 * Direction moyenne prévue (degrés) : celle du créneau, sinon celle de la meilleure fenêtre du jour (core.margeJour) ;
 * { dir, de } avec de = « du créneau » ou « de la meilleure fenêtre », ou null si aucune direction n'est disponible.
 */
function directionPrevue(e, c, ctx, serie) {
  if (!serie) return null;
  if (c.creneau) {
    const dir = resumeCreneau(c.creneau, serie, e.profil).dir;
    return dir === null ? null : { dir, de: 'du créneau' };
  }
  const mj = margeJour(serie, c.jour, ctx);
  if (!mj || mj.debut === null || mj.debut === undefined) return null;
  const fin = mj.debut + e.profil.creneau.duree_min_h * 3600000;
  const dir = dirMoyenne(serie.heures.filter((x) => x.t >= mj.debut && x.t < fin).map((x) => x.dir));
  return dir === null ? null : { dir, de: 'de la meilleure fenêtre' };
}

/** Petite rose du résumé : secteurs favorables du lac et direction prévue, avec la phrase dite en toutes lettres. */
function blocRose(e, lac, prevue) {
  const tol = e.profil.direction.tolerance_deg;
  const dedans = prevue ? dansSecteurs(prevue.dir, lac.secteurs, tol) : null;
  return h('div', { class: 'detail-rose' },
    roseDesVents({ secteurs: lac.secteurs, tolerance: tol, dir: prevue ? prevue.dir : null, taille: 72, titre: `Rose des vents de ${lac.nom}` }),
    h('p', { class: 'detail-rose-texte' },
      prevue ? [`Vent du ${formatDirection(prevue.dir)}`, h('br'), dedans ? 'direction favorable' : 'direction défavorable']
        : 'Direction indisponible'));
}

function resume(e, c, evs, evolution, pluie, rose) {
  const sens = sensAffiche(c);
  const ailes = texteAiles(e, c);
  const infos = c.creneau ? ligneVent(e, c) : null;
  const ligne = c.creneau ? ligneAile(c.creneau, e.profil) : null;
  const vent = ['probable', 'doute'].includes(c.statut) ? phraseEvolution(evolution) : null;
  const aucun = c.statut === 'aucun' && !c.raisons.includes('jour passé') ? resumeAucun(evs, e.profil) : null;
  const refModele = c.modele ? formatModeleResolution(c.modele) : null;
  const m = c.creneau ? meteoDeCase(e, c, { emprunt: true }) : null;
  const orage = !!m && m.ciel === 'orage';
  const alerte = c.creneau ? alerteAile(c.creneau, e.profil) : null;
  const securite = c.creneau
    ? phraseSecurite({ baisse: c.baisse, alerte, orage, statut: c.statut, autres: alerte && alerte.depasse ? ailesCouvrantRafales(c.creneau, e.profil) : [] })
    : null;
  // Une seule ligne d'évolution, qui dit de quoi elle parle (le vent) ; sans comparaison d'archives, la tendance du vent.
  const evol = vent || (sens ? `Tendance du vent : ${libelleTendance(sens)}` : null);
  // Titre du statut : « Doute : 1 modèle sur 4 » ; l'explication longue passe en petit, dessous.
  let mot = null;
  if (c.statut === 'doute') {
    const couverts = c.parModele.filter((x) => x.couvert);
    const n = couverts.filter((x) => x.creneau).length;
    mot = `Doute : ${n} modèle${n > 1 ? 's' : ''} sur ${couverts.length}`;
  }
  const petit = [];
  if (m) petit.push(...meteoPetit(m, e.profil.fuseau));
  return h('div', { class: `detail-tete detail-tete--${c.statut}` },
    rose,
    h('p', { class: 'detail-statut' }, badge(c.statut, { nu: true, mot })),
    securite ? h('p', { class: `securite${orage ? ' securite--orage' : ''}` }, h('span', { 'aria-hidden': 'true' }, '⚠ '), securite) : null,
    c.creneau ? h('p', { class: 'detail-creneau' }, h('strong', {}, plageTexte(c.creneau, e.profil.fuseau)),
      ailes ? h('span', { class: 'aile' }, iconeAile(), h('span', {}, ailes)) : null) : null,
    infos ? h('p', { class: 'detail-vent' }, `${infos.vent} · ${infos.dir}`) : null,
    m ? h('p', { class: 'detail-meteo' }, meteoGros(m, e.profil.fuseau)) : null,
    evol ? h('p', { class: 'detail-evol' }, sens && !vent ? [fleche(sens, { decorative: true }), ' '] : null, evol) : null,
    h('p', { class: c.creneau ? 'verdict verdict--petit' : 'verdict' }, aucun ? `Aucun créneau : ${aucun}` : verdict(c, { enAttente: e.tendancesEnAttente })),
    aucun && refModele ? h('p', { class: 'detail-vent' }, `Prévision ${refModele}`) : null,
    petit.length ? h('p', { class: 'petit' }, petit.join(' · ')) : null,
    ligne && !securite ? h('p', { class: 'detail-aile petit' }, ligne) : null,
    c.creneau && pluie && pluie.pendantCreneau
      ? h('p', { class: 'detail-pluie petit' }, `Pluie annoncée de ${formatHeure(pluie.debut, e.profil.fuseau)} à ${formatHeure(pluie.fin, e.profil.fuseau)} (${pluie.avec} modèle${pluie.avec > 1 ? 's' : ''} sur ${pluie.nb})`) : null);
}

/**
 * Commentaire d'analyse automatique : phrase simple (texte.phraseAnalyse) puis un repli « Détail de l'analyse »
 * (pression, tendances, modèles, origine des règles). Les éléments viennent de core.analyseSituation. Caché si aucun
 * modèle ne couvre le jour.
 */
function blocCommentaire(analyse) {
  const phrase = phraseAnalyse(analyse);
  if (!phrase) return h('div', { class: 'commentaire-analyse', id: 'commentaire-analyse', hidden: true });
  const detail = detailAnalyse(analyse);
  return h('div', { class: 'commentaire-analyse', id: 'commentaire-analyse' },
    h('p', { class: 'commentaire-texte' }, phrase),
    detail.length ? h('details', { class: 'commentaire-regles' },
      h('summary', {}, "Détail de l'analyse"),
      h('ul', { class: 'aide commentaire-detail' }, detail.map((l) => h('li', {}, l)))) : null);
}

// ---------------------------------------------------------------- « pourquoi » : une ligne par modèle

const icone = {
  ok: () => s('svg', { class: 'ico ico--ok', viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true', focusable: 'false' },
    s('path', { d: 'M3 8.5 L6.6 12 L13 4.2', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })),
  non: () => s('svg', { class: 'ico ico--non', viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true', focusable: 'false' },
    s('path', { d: 'M4 4 L12 12 M12 4 L4 12', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round' })),
  orage: () => s('svg', { class: 'ico ico--orage', viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true', focusable: 'false' },
    s('path', { d: 'M9.5 1 L3 9 H7.5 L6 15 L13 6.5 H8.5 Z', fill: 'currentColor' })),
};

/** Vent moyen annoncé par un modèle : celui de son créneau, sinon de sa meilleure fenêtre de jour (texte). */
function ventDuModele(e, c, lac, ctx, m) {
  if (m.creneau) {
    const vs = m.creneau.heures.map((x) => x.vent).filter((v) => typeof v === 'number');
    if (vs.length) return { texte: `${ventTexte(vs.reduce((a, b) => a + b, 0) / vs.length, e.profil)} nd`, note: 'vent moyen du créneau' };
  }
  const serie = serieDe(e.donnees.series, lac.id, m.modele, 0);
  const mj = serie ? margeJour(serie, c.jour, ctx) : null;
  if (mj && typeof mj.vent === 'number') return { texte: `${ventTexte(mj.vent, e.profil)} nd`, note: 'vent moyen de la meilleure fenêtre' };
  if (mj) return { texte: 'direction défavorable', note: null };
  return { texte: 'indisponible', note: null };
}

function pourquoi(e, c, lac, ctx, k) {
  if (!c.parModele.length) return null;
  const seuil = e.profil.tendance.seuil_nd_par_jour;
  const idGo = e.profil.previsions.modele_go;
  const lignes = c.parModele.filter((m) => m.couvert || m.modele === idGo).map((m) => {
    const nom = h('span', { class: 'pq-modele' }, h('strong', {}, formatModele(m.modele)), h('span', {}, descriptionModele(m.modele)));
    if (!m.couvert) {
      return h('li', { class: 'pq-ligne pq-ligne--attente' }, nom,
        h('span', { class: 'pq-attente' }, k > 2
          ? `${formatModele(m.modele)} le verra à partir de J-2`
          : `${formatModele(m.modele)} : prévision indisponible`));
    }
    const v = ventDuModele(e, c, lac, ctx, m);
    const sens = Number.isFinite(m.pente) ? calculerTendance([m.pente], seuil).sens : null;
    return h('li', { class: 'pq-ligne' }, nom,
      h('span', { class: 'pq-vent' }, h('strong', {}, v.texte), v.note ? h('span', { class: 'sr' }, ` (${v.note})`) : null,
        h('span', { class: m.creneau ? 'pq-oui' : 'pq-non' }, m.creneau ? icone.ok() : icone.non(), m.creneau ? ' voit un créneau' : ' pas de créneau')),
      h('span', { class: 'pq-pente' }, fleche(sens) || h('span', { class: 'sr' }, 'pas de tendance')));
  });
  const absents = c.parModele.filter((m) => !m.couvert && m.modele !== idGo).map((m) => formatModele(m.modele));
  return h('section', { 'aria-labelledby': 'titre-pourquoi' },
    h('h3', { id: 'titre-pourquoi' }, c.creneau ? 'Pourquoi on y croit' : 'Ce que voient les modèles'),
    h('p', { class: 'aide' }, 'Vent moyen prévu par chaque modèle, et sa tendance.'),
    h('ul', { class: 'pq' }, lignes),
    absents.length ? h('p', { class: 'aide' }, `Ne couvrent pas encore ce jour : ${absents.join(', ')}.`) : null);
}

// ---------------------------------------------------------------- graphique de convergence

// Couleur (famille de modèles), trait et marqueur : trois indices pour ne jamais compter sur la couleur seule.
const STYLE_MODELE = {
  arome_hd: { famille: 'mf', trait: '', marqueur: 'rond' },
  arpege: { famille: 'mf', trait: '7 4', marqueur: 'carre' },
  icon_eu: { famille: 'icon', trait: '', marqueur: 'triangle' },
  icon_global: { famille: 'icon', trait: '7 4', marqueur: 'losange' },
  ecmwf_ifs: { famille: 'ecmwf', trait: '', marqueur: 'plus' },
  gfs: { famille: 'gfs', trait: '', marqueur: 'triangle-bas' },
  gem: { famille: 'gfs', trait: '7 4', marqueur: 'croix' },
};

function marqueur(type, x, y, r = 4.6) {
  const f = (d) => s('path', { d, class: 'marq' });
  switch (type) {
    case 'carre': return s('rect', { x: x - r, y: y - r, width: 2 * r, height: 2 * r, class: 'marq' });
    case 'triangle': return f(`M${x} ${y - r * 1.25} L${x + r * 1.15} ${y + r * 0.85} H${x - r * 1.15} Z`);
    case 'triangle-bas': return f(`M${x} ${y + r * 1.25} L${x + r * 1.15} ${y - r * 0.85} H${x - r * 1.15} Z`);
    case 'losange': return f(`M${x} ${y - r * 1.3} L${x + r * 1.3} ${y} L${x} ${y + r * 1.3} L${x - r * 1.3} ${y} Z`);
    case 'plus': return s('path', { d: `M${x - r} ${y} H${x + r} M${x} ${y - r} V${y + r}`, class: 'marq marq--trait' });
    case 'croix': return s('path', { d: `M${x - r} ${y - r} L${x + r} ${y + r} M${x + r} ${y - r} L${x - r} ${y + r}`, class: 'marq marq--trait' });
    default: return s('circle', { cx: x, cy: y, r: r * 0.95, class: 'marq' });
  }
}

const quand = (j) => (j === 0 ? "aujourd'hui" : j === 1 ? 'hier' : `il y a ${j} jours`);

const LARG = 350;
const HAUT = 250;
const M = { g: 50, d: 74, h: 24, b: 44 };

/** Légende sur une ligne sous le graphique : marqueur + nom de chaque modèle tracé. */
function legendeModeles(lignes) {
  return h('ul', { class: 'conv-legende', 'aria-hidden': 'true' }, lignes.map((m) => {
    const st = STYLE_MODELE[m.modele] || { famille: 'mf', trait: '', marqueur: 'rond' };
    return h('li', { class: `mod mod--${st.famille}` },
      s('svg', { viewBox: '0 0 22 14', width: 22, height: 14, focusable: 'false' },
        s('line', { x1: 0, x2: 22, y1: 7, y2: 7, class: 'courbe', 'stroke-dasharray': st.trait || null }), marqueur(st.marqueur, 11, 7, 4)),
      formatModeleCourt(m.modele));
  }));
}

/** Phrase de lecture : sens du resserrement, puis où se placent les modèles aujourd'hui, en nommant ceux à l'écart. */
function phraseLecture(conv) {
  const l = conv.lecture;
  const phrases = [];
  if (l) {
    phrases.push(l.sens === 'resserre' ? 'Les courbes se resserrent : les modèles convergent.'
      : l.sens === 'ecarte' ? "Les courbes s'écartent : les modèles divergent."
        : "L'écart entre les modèles reste à peu près le même.");
  }
  const a = conv.accord;
  if (a) {
    const g = a.groupe;
    const morceaux = [];
    if (g.nb >= 2) {
      morceaux.push(g.max - g.min <= conv.seuilAccord
        ? `${g.nb} modèles se rejoignent vers ${formatIntervalle(g.min, g.max, 'nd')}`
        : `${g.nb} modèles vont de ${formatNombre(g.min)} à ${formatNombre(g.max)} nd`);
    } else if (!a.isoles.length) morceaux.push(`Un seul modèle : ${formatValeur(g.min, 'nd')}`);
    if (a.isoles.length) {
      const noms = a.isoles.map((x) => `${formatModeleCourt(x.modele)} à ${formatValeur(x.vent, 'nd')}`).join(', ');
      morceaux.push(`${noms} ${a.isoles.length > 1 ? 'restent' : 'reste'} à l'écart`);
    }
    phrases.push(`${morceaux.join(' ; ')}.`);
  }
  return phrases.length ? phrases.join(' ') : null;
}

/** Dessin seul : tout est dans `conv` (core.js `convergence`). */
function dessinConvergence(e, lac, conv) {
  const { profil } = e;
  const lignes = conv.modeles.filter((m) => m.points.length);
  const ailes = [...profil.ailes].sort((a, b) => a.vent_min_nd - b.vent_min_nd);
  const valeurs = lignes.flatMap((m) => m.points.map((p) => p.vent));
  const bas = Math.floor(Math.min(...valeurs, ...ailes.map((a) => a.vent_min_nd - 2)) / 5) * 5;
  const haut = Math.ceil(Math.max(...valeurs, ...ailes.map((a) => a.vent_max_nd + 1)) / 5) * 5;
  const x0 = M.g;
  const x1 = LARG - M.d;
  const yHaut = M.h;
  const yBas = HAUT - M.b;
  const jmax = Math.max(1, conv.joursMax);
  const xs = (j) => x0 + 10 + ((jmax - j) / jmax) * (x1 - x0 - 20);
  const yv = (v) => yBas - ((v - bas) / (haut - bas)) * (yBas - yHaut);
  const txt = (x, y, contenu, classe = '', ancre = 'middle') => s('text', { x, y, class: `svg-txt ${classe}`, 'text-anchor': ancre }, contenu);

  const fond = [];
  // Plages des ailes (bandes) : leur nom est dans la marge de gauche, hors des courbes et des graduations.
  ailes.forEach((a, i) => {
    const hautBande = yv(Math.min(a.vent_max_nd, haut));
    const basBande = yv(Math.max(a.vent_min_nd, bas));
    fond.push(s('rect', { x: x0, y: hautBande, width: x1 - x0, height: basBande - hautBande, class: `aile-bande aile-bande--${i % 2}` }));
    fond.push(txt(2, (hautBande + basBande) / 2 + 4, nomAile(profil, a.id), 'svg-aile', 'start'));
  });
  for (let v = bas; v <= haut; v += 5) {
    fond.push(s('line', { x1: x0, x2: x1, y1: yv(v), y2: yv(v), class: 'grad' }));
    fond.push(txt(x0 - 8, yv(v) + 4, String(v), 'svg-axe halo', 'end'));
  }
  fond.push(txt(x0 - 8, 12, 'nd', 'svg-axe', 'end'));
  for (let j = jmax; j >= 0; j--) {
    fond.push(s('line', { x1: xs(j), x2: xs(j), y1: yBas, y2: yBas + 4, class: 'grad grad--fort' }));
    fond.push(txt(xs(j), yBas + 18, j === 0 ? 'auj.' : String(j), 'svg-axe'));
  }
  fond.push(txt((x0 + x1) / 2, yBas + 36, 'Prévision faite il y a … jours', 'svg-axe'));

  // Courbes : segments entre points de jours voisins seulement (un point absent coupe le trait, rien n'est interpolé).
  const courbes = [];
  for (const m of lignes) {
    const st = STYLE_MODELE[m.modele] || { famille: 'mf', trait: '', marqueur: 'rond' };
    const g = [];
    for (let i = 1; i < m.points.length; i++) {
      const a = m.points[i - 1];
      const b = m.points[i];
      if (b.j - a.j !== 1) continue;
      g.push(s('line', { x1: xs(a.j), y1: yv(a.vent), x2: xs(b.j), y2: yv(b.vent), class: 'courbe', 'stroke-dasharray': st.trait || null }));
    }
    for (const p of m.points) g.push(marqueur(st.marqueur, xs(p.j), yv(p.vent)));
    courbes.push(s('g', { class: `mod mod--${st.famille}` }, ...g));
  }
  // Un nom au bout des deux courbes extrêmes seulement (la légende donne les autres).
  const fins = lignes.map((m) => ({ m, vent: m.points[0].vent })).sort((a, b) => b.vent - a.vent);
  const extremes = fins.length > 1 ? [fins[0], fins[fins.length - 1]] : fins;
  const etiq = [];
  let derniere = -99;
  for (const { m, vent } of extremes) {
    const st = STYLE_MODELE[m.modele] || { famille: 'mf', trait: '', marqueur: 'rond' };
    const y = Math.max(yv(vent), derniere + 15);
    derniere = y;
    etiq.push(s('g', { class: `mod mod--${st.famille}` }, marqueur(st.marqueur, x1 + 7, y, 3.8),
      txt(x1 + 15, y + 4, formatModeleCourt(m.modele), 'etiquette', 'start')));
  }

  const plageTxt = `${conv.debutH} h–${conv.finH} h`;
  const desc = lignes.map((m) => `${formatModele(m.modele)} : ${m.points.slice().reverse().map((p) => `${quand(p.j)} ${formatNombre(p.vent, 1)} nd`).join(', ')}`).join(' ; ');
  const plages = ailes.map((a) => `${nomAile(profil, a.id)} : ${formatNombre(a.vent_min_nd)} à ${formatNombre(a.vent_max_nd)} nd`).join(' ; ');
  const svg = s('svg', { class: 'conv-svg', role: 'img', viewBox: `0 0 ${LARG} ${HAUT}`, focusable: 'false' },
    s('title', {}, `Vent moyen prévu à ${lac.nom} pour le ${jourLong(conv.jour)}, de ${plageTxt}, selon le jour où chaque modèle l'a prévu`),
    s('desc', {}, `Vent moyen en nœuds, du plus ancien au plus récent. ${desc}. Bandes : plage de chaque aile (${plages}).`),
    ...fond, ...courbes, ...etiq);
  const phrase = phraseLecture(conv);
  return h('div', {}, h('div', { class: 'conv' }, svg), legendeModeles(lignes),
    phrase ? h('p', { class: 'conv-lecture' }, phrase) : null);
}

function blocConvergence(e, lac, c, ctx, plage) {
  const bornes = (x, mini, maxi) => Math.min(maxi, Math.max(mini, x));
  let debutH = bornes(plage.debutH, 5, 21);
  let finH = bornes(plage.finH <= debutH ? debutH + 1 : plage.finH, debutH + 1, 22);
  const seriesLac = e.donnees.series.filter((x) => x.lac === lac.id);
  const seuilAccord = e.profil.affichage.ecart_isole_nd;
  const premiere = convergence(seriesLac, c.jour, debutH, finH, ctx);
  const attendre = premiere.disponibleLe === null || premiere.disponibleLe > e.aujourdhui;

  const options = (de, a) => Array.from({ length: a - de + 1 }, (_, i) => de + i);
  const selDebut = h('select', { class: 'choix', id: 'conv-debut' },
    options(5, 21).map((x) => h('option', { value: x, selected: x === debutH }, `${x} h`)));
  const selFin = h('select', { class: 'choix', id: 'conv-fin' },
    options(6, 22).map((x) => h('option', { value: x, selected: x === finH }, `${x} h`)));
  const aide = h('p', { class: 'aide' });
  const zone = h('div', { class: 'conv-zone' });

  const dessiner = () => {
    const conv = { ...convergence(seriesLac, c.jour, debutH, finH, ctx), seuilAccord };
    remplacer(aide, `Pour ${jourCourt(c.jour)}, de ${debutH} h à ${finH} h · vent moyen selon le jour de la prévision`);
    if (conv.joursMax >= 1) { remplacer(zone, dessinConvergence(e, lac, conv)); return; }
    let msg;
    if (conv.disponibleLe === null) msg = 'Pas encore assez de prévisions passées pour comparer.';
    else if (conv.disponibleLe > e.aujourdhui) msg = `Pas encore assez de prévisions passées pour comparer (disponible à partir du ${jourMoyen(conv.disponibleLe)}).`;
    else msg = 'Pas de prévision passée archivée pour cette plage horaire.';
    remplacer(zone, h('p', { class: 'vide' }, msg));
  };
  selDebut.addEventListener('change', () => {
    debutH = Number(selDebut.value);
    if (finH <= debutH) { finH = debutH + 1; selFin.value = String(finH); }
    dessiner();
  });
  selFin.addEventListener('change', () => {
    finH = Number(selFin.value);
    if (debutH >= finH) { debutH = finH - 1; selDebut.value = String(debutH); }
    dessiner();
  });
  dessiner();
  return h('section', { 'aria-labelledby': 'titre-conv' },
    h('h3', { id: 'titre-conv' }, "Les modèles ont-ils changé d'avis ?"),
    aide,
    attendre ? null : h('div', { class: 'conv-plage' },
      h('label', { for: 'conv-debut' }, 'De'), selDebut, h('label', { for: 'conv-fin' }, 'à'), selFin),
    zone);
}

// ---------------------------------------------------------------- heure par heure

function flecheDirection(dir, favorable) {
  return s('svg', { class: `dir ${favorable ? 'dir--ok' : 'dir--hors'}`, viewBox: '-10 -10 20 20', width: 18, height: 18, 'aria-hidden': 'true', focusable: 'false' },
    s('path', { d: 'M0 -8 L6 4 H2 V8 H-2 V4 H-6 Z', transform: `rotate(${(dir + 180) % 360})`, fill: 'currentColor' }));
}

/**
 * Rafales au-dessus de la plage de l'aile de l'heure (décision de Mathieu, 2026-12-06) : l'heure reste dans le créneau
 * (règle n° 5, vent moyen seul), mais la coche verte devient « rafales fortes » en orange. Rafales ou aile inconnues : non.
 */
function rafalesFortes(profil, aile, rafales) {
  const a = aile === null || aile === undefined ? null : profil.ailes.find((x) => x.id === aile);
  return !!a && Number.isFinite(rafales) && rafales > a.vent_max_nd;
}

function texteStatutHeure(e, type, aile, mots, rafales = null) {
  const { profil } = e;
  if (type === 'orage') return h('span', { class: 'hh-orage' }, icone.orage(), ' orage');
  if (type === 'indisponible') return h('span', { class: 'hh-nd' }, 'indisponible');
  if (type === 'creneau' && rafalesFortes(profil, aile, rafales)) {
    return h('span', { class: 'hh-ok hh-ok--raf' }, `créneau ${nomAile(profil, aile)} · rafales fortes`);
  }
  if (type === 'creneau') return h('span', { class: 'hh-ok' }, icone.ok(), ` créneau ${nomAile(profil, aile)}`);
  if (type === 'court') return h('span', { class: 'hh-court' }, `trop court (créneau < ${profil.creneau.duree_min_h} h)`);
  return h('span', { class: 'hh-hors' }, mots.length ? mots.join(', ') : 'hors plage');
}

function ligneHeure(e, lac, ev, type, modeleId) {
  const { profil } = e;
  const favorable = ev.dir !== null && dansSecteurs(ev.dir, lac.secteurs, profil.direction.tolerance_deg);
  const raf = type === 'creneau' && rafalesFortes(profil, ev.aile, ev.rafales) ? ' hh-ligne--rafales' : '';
  return h('li', { class: `hh-ligne${type === 'creneau' ? ' hh-ligne--creneau' : ''}${raf}` },
    h('span', { class: 'hh-heure' }, formatHeure(ev.t, profil.fuseau)),
    h('span', { class: 'hh-vent' },
      ev.vent === null ? 'indisponible' : [h('strong', {}, ventTexte(ev.vent, profil)), ' nd'],
      ev.rafales === null ? null : h('span', { class: 'hh-raf' }, `rafales ${formatNombre(ev.rafales)}`)),
    h('span', { class: 'hh-dir' }, ev.dir === null ? 'direction indisponible' : [flecheDirection(ev.dir, favorable), ` ${formatDirection(ev.dir)}`]),
    h('span', { class: 'hh-statut' }, texteStatutHeure(e, type, ev.aile, motsRaisons(ev), ev.rafales)),
    h('span', { class: 'hh-meteo' }, groupeMeteoPlage(e, lac, modeleId, ev.t, ev.t + 3600000)));
}

/** Météo d'une plage d'heures d'un modèle (core.meteoCreneau, ciel emprunté si besoin), prête à afficher ; modèle nommé en dessous. */
function groupeMeteoPlage(e, lac, modeleId, debut, fin) {
  const series = e.donnees.series.filter((x) => x.lac === lac.id);
  const m = meteoCreneau(series, modeleId, debut, fin, { profil: e.profil, emprunterCiel: true });
  return m.heuresInconnues.length === Math.round((fin - debut) / 3600000)
    ? h('span', { class: 'meteo-groupe' }, pictoCiel(null, 18), h('span', {}, 'météo indisponible'))
    : groupeMeteo(m, e.profil.fuseau);
}

function ligneGroupe(e, lac, g, modeleId) {
  const { profil } = e;
  const f = profil.fuseau;
  const heures = g.fin - g.debut > 3600000 ? `${formatHeure(g.debut, f)}–${formatHeure(g.fin, f)}` : formatHeure(g.debut, f);
  const favorable = g.dir !== null && dansSecteurs(g.dir, lac.secteurs, profil.direction.tolerance_deg);
  const raf = g.rafMin === null ? null : `rafales ${formatIntervalle(g.rafMin, g.rafMax, '').trim()}`;
  const fortes = g.type === 'creneau' && rafalesFortes(profil, g.aile, g.rafMax) ? ' hg-ligne--rafales' : '';
  return h('li', { class: `hg-ligne${g.type === 'creneau' ? ' hg-ligne--creneau' : ''}${fortes}` },
    h('span', { class: 'hg-heures' }, heures),
    h('span', { class: 'hg-statut' }, texteStatutHeure(e, g.type, g.aile, g.mots, g.rafMax)),
    h('span', { class: 'hg-vent' },
      g.ventMin === null ? 'vent indisponible' : h('strong', {}, intervalleVent(g.ventMin, g.ventMax, profil)),
      raf ? h('span', { class: 'hh-raf' }, ` · ${raf}`) : null),
    h('span', { class: 'hg-dir' }, g.dir === null ? 'direction indisponible' : [flecheDirection(g.dir, favorable), ` ${formatDirection(g.dir)}`]),
    h('span', { class: 'hg-meteo' }, groupeMeteoPlage(e, lac, modeleId, g.debut, g.fin)));
}

function heureParHeure(e, c, lac, ctx, idRef) {
  const modeles = c.parModele.filter((m) => m.couvert).map((m) => m.modele);
  if (!modeles.length) return null;
  const zone = h('div', { class: 'hh-zone' });
  const titre = h('h3', { id: 'titre-heures' });
  const choix = h('select', { class: 'choix', id: 'choix-modele' },
    modeles.map((id) => h('option', { value: id, selected: id === idRef }, `${formatModele(id)} · ${descriptionModele(id)}`)));
  const dessiner = () => {
    const id = choix.value;
    const serie = serieDe(e.donnees.series, lac.id, id, 0);
    const analyse = serie ? analyserJour(serie, c.jour, ctx) : null;
    const evs = analyse ? analyse.evaluations.filter((ev) => !ev.raisons.includes('nuit')) : [];
    // Pour le modèle du statut, le créneau surligné est celui du résumé ; pour un autre, son propre meilleur créneau.
    const cren = id === idRef ? c.creneau : (analyse ? analyse.creneau : null);
    remplacer(titre, `Créneaux · ${formatModeleResolution(id)}`);
    if (!evs.length) { remplacer(zone, h('p', { class: 'vide' }, 'Prévision heure par heure indisponible pour ce modèle.')); return; }
    const groupes = grouperHeures(evs, cren);
    const dedans = (t) => !!cren && t >= cren.debut && t < cren.fin;
    const typeDe = (ev) => (ev.orage ? 'orage' : ev.etat === 'indisponible' ? 'indisponible' : ev.etat === 'navigable' ? (dedans(ev.t) ? 'creneau' : 'court') : 'hors');
    const toutes = meteoCreneau(e.donnees.series.filter((x) => x.lac === lac.id), id, evs[0].t, evs[evs.length - 1].t + 3600000, { profil: e.profil, emprunterCiel: true });
    remplacer(zone,
      h('p', { class: 'aide' }, `${toutes.ciel !== null && toutes.cielEmprunte ? `Ciel : ${formatModele(toutes.cielModele)}. ` : ''}Une heure sans donnée s'affiche « indisponible », jamais estimée.`),
      h('ul', { class: 'hg' }, groupes.map((g) => ligneGroupe(e, lac, g, id))),
      h('details', { class: 'repli repli--heures' },
        h('summary', {}, 'Détail heure par heure'),
        h('ul', { class: 'hh' }, evs.map((ev) => ligneHeure(e, lac, ev, typeDe(ev), id)))));
  };
  choix.addEventListener('change', dessiner);
  dessiner();
  return {
    section: h('section', { 'aria-labelledby': 'titre-heures' }, titre, zone),
    // Le choix d'un autre modèle redessine « Heure par heure » : il est rangé dans le repli « Modèles ».
    selecteur: modeles.length > 1 ? h('div', { class: 'hh-modele' },
      h('label', { for: 'choix-modele' }, 'Voir ce que prévoit un autre modèle (change « Créneaux »)'), choix) : null,
  };
}

// ---------------------------------------------------------------- vue

/** Modèle de référence du détail : celui du statut, sinon le premier modèle qui couvre le jour. */
function modeleReference(c) {
  if (c.modele) return c.modele;
  const m = c.parModele.find((x) => x.couvert);
  return m ? m.modele : null;
}

/** « Plus d'infos » : grille jour par jour des modèles, balise, cartes, soleil, directions favorables, sources. */
function plusDInfos(e, c, lac, ctx) {
  const jourSoleil = ctx.soleil && ctx.soleil.jours[c.jour];
  const couverts = c.parModele.filter((m) => m.couvert).map((m) => formatModeleResolution(m.modele));
  return h('details', { class: 'repli repli--infos' },
    h('summary', {}, "Plus d'infos"),
    h('div', { class: 'repli-corps' },
      c.parModele.length ? [h('h4', {}, 'Ce que chaque modèle prévoit, jour après jour'), grille(e, c, lac, ctx)] : null,
      h('h4', {}, 'Route, balise et cartes'),
      h('p', { class: 'aide' }, typeof e.profil.temps_route_min[lac.id] === 'number' ? `Temps de route : ${formatDuree(e.profil.temps_route_min[lac.id])}.` : 'Temps de route : inconnu.'),
      blocBalise(e, lac),
      liensExternes(lac),
      jourSoleil ? h('p', { class: 'aide' }, `Jour : lever ${formatHeureMinute(jourSoleil.lever, e.profil.fuseau)}, coucher ${formatHeureMinute(jourSoleil.coucher, e.profil.fuseau)}. Seules les heures de jour comptent.`) : null,
      h('p', { class: 'aide' }, resumeSecteurs(e, lac)),
      h('h4', {}, 'Sources'),
      h('p', { class: 'aide' }, `Prévisions : Open-Meteo (CC BY 4.0)${couverts.length ? `, modèles ${couverts.join(', ')}` : ''}. Balise : OpenWindMap.`)));
}

/** `lien` = { lac, jour } lu dans l'adresse. */
export function vueDetail(e, lien) {
  const lac = e.lacs.find((l) => l.id === lien.lac);
  if (!lac) {
    return message(e, "Ce spot n'est pas dans votre liste. Un spot personnel n'existe que sur le téléphone où il a été ajouté : ajoutez-le ici, ou importez votre liste.",
      e.a(e.hrefSpots(), { class: 'bouton' }, 'Ouvrir Mes spots'));
  }
  if (!e.bilan.jours.includes(lien.jour)) {
    return message(e, `Le ${jourLong(lien.jour)} est hors de la prévision (aujourd'hui à J+${e.bilan.jours.length - 1}).`);
  }
  const ligneLac = e.bilan.lacs.find((l) => l.id === lac.id);
  if (!ligneLac) {
    return message(e, `${lac.nom} est décoché dans Mes spots.`,
      e.a(e.hrefSpots(), { class: 'bouton' }, 'Ouvrir Mes spots'));
  }
  const c = ligneLac.cases.find((x) => x.jour === lien.jour);
  const k = ecartJours(e.aujourdhui, c.jour);
  const soleilLac = e.donnees.soleil.find((x) => x.lac === lac.id) || null;
  const ctx = { profil: e.profil, lac, soleil: soleilLac, maintenant: e.maintenant };
  const idRef = modeleReference(c);
  const serie = idRef ? serieDe(e.donnees.series, lac.id, idRef, 0) : null;
  const analyse = serie ? analyserJour(serie, c.jour, ctx) : null;
  const evs = analyse ? analyse.evaluations.filter((ev) => !ev.raisons.includes('nuit')) : [];
  const orages = evs.filter((ev) => ev.orage);
  // Plage du graphique : le créneau, sinon 10 h-16 h ; la même plage donne l'évolution du vent du résumé.
  const plage = c.creneau
    ? { debutH: heureLocale(c.creneau.debut, e.profil.fuseau), finH: heureLocale(c.creneau.fin, e.profil.fuseau) }
    : { debutH: 10, finH: 16 };
  const seriesLac = e.donnees.series.filter((x) => x.lac === lac.id);
  const evolution = c.creneau && plage.finH > plage.debutH ? convergence(seriesLac, c.jour, plage.debutH, plage.finH, ctx).evolution : null;

  const ctxCommentaire = { ...ctx, creneau: c.creneau };
  const pluie = pluieAnnoncee(seriesLac, c.jour, ctxCommentaire);
  const analyseCommentaire = analyseSituation(seriesLac, c.jour, ctxCommentaire);

  const orage = orages.length
    ? h('p', { class: 'bandeau-orage', role: 'alert' },
      h('strong', {}, 'ORAGE prévu'),
      ` vers ${orages.map((ev) => formatHeure(ev.t, e.profil.fuseau)).join(', ')} : ${c.creneau ? 'ces heures sont exclues du créneau' : 'créneau non navigable'}.`)
    : null;

  const heures = heureParHeure(e, c, lac, ctx, idRef);
  const pourquoiBloc = pourquoi(e, c, lac, ctx, k);
  const convergenceBloc = c.parModele.some((m) => m.couvert) ? blocConvergence(e, lac, c, ctx, plage) : null;

  return h('section', { class: 'detail', 'aria-labelledby': 'titre-detail' },
    enteteHaut(e, lac, c.jour),
    barreJour(e, lac, c.jour),
    orage,
    resume(e, c, evs, evolution, pluie, blocRose(e, lac, directionPrevue(e, c, ctx, serie))),
    blocPalier(meteoDeCase(e, c, { emprunt: true })),
    c.statut === 'indisponible' && c.raisons.length ? h('p', { class: 'aide' }, c.raisons.join(' ; ')) : null,
    lac.balise ? null : h('p', { class: 'aide note-balise' }, "Pas de balise choisie : vérifiez le vent sur place avant d'aller à l'eau."),
    heures ? heures.section : null,
    pourquoiBloc || (heures && heures.selecteur) ? repli('Modèles', [pourquoiBloc, heures ? heures.selecteur : null]) : null,
    convergenceBloc ? repli('Courbes et analyse', [convergenceBloc, blocCommentaire(analyseCommentaire)]) : null,
    plusDInfos(e, c, lac, ctx));
}

/** Repli du détail : fermé au départ, titre et contenu. */
function repli(titre, contenu) {
  return h('details', { class: 'repli repli--bloc' },
    h('summary', {}, titre),
    h('div', { class: 'repli-corps' }, contenu));
}
