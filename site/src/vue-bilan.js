// vue-bilan.js : accueil = meilleur créneau, prochains bons plans, tableau des lacs sur 11 jours (replié).

import { h } from './dom.js';
import { recommander, margeJour, distanceSignee } from './core.js';
import {
  definitionStatut, phraseBaisse, libelleTendance, libelleStatut, precisionStatut, formatDateHeure, formatDuree, formatNombre,
  jourLong, jourRelatif, jourCourt, jourMoyen, formatModele,
} from './texte.js';
import { donneesPerimees, alerteAile, serieDe } from './resume.js';
import {
  badge, formeStatut, fleche, iconeAile, texteAiles, plageTexte, ligneVent, nomAccessible, sensAffiche, ligneMeteo, groupeMeteo, meteoDeCase,
} from './composants.js';

const nomLac = (e, id) => (e.lacs.find((l) => l.id === id) || { nom: id }).nom;
const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function aile(e, c) {
  const a = texteAiles(e, c);
  return a ? h('span', { class: 'aile' }, iconeAile(), h('span', {}, a)) : null;
}

// ---------------------------------------------------------------- carte héros

function carteHeros(e, c) {
  const l = ligneVent(e, c);
  const sens = sensAffiche(c);
  const alerte = alerteAile(c.creneau, e.profil);
  return e.a(e.hrefDetail(c.lac, c.jour), { class: `heros heros--${c.statut}`, 'aria-label': nomAccessible(e, c) },
    h('span', { class: 'heros-haut' }, badge(c.statut, { nu: true }),
      e.tendancesEnAttente ? h('span', { class: 'heros-provisoire' }, 'provisoire') : null,
      h('span', { class: 'heros-quand' }, majuscule(jourRelatif(c.jour, e.aujourdhui)))),
    h('span', { class: 'heros-lac' }, nomLac(e, c.lac)),
    h('span', { class: 'heros-heures' }, plageTexte(c.creneau, e.profil.fuseau), aile(e, c)),
    h('span', { class: 'heros-vent' }, l.texte),
    c.baisse ? h('span', { class: 'baisse' }, phraseBaisse(c.baisse)) : null,
    ligneMeteo(meteoDeCase(e, c), e.profil.fuseau, { masquerCiel: true }),
    alerte ? h('span', { class: 'alerte-aile' }, alerte.texte) : null,
    h('span', { class: 'heros-bas' },
      h('span', { class: 'heros-precision' }, precisionStatut(c.baisse ? c.baisse.de : c.statut),
        sens ? [' · ', fleche(sens, { decorative: true }), ` ${libelleTendance(sens)}`] : null),
      h('span', { class: 'voir-detail', 'aria-hidden': 'true' }, 'Voir le détail ›')));
}

/** Nombre de jours réellement couverts par au moins un modèle (aujourd'hui compris). */
function joursCouverts(e) {
  return e.bilan.jours.filter((_, i) => e.bilan.lacs.some((l) => l.cases[i].statut !== 'indisponible')).length;
}

/** Le jour et le lac dont le vent moyen est le plus proche de la plage navigable (affichage seulement). */
function leMoinsLoin(e) {
  let meilleur = null;
  for (const l of e.bilan.lacs) {
    const lac = e.lacs.find((x) => x.id === l.id);
    const soleil = e.donnees.soleil.find((x) => x.lac === l.id) || null;
    for (const c of l.cases) {
      const ref = c.parModele.find((m) => m.couvert);
      const serie = ref ? serieDe(e.donnees.series, l.id, ref.modele, 0) : null;
      const mj = serie ? margeJour(serie, c.jour, { profil: e.profil, lac, soleil, maintenant: e.maintenant }) : null;
      if (!mj || !Number.isFinite(mj.vent)) continue;
      const ecart = distanceSignee(mj.vent, e.profil.ailes);
      if (!meilleur || ecart > meilleur.ecart) meilleur = { c, vent: mj.vent, ecart, modele: ref.modele };
    }
  }
  return meilleur;
}

