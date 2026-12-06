// vue-bilan.js : accueil = meilleur créneau, tableau des spots sur 11 jours (déplié), prochains bons plans.

import { h } from './dom.js';
import { recommander, margeJour, distanceSignee } from './core.js';
import {
  definitionStatut, libelleTendance, precisionStatut, formatDateHeure, formatDuree, formatNombre,
  jourLong, jourRelatif, jourCourt, jourMoyen, formatModele,
} from './texte.js';
import { donneesPerimees, alerteAile, serieDe, phraseSecurite, securiteForte, resumeCreneau, intervalleVent } from './resume.js';
import {
  badge, formeStatut, fleche, iconeAile, texteAiles, plageTexte, ligneVent, nomAccessible, sensAffiche, serieDeLaCase, meteoGros, meteoPetit, meteoDeCase, ventGros, heuresEtAile,
} from './composants.js';

const nomLac = (e, id) => (e.lacs.find((l) => l.id === id) || { nom: id }).nom;
const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function aile(e, c) {
  const a = texteAiles(e, c);
  return a ? h('span', { class: 'aile' }, iconeAile(), h('span', {}, a)) : null;
}

// ---------------------------------------------------------------- carte héros

function carteHeros(e, c) {
  const sens = sensAffiche(c);
  const alerte = alerteAile(c.creneau, e.profil);
  const m = meteoDeCase(e, c);
  const securite = phraseSecurite({ baisse: c.baisse, alerte, orage: !!m && m.ciel === 'orage', statut: c.statut });
  const route = e.profil.temps_route_min[c.lac];
  // En petit : conseil de tenue, pluie, modèle (toujours écrit), puis accord des modèles, tendance, route.
  const petit1 = m ? meteoPetit(m, e.profil.fuseau, { masquerCiel: true }) : [`Modèle : ${formatModele(c.modele)}`];
  return e.a(e.hrefDetail(c.lac, c.jour), { class: `heros heros--${c.statut}`, 'aria-label': nomAccessible(e, c) },
    h('span', { class: 'heros-haut' }, badge(c.statut, { nu: true }),
      e.tendancesEnAttente ? h('span', { class: 'heros-provisoire' }, 'provisoire') : null,
      h('span', { class: 'heros-quand' }, majuscule(jourRelatif(c.jour, e.aujourdhui)))),
    h('span', { class: 'heros-lac' }, nomLac(e, c.lac)),
    securite ? h('span', { class: `securite${m && m.ciel === 'orage' ? ' securite--orage' : ''}${securiteForte({ baisse: c.baisse, alerte, orage: !!m && m.ciel === 'orage' }) ? '' : ' securite--douce'}` },
      h('span', { 'aria-hidden': 'true' }, '⚠ '), securite) : null,
    ventGros(e, c),
    heuresEtAile(e, c),
    m ? meteoGros(m, e.profil.fuseau, { masquerCiel: true }) : null,
    h('span', { class: 'petit' }, petit1.join(' · ')),
    h('span', { class: 'petit' }, precisionStatut(c.baisse ? c.baisse.de : c.statut),
      sens ? [' · ', fleche(sens, { decorative: true }), ` tendance du vent : ${libelleTendance(sens)}`] : null,
      typeof route === 'number' ? ` · ${formatDuree(route)} de route` : null),
    h('span', { class: 'heros-bas' },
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
  // Spots dont tous les jours sont indisponibles : on le dit, on ne les compte pas comme « sans créneau ».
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
  const portee = lacsSansDonnee.length ? 'pour les autres spots' : 'pour les spots affichés';
  return h('div', { class: 'vide' },
    h('p', {}, h('strong', {}, `Aucun créneau annoncé sur les ${joursCouverts(e)} prochains jours ${portee}.`)),
    h('p', {}, "Le vent est hors de la plage de vos ailes, ou il vient d'une direction défavorable."),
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
    if (lignes.length >= 3) break;
  }
  return lignes;
}

/** Une ligne par bon plan, tout entière cliquable : statut, jour et spot, heures et vent, aile. */
function ligneBonPlan(e, c) {
  const sens = sensAffiche(c);
  return h('li', {}, e.a(e.hrefDetail(c.lac, c.jour), { class: `ligne-plan ligne-plan--${c.statut}`, 'aria-label': nomAccessible(e, c) },
    badge(c.statut),
    h('span', { class: 'plan-texte' }, h('strong', {}, jourCourt(c.jour)), ` ${nomLac(e, c.lac)}`,
      c.creneau ? h('span', { class: 'plan-heures' }, `${plageTexte(c.creneau, e.profil.fuseau)} · ${ligneVent(e, c).vent}`) : null),
    aile(e, c),
    fleche(sens, { decorative: true }) || h('span', { class: 'fleche-vide' })));
}

function sectionBonsPlans(e) {
  const lignes = bonsPlans(e);
  if (!lignes.length) return null;
  return h('section', { 'aria-labelledby': 'titre-plans' },
    h('h2', { id: 'titre-plans' }, 'Les prochains bons plans'),
    h('ul', { class: 'liste-plans' }, lignes.map((c) => ligneBonPlan(e, c))));
}

// ---------------------------------------------------------------- tableau

// Mot écrit dans chaque case (jamais la couleur seule) : une case vide dit « pas de créneau », une donnée absente « Indispo. ».
const MOT_CASE = { go: 'Go', probable: 'Probable', possible: 'Possible', doute: 'Doute', annule: 'Annulé', aucun: 'pas de créneau', indisponible: 'Indispo.' };

function caseTableau(e, c) {
  const sens = sensAffiche(c);
  if (c.statut === 'aucun') {
    // Case vide : un « – » seul à l'écran, la phrase complète pour les lecteurs d'écran.
    return h('td', {}, e.a(e.hrefDetail(c.lac, c.jour), { class: 'case case--aucun' },
      h('span', { 'aria-hidden': 'true', class: 'case-tiret' }, '–'), h('span', { class: 'sr' }, nomAccessible(e, c))));
  }
  return h('td', {}, e.a(e.hrefDetail(c.lac, c.jour), { class: `case case--${c.statut}`, 'aria-label': nomAccessible(e, c) },
    h('span', { class: 'case-ligne' }, formeStatut(c.statut), fleche(sens, { decorative: true })),
    h('span', { class: 'case-mot' }, MOT_CASE[c.statut] || MOT_CASE.indisponible),
    h('span', { class: 'case-aile' }, texteAiles(e, c) || ' '),
    ventCase(e, c)));
}

/** Vent moyen du créneau, en petit sous l'aile (« 13–14 nd ») ; donnée absente : rien. */
function ventCase(e, c) {
  if (!c.creneau) return null;
  const r = resumeCreneau(c.creneau, serieDeLaCase(e, c), e.profil);
  if (r.ventMin === null || r.ventMax === null) return null;
  return h('span', { class: 'case-vent-texte' }, intervalleVent(r.ventMin, r.ventMax, e.profil));
}

function tableau(e) {
  const entete = h('tr', {}, h('th', { scope: 'col', class: 'coin' }, 'Spot'),
    e.bilan.jours.map((j, i) => {
      const [sem, num] = jourCourt(j).split(' ');
      return h('th', { scope: 'col', class: i === 0 ? 'jour jour--auj' : 'jour' },
        h('span', { class: 'sr' }, jourLong(j)),
        h('span', { 'aria-hidden': 'true' }, sem), h('span', { class: 'jour-num', 'aria-hidden': 'true' }, num));
    }));
  const vide = (l) => l.cases.every((c) => c.statut === 'aucun');
  // Un spot sans aucun créneau sur toute la période ne prend pas une ligne de tirets : il est listé sous le tableau.
  const tous = e.bilan.lacs.every(vide);
  const affiches = tous ? e.bilan.lacs : e.bilan.lacs.filter((l) => !vide(l));
  const lignes = affiches.map((l) => {
    const route = e.profil.temps_route_min[l.id];
    return h('tr', {},
      h('th', { scope: 'row', class: 'nom-lac' }, l.nom,
        typeof route === 'number' ? h('span', { class: 'nom-route' }, h('span', { 'aria-hidden': 'true' }, `≈ ${formatDuree(route)}`), h('span', { class: 'sr' }, `, ${formatDuree(route)} de route`)) : null),
      l.cases.map((c) => caseTableau(e, c)));
  });
  const defilement = h('div', { class: 'tableau', role: 'region', 'aria-label': 'Statut de chaque spot pour chaque jour, à faire défiler', tabindex: '0' },
    h('table', { class: 'bilan' }, h('caption', { class: 'sr' }, `Statut de chaque spot pour chaque jour, d'aujourd'hui à J+${e.bilan.jours.length - 1}`),
      h('thead', {}, entete), h('tbody', {}, lignes)));
  const sans = tous ? [] : e.bilan.lacs.filter(vide);
  const cadre = h('div', { class: 'tableau-cadre' }, defilement);
  const maj = () => cadre.classList.toggle('fin', defilement.scrollLeft + defilement.clientWidth >= defilement.scrollWidth - 2);
  defilement.addEventListener('scroll', maj, { passive: true });
  requestAnimationFrame(maj);
  if (!sans.length) return cadre;
  const jour0 = e.bilan.jours[0];
  const liste = [];
  sans.forEach((l, i) => {
    if (i) liste.push(', ');
    liste.push(e.a(e.hrefDetail(l.id, jour0), { class: 'lien-sans' }, l.nom));
  });
  return h('div', {}, cadre, h('p', { class: 'sans-creneau' }, `Sans créneau sur ${e.bilan.jours.length} jours : `, liste));
}

/** La légende (une seule) : les formes et mots des cases et les flèches ; les définitions dans un repli juste dessous. */
function legende(e) {
  const statuts = h('p', { class: 'legende-ligne' },
    ['go', 'probable', 'possible', 'doute', 'annule', 'aucun', 'indisponible'].map((st) => h('span', { class: 'legende-item' }, formeStatut(st, 14), ` ${MOT_CASE[st]}`)));
  const tendances = h('p', { class: 'legende-ligne' }, 'Flèche :',
    ['hausse', 'stable', 'baisse'].map((sens) => h('span', { class: 'legende-item' }, fleche(sens, { decorative: true }), ` ${libelleTendance(sens)}`)));
  const definitions = h('ul', { class: 'legende' },
    ['go', 'probable', 'possible', 'doute', 'annule', 'aucun', 'indisponible'].map((s) => h('li', {},
      badge(s, { mot: s === 'indisponible' ? 'Indisponible' : s === 'aucun' ? 'Pas de créneau' : null }), ` ${definitionStatut(s)}`)),
    h('li', {}, 'Flèches : ', fleche('hausse', { decorative: true }), ` ${libelleTendance('hausse')}, `,
      fleche('stable', { decorative: true }), ` ${libelleTendance('stable')}, `,
      fleche('baisse', { decorative: true }), ` ${libelleTendance('baisse')}. Pas de flèche : tendance inconnue à cette échéance.`),
    h('li', {}, "Sous l'aile : vent moyen du créneau, en nœuds (nd)."));
  return h('div', { class: 'legende-bloc' }, statuts, tendances,
    h('details', { class: 'repli repli--legende' }, h('summary', {}, 'Que veulent dire les statuts ?'), h('div', { class: 'repli-corps' }, definitions)));
}

function sectionTableau(e) {
  return h('section', { 'aria-labelledby': 'titre-jours' },
    h('h2', { id: 'titre-jours' }, `Les ${joursCouverts(e)} prochains jours, spot par spot`),
    lignesMaj(e),
    h('p', { class: 'defile-aide', 'aria-hidden': 'true' }, 'jours suivants →'),
    tableau(e), legende(e));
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
      principal ? h('p', { class: 'aide aide--carte' }, `Le plus favorable des ${joursCouverts(e)} prochains jours, tous spots confondus.`) : null,
      principal ? carteHeros(e, principal) : sansHeros(e)),
    sectionTableau(e),
    sectionBonsPlans(e) || '');
  return frag;
}