function sansHeros(e) {
  // Lacs dont tous les jours sont indisponibles : on le dit, on ne les compte pas comme « sans créneau ».
  const lacsSansDonnee = e.bilan.lacs.filter((l) => l.cases.every((c) => c.statut === 'indisponible'));
  const lacsAvecDonnee = e.bilan.lacs.length - lacsSansDonnee.length;
  const liste = lacsSansDonnee.length
    ? h('p', { class: 'aide' }, `Prévisions indisponibles pour : ${lacsSansDonnee.map((l) => l.nom).join(', ')}.`) : null;
  if (!lacsAvecDonnee) {
    return h('div', { class: 'vide' },
      h('p', {}, h('strong', {}, 'Prévisions indisponibles pour le moment : aucune recommandation.')), liste);
  }
  const proche = leMoinsLoin(e);
  const minimum = Math.min(...e.profil.ailes.map((a) => a.vent_min_nd));
  const portee = lacsSansDonnee.length ? 'pour les autres lacs' : 'pour les lacs affichés';
  return h('div', { class: 'vide' },
    h('p', {}, h('strong', {}, `Aucun créneau annoncé sur les ${joursCouverts(e)} prochains jours ${portee}.`)),
    h('p', {}, "Le vent est hors de la plage de tes ailes, ou il vient d'une direction défavorable."),
    liste,
    proche ? e.a(e.hrefDetail(proche.c.lac, proche.c.jour), { class: 'lien-proche' },
      `Le plus proche : ${jourMoyen(proche.c.jour)} à ${nomLac(e, proche.c.lac)}, ${formatNombre(proche.vent)} nd de vent moyen, `
      + `${proche.vent < minimum ? `trop faible (minimum ${formatNombre(minimum)} nd)` : 'trop fort'} (${formatModele(proche.modele)})`) : null);
}

// ---------------------------------------------------------------- prochains bons plans

/** Une meilleure option par jour (même ordre que la recommandation de core.js), hors celle de la carte héros. */
/** La meilleure option d'un jour (même ordre que la recommandation de core.js), ou null ; `sauf` : case à écarter. */
function meilleurDuJour(e, jour, sauf = null) {
  const bilanJour = {
    ...e.bilan,
    lacs: e.bilan.lacs.map((l) => ({
      ...l, cases: l.cases.filter((c) => c.jour === jour && !(sauf && c.lac === sauf.lac && c.jour === sauf.jour)),
    })),
  };
  return recommander(bilanJour, e.profil).principal;
}

function bonsPlans(e) {
  const principal = e.reco.principal;
  const lignes = [];
  for (const jour of e.bilan.jours.slice(1)) {
    const meilleure = meilleurDuJour(e, jour, principal);
    if (meilleure) lignes.push(meilleure);
    if (lignes.length >= 5) break;
  }
  return lignes;
}

function ligneBonPlan(e, c) {
  const sens = sensAffiche(c);
  return h('li', {}, e.a(e.hrefDetail(c.lac, c.jour), { class: `ligne-plan ligne-plan--${c.statut}`, 'aria-label': nomAccessible(e, c) },
    badge(c.statut),
    h('span', { class: 'plan-texte' }, h('strong', {}, jourCourt(c.jour)), ` ${nomLac(e, c.lac)}`,
      c.creneau ? h('span', { class: 'plan-heures' }, `${plageTexte(c.creneau, e.profil.fuseau)} · ${ligneVent(e, c).vent}`) : null,
      typeof e.profil.temps_route_min[c.lac] === 'number'
        ? h('span', { class: 'plan-route' }, `${formatDuree(e.profil.temps_route_min[c.lac])} de route`) : null),
    aile(e, c),
    fleche(sens, { decorative: true }) || h('span', { class: 'fleche-vide' }),
    h('span', { class: 'plan-bas' },
      c.creneau ? groupeMeteo(meteoDeCase(e, c), e.profil.fuseau, { masquerCiel: true }) : null,
      h('span', { class: 'voir-detail voir-detail--ligne', 'aria-hidden': 'true' }, 'Voir le détail ›'))));
}

function sectionBonsPlans(e) {
  const lignes = bonsPlans(e);
  if (!lignes.length) return null;
  return h('section', { 'aria-labelledby': 'titre-plans' },
    h('h2', { id: 'titre-plans' }, 'Les prochains bons plans'),
    h('ul', { class: 'liste-plans' }, lignes.map((c) => ligneBonPlan(e, c))));
}

// ---------------------------------------------------------------- rangée de jours

/** Un jour par pastille : ouvre le détail du meilleur lac de ce jour (sans créneau : du premier lac). */
function rangeeJours(e) {
  const premier = e.bilan.lacs[0];
  if (!premier) return null;
  const puces = e.bilan.jours.map((jour, i) => {
    const meilleure = meilleurDuJour(e, jour);
    const c = meilleure || premier.cases.find((x) => x.jour === jour);
    const [sem, num] = jourCourt(jour).split(' ');
    const statut = meilleure ? libelleStatut(c.statut) : 'aucun créneau';
    const court = nomLac(e, c.lac).replace(/\s*\(.*\)/, '');
    return h('li', {}, e.a(e.hrefDetail(c.lac, jour), {
      class: `puce-jour${i === 0 ? ' puce-jour--auj' : ''}${meilleure ? ` puce-jour--${c.statut}` : ''}`,
      'aria-label': `${jourLong(jour)}, ${statut}, ${nomLac(e, c.lac)}`,
    },
    h('span', { class: 'puce-sem' }, i === 0 ? 'auj.' : sem, ' ', num),
    meilleure ? formeStatut(c.statut) : h('span', { class: 'puce-vide' }, '–'),
    h('span', { class: 'puce-lac' }, court)));
  });
  const defilement = h('ul', { class: 'rangee-jours' }, puces);
  const cadre = h('div', { class: 'tableau-cadre' }, defilement);
  const maj = () => cadre.classList.toggle('fin', defilement.scrollLeft + defilement.clientWidth >= defilement.scrollWidth - 2);
  defilement.addEventListener('scroll', maj, { passive: true });
  requestAnimationFrame(maj);
  return h('section', { 'aria-labelledby': 'titre-jours' },
    h('h2', { id: 'titre-jours' }, "Voir le détail d'un autre jour"),
    cadre);
}

/** Une ligne de légende : formes des statuts et flèches de tendance. */
function legendeLigne() {
  return h('p', { class: 'legende-ligne' },
    ['go', 'probable', 'possible', 'doute'].map((st) => h('span', { class: 'legende-item' }, formeStatut(st, 14), ` ${libelleStatut(st)}`)),
    h('span', { class: 'legende-sep', 'aria-hidden': 'true' }, '·'),
    ['hausse', 'stable', 'baisse'].map((sens) => h('span', { class: 'legende-item' }, fleche(sens, { decorative: true }), ` ${libelleTendance(sens)}`)));
}

// ---------------------------------------------------------------- tableau

function caseTableau(e, c) {
  const sens = sensAffiche(c);
  return h('td', {}, e.a(e.hrefDetail(c.lac, c.jour), { class: `case case--${c.statut}`, 'aria-label': nomAccessible(e, c) },
    h('span', { class: 'case-ligne' }, formeStatut(c.statut), fleche(sens, { decorative: true })),
    h('span', { class: 'case-aile' }, texteAiles(e, c) || '\u00a0')));
}

function tableau(e) {
  const entete = h('tr', {}, h('th', { scope: 'col', class: 'coin' }, 'Lac'),
    e.bilan.jours.map((j, i) => {
      const [sem, num] = jourCourt(j).split(' ');
      return h('th', { scope: 'col', class: i === 0 ? 'jour jour--auj' : 'jour' },
        h('span', { class: 'sr' }, jourLong(j)),
        h('span', { 'aria-hidden': 'true' }, sem), h('span', { class: 'jour-num', 'aria-hidden': 'true' }, num));
    }));
  const lignes = e.bilan.lacs.map((l) => h('tr', {},
    h('th', { scope: 'row', class: 'nom-lac' }, l.nom), l.cases.map((c) => caseTableau(e, c))));
  const defilement = h('div', { class: 'tableau', role: 'region', 'aria-label': 'Statut de chaque lac pour chaque jour, à faire défiler', tabindex: '0' },
    h('table', { class: 'bilan' }, h('caption', { class: 'sr' }, `Statut de chaque lac pour chaque jour, d'aujourd'hui à J+${e.bilan.jours.length - 1}`),
      h('thead', {}, entete), h('tbody', {}, lignes)));
  const cadre = h('div', { class: 'tableau-cadre' }, defilement);
  const maj = () => cadre.classList.toggle('fin', defilement.scrollLeft + defilement.clientWidth >= defilement.scrollWidth - 2);
  defilement.addEventListener('scroll', maj, { passive: true });
  requestAnimationFrame(maj);
  return cadre;
}

function legende(e) {
  return h('ul', { class: 'legende' },
    ['go', 'probable', 'possible', 'doute', 'annule', 'aucun', 'indisponible'].map((s) => h('li', {},
      badge(s, { mot: s === 'indisponible' ? 'Indisponible' : null }), ` ${definitionStatut(s)}`)),
    h('li', {}, 'Flèches : ', fleche('hausse', { decorative: true }), ` ${libelleTendance('hausse')}, `,
      fleche('stable', { decorative: true }), ` ${libelleTendance('stable')}, `,
      fleche('baisse', { decorative: true }), ` ${libelleTendance('baisse')}. Pas de flèche : tendance inconnue à cette échéance.`));
}

function miniLegende() {
  return h('ul', { class: 'mini-legende', 'aria-label': 'Légende des formes' },
    ['go', 'probable', 'possible', 'doute', 'annule', 'aucun'].map((st) => h('li', {}, formeStatut(st, 14), ` ${libelleStatut(st)}`)));
}

function sectionTableau(e) {
  const p = new URLSearchParams(location.search);
  return h('details', { class: 'repli', open: p.get('tableau') === '1' },
    h('summary', {}, h('span', { class: 'repli-titre' }, `Les ${joursCouverts(e)} prochains jours, lac par lac`)),
    h('div', { class: 'repli-corps' },
      miniLegende(),
      h('p', { class: 'defile-aide', 'aria-hidden': 'true' }, 'jours suivants →'),
      tableau(e), legende(e)));
}

// ---------------------------------------------------------------- date des données

function lignesMaj(e) {
  const t = e.donnees.meta.horodatage ? e.donnees.meta.horodatage.courant : null;
  const perime = donneesPerimees(t, e.maintenant, e.profil.affichage.age_donnees_max_h);
  const texte = typeof t === 'number' ? `Données du ${formatDateHeure(t, e.profil.fuseau).replace(' à ', ', ')}` : 'Date des données : indisponible';
  return h('p', { class: `maj${perime ? ' maj--vieille' : ''}` },
    perime ? h('span', { class: 'maj-alerte' }, '⚠ ') : null, texte,
    perime ? ` : plus de ${formatNombre(e.profil.affichage.age_donnees_max_h)} h, rechargez la page` : null);
}

export function vueBilan(e) {
  const principal = e.reco.principal;
  const frag = document.createDocumentFragment();
  frag.append(
    h('section', { 'aria-labelledby': 'titre-reco' },
      h('h2', { id: 'titre-reco', tabindex: '-1' }, 'Meilleur créneau'),
      principal ? carteHeros(e, principal) : sansHeros(e)),
    rangeeJours(e) || '',
    sectionBonsPlans(e) || '',
    legendeLigne(),
    sectionTableau(e),
    lignesMaj(e));
  return frag;
}

