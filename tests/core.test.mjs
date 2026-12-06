import test from 'node:test';
import assert from 'node:assert/strict';
import {
  jourLocal, heureLocale, dansSecteurs, aileConseillee, evaluerHeure, creneaux, noterCreneau,
  meilleurCreneau, analyserJour, distanceSignee, margeJour, penteModele, tendance, analyserModeles,
  statutJour, bilan, recommander, changements, ventSurPlage, convergence,
  appliquerReglages, ajouterJours, analyseSituation, pluieAnnoncee, validerConfig,
} from '../site/src/core.js';
import { phraseAnalyse, detailAnalyse } from '../site/src/texte.js';
import {
  profil, lacs, lac, H, FUSEAU, vmin, vmax, tol, frontiere, ventCentre, CAPE, CODE_ORAGE,
  ts, dirFavorable, soleil, heure, jourComplet, serie, plage, ctx,
} from './aide.mjs';

const JOUR = '2026-06-17';
const L = 'bort';
const c0 = ctx(L, [JOUR]);
const ev = (sur, h = 14, id = L) => evaluerHeure(heure(id, JOUR, h, sur), ctx(id, [JOUR]));

// ------------------------------------------------------------ calendrier
test('jourLocal et heureLocale : jour de 25 h (25-10-2026)', () => {
  const t0 = ts('2026-10-25', 0);
  const hs = Array.from({ length: 25 }, (_, i) => t0 + i * H);
  assert.ok(hs.every((t) => jourLocal(t, FUSEAU) === '2026-10-25'));
  assert.equal(jourLocal(t0 + 25 * H, FUSEAU), '2026-10-26');
  assert.equal(hs.filter((t) => heureLocale(t, FUSEAU) === 2).length, 2);
  assert.equal(heureLocale(t0 + 25 * H, FUSEAU), 0);
});

test('jourLocal et heureLocale : jour de 23 h (29-03-2026)', () => {
  const t0 = ts('2026-03-29', 0);
  const hs = Array.from({ length: 23 }, (_, i) => t0 + i * H);
  assert.ok(hs.every((t) => jourLocal(t, FUSEAU) === '2026-03-29'));
  assert.equal(jourLocal(t0 + 23 * H, FUSEAU), '2026-03-30');
  assert.deepEqual(hs.map((t) => heureLocale(t, FUSEAU)).filter((h) => h >= 1 && h <= 3), [1, 3]);
});

test('ajouterJours traverse les fins de mois', () => {
  assert.equal(ajouterJours('2026-12-30', 3), '2027-01-02');
});

// ------------------------------------------------------------ direction et aile
test('dansSecteurs : secteur à cheval sur 0° (350° et 10°)', () => {
  const n = [{ debut: 337.5, fin: 22.5 }];
  assert.ok(dansSecteurs(350, n, 0));
  assert.ok(dansSecteurs(10, n, 0));
  assert.ok(dansSecteurs(0, n, 0));
  assert.ok(!dansSecteurs(180, n, 0));
  const s = lac('naussac').secteurs;
  assert.ok(dansSecteurs(350, s, tol) && dansSecteurs(10, s, tol));
});

test('dansSecteurs : limite exacte de la tolérance (incluse), modulo 360', () => {
  const s = [{ debut: 202.5, fin: 247.5 }];
  assert.ok(dansSecteurs(202.5 - tol, s, tol));
  assert.ok(!dansSecteurs(202.5 - tol - 0.1, s, tol));
  assert.ok(dansSecteurs(247.5 + tol, s, tol));
  assert.ok(!dansSecteurs(247.5 + tol + 0.1, s, tol));
  const n = [{ debut: 337.5, fin: 22.5 }];
  assert.ok(dansSecteurs(22.5 + tol, n, tol));
  assert.ok(dansSecteurs(337.5 - tol, n, tol));
  assert.ok(dansSecteurs(360 + 10, n, 0));
  assert.ok(!dansSecteurs(null, n, tol));
});

test('aileConseillee : bornes incluses, plus petite aile couvrante, indépendant de l\'ordre', () => {
  const ailes = profil.ailes;
  const inverse = [...ailes].reverse();
  assert.equal(aileConseillee(vmin, ailes).id, '7m');
  assert.equal(aileConseillee(vmax, ailes).id, '5m');
  assert.equal(aileConseillee(frontiere, ailes).id, '5m');
  assert.equal(aileConseillee(frontiere - 0.1, ailes).id, '7m');
  assert.equal(aileConseillee(vmax + 0.1, ailes), null);
  assert.equal(aileConseillee(vmin - 0.1, ailes), null);
  assert.equal(aileConseillee(null, ailes), null);
  for (const v of [vmin, frontiere - 0.1, frontiere, vmax, vmax + 0.1]) {
    assert.equal(aileConseillee(v, ailes)?.id, aileConseillee(v, inverse)?.id);
  }
});

// ------------------------------------------------------------ une heure
test('vent moyen sous la plage (rafales fortes) : non navigable', () => {
  const r = ev({ vent: vmin - 2, rafales: vmax });
  assert.equal(r.etat, 'non_navigable');
});

test('les rafales n\'ouvrent jamais la plage', () => {
  assert.equal(ev({ vent: vmin - 0.1, rafales: vmax + 10 }).etat, 'non_navigable');
});

test('bornes du vent moyen : plage de l\'aile, 25,1 refusé', () => {
  assert.equal(ev({ vent: vmin }).etat, 'navigable');
  assert.equal(ev({ vent: vmin }).aile, '7m');
  assert.equal(ev({ vent: vmax }).etat, 'navigable');
  assert.equal(ev({ vent: vmax }).aile, '5m');
  assert.equal(ev({ vent: vmax + 0.1 }).etat, 'non_navigable');
  assert.equal(ev({ vent: frontiere }).aile, '5m');
  assert.equal(ev({ vent: frontiere - 0.1 }).aile, '7m');
});

test('direction : hors secteur refusée, juste dans la tolérance acceptée', () => {
  const s = lac(L).secteurs[0];
  assert.equal(ev({ dir: s.debut - tol }).etat, 'navigable');
  assert.equal(ev({ dir: s.debut - tol - 0.1 }).etat, 'non_navigable');
  assert.equal(ev({ dir: s.fin + tol }).etat, 'navigable');
  assert.deepEqual(ev({ dir: s.fin + tol + 1 }).raisons, ['direction hors secteur']);
});

test('secteur N de Naussac : 350° et 10° navigables, 100° non', () => {
  const e = (dir) => evaluerHeure(heure('naussac', JOUR, 14, { dir }), ctx('naussac', [JOUR]));
  assert.equal(e(350).etat, 'navigable');
  assert.equal(e(10).etat, 'navigable');
  assert.equal(e(100).etat, 'non_navigable');
});

test('nuit : avant le lever exclue, lever et coucher inclus', () => {
  assert.equal(ev({}, 5).etat, 'non_navigable');
  assert.deepEqual(ev({}, 5).raisons, ['nuit']);
  assert.equal(ev({}, 6).etat, 'navigable'); // lever exact
  assert.equal(ev({}, 21).etat, 'navigable'); // coucher exact
  assert.equal(ev({}, 22).etat, 'non_navigable');
});

test('soleil inconnu : heure indisponible', () => {
  const r = evaluerHeure(heure(L, JOUR, 14), { ...c0, soleil: null });
  assert.equal(r.etat, 'indisponible');
});

test('lac absent : heure indisponible, jamais navigable sans contrôle de direction', () => {
  const r = evaluerHeure(heure(L, JOUR, 14), { ...c0, lac: null });
  assert.equal(r.etat, 'indisponible');
});

test('null de vent, de direction ou d\'orage : indisponible', () => {
  assert.equal(ev({ vent: null }).etat, 'indisponible');
  assert.equal(ev({ dir: null }).etat, 'indisponible');
  assert.equal(ev({ cape: null }).etat, 'indisponible');
  assert.equal(ev({ code: null }).etat, 'indisponible');
});

test('orage : CAPE 0 valide, CAPE au seuil bloque, juste dessous passe', () => {
  assert.equal(ev({ cape: 0 }).etat, 'navigable');
  assert.equal(ev({ cape: CAPE - 1 }).etat, 'navigable');
  const r = ev({ cape: CAPE });
  assert.equal(r.etat, 'non_navigable');
  assert.equal(r.orage, true);
  assert.equal(ev({ code: CODE_ORAGE }).etat, 'non_navigable');
});

test('orage avéré prime sur une valeur manquante', () => {
  assert.equal(ev({ cape: CAPE, vent: null }).etat, 'non_navigable');
});

test('AROME sans champ code : heure évaluée sur la CAPE seule', () => {
  const h = heure(L, JOUR, 14, { code: undefined });
  assert.ok(!('code' in h));
  assert.equal(evaluerHeure(h, c0).etat, 'navigable');
  assert.equal(evaluerHeure({ ...h, cape: CAPE }, c0).etat, 'non_navigable');
  // ni CAPE ni code : orage indéterminable
  assert.equal(evaluerHeure(heure(L, JOUR, 14, { code: undefined, cape: undefined }), c0).etat, 'indisponible');
});

test('rafales null : navigable, non rafaleux', () => {
  const r = ev({ rafales: null });
  assert.equal(r.etat, 'navigable');
  assert.equal(r.rafaleux, false);
});

test('rafaleux : écart strictement supérieur au réglage, l\'heure reste navigable', () => {
  const e = profil.vent.ecart_rafales_rafaleux_nd;
  assert.equal(ev({ vent: 15, rafales: 15 + e }).rafaleux, false);
  const r = ev({ vent: 15, rafales: 15 + e + 0.1 });
  assert.equal(r.rafaleux, true);
  assert.equal(r.etat, 'navigable');
});

test('pluie forte : signalée, pas bloquante', () => {
  const r = ev({ pluie: profil.pluie.forte_mm_par_h });
  assert.equal(r.pluieForte, true);
  assert.equal(r.etat, 'navigable');
  assert.equal(ev({ pluie: 0 }).pluieForte, false);
  assert.equal(ev({ pluie: null }).pluieForte, false);
});

test('ordre des ailes inversé : même évaluation', () => {
  const inverse = { ...profil, ailes: [...profil.ailes].reverse() };
  for (const vent of [vmin, frontiere - 0.1, frontiere, vmax, vmax + 0.1]) {
    const a = evaluerHeure(heure(L, JOUR, 14, { vent }), c0);
    const b = evaluerHeure(heure(L, JOUR, 14, { vent }), { ...c0, profil: inverse });
    assert.deepEqual(a, b);
  }
});

// ------------------------------------------------------------ créneaux
const heuresNav = (liste, sur = {}) => jourComplet(L, JOUR, liste, sur).map((h) => evaluerHeure(h, c0));

test('créneau : 13 h et 14 h donnent 13 h–15 h', () => {
  const [c] = creneaux(heuresNav([13, 14]), profil.creneau.duree_min_h);
  assert.equal(c.debut, ts(JOUR, 13));
  assert.equal(c.fin, ts(JOUR, 15));
  assert.equal(c.duree, 2);
});

test('une seule heure navigable : pas de créneau', () => {
  assert.equal(creneaux(heuresNav([14]), profil.creneau.duree_min_h).length, 0);
});

test('durée minimale réglable', () => {
  assert.equal(creneaux(heuresNav([14]), 1).length, 1);
  assert.equal(creneaux(heuresNav([13, 14]), 3).length, 0);
});

test('orage au milieu d\'un bloc de 3 h : deux blocs de 1 h, pas de créneau', () => {
  const hs = jourComplet(L, JOUR, [13, 14, 15]);
  hs[14] = { ...hs[14], cape: CAPE };
  const evals = hs.map((h) => evaluerHeure(h, c0));
  assert.equal(creneaux(evals, profil.creneau.duree_min_h).length, 0);
});

test('orage dans un bloc de 4 h : reste un bloc de 2 h', () => {
  const hs = jourComplet(L, JOUR, [13, 14, 15, 16]);
  hs[14] = { ...hs[14], cape: CAPE };
  const cs = creneaux(hs.map((h) => evaluerHeure(h, c0)), profil.creneau.duree_min_h);
  assert.equal(cs.length, 1);
  assert.equal(cs[0].debut, ts(JOUR, 15));
  assert.equal(cs[0].fin, ts(JOUR, 17));
});

test('null de vent au milieu d\'un bloc : l\'heure indisponible coupe', () => {
  const hs = jourComplet(L, JOUR, [13, 14, 15]);
  hs[14] = { ...hs[14], vent: null };
  const evals = hs.map((h) => evaluerHeure(h, c0));
  assert.equal(evals[14].etat, 'indisponible');
  assert.equal(creneaux(evals, profil.creneau.duree_min_h).length, 0);
});

test('heures consécutives = t espacés d\'une heure, y compris à travers le changement d\'heure', () => {
  const t1 = ts('2026-03-29', 1);
  const evals = [t1 + H, t1].map((t) => ({ t, etat: 'navigable' })); // désordonnées
  const [c] = creneaux(evals, 2);
  assert.equal(heureLocale(c.heures[1].t, FUSEAU), 3);
  assert.equal(c.fin - c.debut, 2 * H);
});

test('heures non contiguës : deux blocs distincts', () => {
  const cs = creneaux(heuresNav([9, 10, 13, 14, 15]), profil.creneau.duree_min_h);
  assert.deepEqual(cs.map((c) => c.duree), [2, 3]);
});

// ------------------------------------------------------------ note
const creneauDe = (id, liste, sur = {}) => {
  const cx = ctx(id, [JOUR]);
  const hs = jourComplet(id, JOUR, liste, {}, sur).map((h) => evaluerHeure(h, cx));
  return creneaux(hs, profil.creneau.duree_min_h)[0];
};
const note = (c, id = L, p = profil) => noterCreneau(c, id, p).note;

test('note : 0..100, composantes présentes, normalisée par la somme des poids', () => {
  const n = noterCreneau(creneauDe(L, plage(11, 14)), L, profil);
  assert.ok(n.note >= 0 && n.note <= 100);
  assert.deepEqual(Object.keys(n.composantes).sort(), Object.keys(profil.note_qualite.poids).sort());
  // note parfaite avec un lac à 0 minute de route : 100, quel que soit le total des poids
  const p = appliquerReglages(profil, {
    temps_route_min: { proche: 0 },
    note_qualite: { poids: { duree: 1, vent_centre_plage: 1, ecart_rafales: 1, direction_stable: 1, temps_sec: 1, temps_route: 1 } },
  });
  const centre = ventCentre('7m');
  const parfait = creneauDe(L, plage(11, 14), { vent: centre, rafales: centre });
  assert.equal(note(parfait, 'proche', p), 100);
  assert.equal(note(parfait, 'proche', profil), 100);
});

test('note : vent centré > bord de plage ; rafales ; pluie', () => {
  assert.ok(note(creneauDe(L, plage(11, 14), { vent: ventCentre('7m') })) > note(creneauDe(L, plage(11, 14), { vent: vmin })));
  const e = profil.vent.ecart_rafales_rafaleux_nd;
  assert.ok(note(creneauDe(L, plage(11, 14), { rafales: 15 })) > note(creneauDe(L, plage(11, 14), { rafales: 15 + e })));
  assert.ok(note(creneauDe(L, plage(11, 14))) > note(creneauDe(L, plage(11, 14), { pluie: 1 })));
});

test('note : un créneau plus long vaut plus ; à qualité égale, le lac proche gagne', () => {
  assert.ok(note(creneauDe(L, plage(11, 14))) > note(creneauDe(L, [13, 14])));
  const c = creneauDe(L, plage(11, 14));
  assert.ok(note(c, 'aydat') > note(c, 'pareloup'));
});

test('note : direction instable pénalisée (écart circulaire autour de 0°)', () => {
  const s = lac('naussac').secteurs[1]; // N : 337.5 -> 22.5
  const evalsDir = (dirs) => dirs.map((dir, i) => evaluerHeure(heure('naussac', JOUR, 11 + i, { dir }), ctx('naussac', [JOUR])));
  const stable = creneaux(evalsDir([355, 358, 2, 5]), 2)[0];
  const instable = creneaux(evalsDir([s.debut, 20, s.debut, 20]), 2)[0];
  const a = noterCreneau(stable, 'naussac', profil).composantes.direction_stable.valeur;
  const b = noterCreneau(instable, 'naussac', profil).composantes.direction_stable.valeur;
  assert.ok(a > b);
});

test('note : rafales inconnues = composante absente, pas comptée comme bonne', () => {
  const n = noterCreneau(creneauDe(L, plage(11, 14), { rafales: null }), L, profil);
  assert.equal(n.composantes.ecart_rafales, undefined);
});

// ------------------------------------------------------------ meilleur créneau, jour J
test('meilleurCreneau : garde la meilleure note du jour', () => {
  const hs = jourComplet(L, JOUR, [8, 9, 12, 13, 14, 15]);
  const c = meilleurCreneau(serie(L, 'arome_hd', hs), JOUR, c0);
  assert.equal(c.debut, ts(JOUR, 12));
  assert.equal(c.duree, 4);
  assert.equal(typeof c.note, 'number');
});

test('jour J : l’heure en cours compte, les heures passées non', () => {
  const hs = jourComplet(L, JOUR, plage(10, 17));
  const s = serie(L, 'arome_hd', hs);
  const c = meilleurCreneau(s, JOUR, { ...c0, maintenant: ts(JOUR, 15) });
  assert.equal(c.debut, ts(JOUR, 15));
  assert.equal(c.fin, ts(JOUR, 18));
  // à 15 h 30 : l'heure de 15 h est en cours, elle compte encore
  assert.equal(meilleurCreneau(s, JOUR, { ...c0, maintenant: ts(JOUR, 15) + 30 * 60000 }).debut, ts(JOUR, 15));
  // à 16 h 00 pile : l'heure de 15 h est terminée
  assert.equal(meilleurCreneau(s, JOUR, { ...c0, maintenant: ts(JOUR, 16) }).debut, ts(JOUR, 16));
  // à 17 h : une seule heure restante navigable (17 h) -> pas de créneau
  assert.equal(meilleurCreneau(s, JOUR, { ...c0, maintenant: ts(JOUR, 17) }), null);
});

test('analyserJour : couverture, jour sans soleil, série trop courte', () => {
  assert.equal(analyserJour(serie(L, 'arpege', jourComplet(L, JOUR)), JOUR, c0).couvert, true);
  assert.equal(analyserJour(serie(L, 'arome_hd', jourComplet(L, JOUR).slice(0, 15)), JOUR, c0).couvert, false);
  assert.equal(analyserJour(serie(L, 'arpege', jourComplet(L, JOUR)), JOUR, { ...c0, soleil: null }).couvert, false);
});

test('analyserJour sur un jour de 25 h', () => {
  const j = '2026-10-25';
  const t0 = ts(j, 0);
  const hs = Array.from({ length: 25 }, (_, i) => ({ ...heure(L, j, 12), t: t0 + i * H }));
  const a = analyserJour(serie(L, 'arome_hd', hs), j, ctx(L, [j]));
  assert.equal(a.evaluations.length, 25);
  assert.equal(a.couvert, true);
  assert.equal(a.creneau.duree, a.heuresRestantes);
});

// ------------------------------------------------------------ marges et tendance
const J = '2026-06-17';
const J1 = '2026-06-18';
const jourPlus = (n) => ajouterJours(J, n);
const joursLongs = Array.from({ length: profil.previsions.portee_jours }, (_, i) => jourPlus(i));
const plafond = profil.tendance.plafond_marge_nd;
const cl = (extra = {}) => ctx(L, joursLongs, { maintenant: ts(J, 7), ...extra });
const cs = cl;
// Série dont les heures `bonnes` ont ce vent moyen, les autres un vent nul (toutes en secteur favorable).
const sv = (jour, modele, vent, decalage = 0, bonnes = plage(12, 15), id = L) =>
  serie(id, modele, jourComplet(id, jour, bonnes, {}, { vent, rafales: vent + 2 }), decalage);
const arome = (jour, bonnes, id = L) => serie(id, 'arome_hd', jourComplet(id, jour, bonnes));
const arpege = (jour, bonnes, id = L) => serie(id, 'arpege', jourComplet(id, jour, bonnes));

test('distanceSignee : dans la plage positive, dehors négative, plages d\'ailes réunies', () => {
  assert.equal(distanceSignee(vmin - 2, profil.ailes), -2);
  assert.equal(distanceSignee(vmin, profil.ailes), 0);
  assert.equal(distanceSignee(14, profil.ailes), 2);
  assert.equal(distanceSignee(16, profil.ailes), 4);
  assert.equal(distanceSignee(18.5, profil.ailes), 6.5); // non borné ici : le plafond est dans margeJour
  assert.equal(distanceSignee(vmax + 3, profil.ailes), -3);
  assert.equal(distanceSignee(null, profil.ailes), null);
  const inverse = [...profil.ailes].reverse();
  assert.equal(distanceSignee(16, inverse), 4);
});

test('distanceSignee : un trou entre deux ailes compte comme dehors', () => {
  const trou = [
    { id: 'a', taille_m2: 7, vent_min_nd: 10, vent_max_nd: 14 },
    { id: 'b', taille_m2: 5, vent_min_nd: 20, vent_max_nd: 26 },
  ];
  assert.equal(distanceSignee(16, trou), -2);
  assert.equal(distanceSignee(18, trou), -2);
  assert.equal(distanceSignee(12, trou), 2);
  assert.equal(distanceSignee(23, trou), 3);
});

test('margeJour : vent dans la plage, borné au plafond', () => {
  const m = margeJour(sv(J1, 'arome_hd', 15), J1, cl());
  assert.equal(m.marge, 3);
  assert.equal(m.debut, ts(J1, 12));
  assert.equal(m.vent, 15);
  assert.equal(margeJour(sv(J1, 'arome_hd', 18.5), J1, cl()).marge, plafond);
  assert.equal(margeJour(sv(J1, 'arome_hd', 10), J1, cl()).marge, -2);
});

test('margeJour : aucune fenêtre en secteur favorable -> -plafond', () => {
  const s = serie(L, 'arome_hd', jourComplet(L, J1, plage(12, 15), { dir: 100 }));
  const m = margeJour(s, J1, cl());
  assert.equal(m.marge, -plafond);
  assert.equal(m.debut, null);
});

test('margeJour : jour non couvert ou valeur null -> null', () => {
  assert.equal(margeJour(serie(L, 'arome_hd', []), J1, cl()), null);
  const hs = jourComplet(L, J1, plage(12, 15), {}, { vent: 15 });
  hs[9] = { ...hs[9], vent: null };
  assert.equal(margeJour(serie(L, 'arome_hd', hs), J1, cl()), null);
  const hd = jourComplet(L, J1, plage(12, 15), {}, { vent: 15 });
  hd[20] = { ...hd[20], dir: null };
  assert.equal(margeJour(serie(L, 'arome_hd', hd), J1, cl()), null);
  assert.equal(margeJour(sv(J1, 'arome_hd', 15), J1, cl({ soleil: null })), null);
});

test('margeJour : l\'orage est ignoré', () => {
  const s = serie(L, 'arome_hd', jourComplet(L, J1, plage(12, 15), { cape: CAPE }, { vent: 15 }));
  assert.equal(margeJour(s, J1, cl()).marge, 3);
});

test('margeJour : jour de 25 h (25-10-2026)', () => {
  const j = '2026-10-25';
  const t0 = ts(j, 0);
  const hs = Array.from({ length: 25 }, (_, i) => ({ ...heure(L, j, 12), t: t0 + i * H }));
  const m = margeJour(serie(L, 'arome_hd', hs), j, ctx(L, [j], { maintenant: ts('2026-10-20', 7) }));
  assert.equal(m.marge, 3);
  assert.equal(m.debut, ts(j, 6));
});

test('margeJour : jour J à 15 h, seules les heures restantes comptent ; fenêtre imposée aux autres runs', () => {
  const maintenant = ts(J, 15);
  const c = cl({ maintenant });
  const courant = sv(J, 'arome_hd', 15, 0, plage(10, 17));
  const m = margeJour(courant, J, c);
  assert.equal(m.debut, ts(J, 15));
  assert.equal(m.marge, 3);
  // les heures de 10 h à 14 h (passées) ne comptent pas : bon vent seulement avant 15 h -> -plafond ou faible
  const avant = margeJour(sv(J, 'arome_hd', 15, 0, plage(10, 13)), J, c);
  assert.equal(avant.marge, -plafond);
  // fenêtre imposée : le run d'hier est lu sur les mêmes heures, même s'il était meilleur ailleurs
  const hier = sv(J, 'arome_hd', 18.5, 1, plage(10, 14));
  assert.equal(margeJour(hier, J, c, m.debut).marge, -plafond);
  assert.equal(margeJour(sv(J, 'arome_hd', 12, 1, plage(15, 17)), J, c, m.debut).marge, 0);
  const horsSecteur = serie(L, 'arome_hd', jourComplet(L, J, plage(15, 17), { dir: 100 }, { vent: 15 }), 1);
  assert.equal(margeJour(horsSecteur, J, c, m.debut).marge, -plafond);
  assert.equal(margeJour(serie(L, 'arome_hd', [], 1), J, c, m.debut), null);
});

test('penteModele : plus ancien run disponible dans les jours comparés', () => {
  assert.equal(penteModele([0, -2, null, null], 2), 2);
  assert.equal(penteModele([0, null, -2, null], 2), 1);
  assert.equal(penteModele([0, -2, -4, null], 2), 2); // le plus ancien : -4 sur 2 jours
  assert.equal(penteModele([0, -2, -4, -4], 1), 2);
  assert.equal(penteModele([0, null, null, -3], 2), null); // 3 jours > jours comparés
  assert.equal(penteModele([null, 1, 1, 1], 2), null);
  assert.equal(penteModele({ 0: 4, 1: 2 }, 2), 2);
});

test('tendance : moyenne des pentes, seuils inclus, null si rien', () => {
  const seuil = profil.tendance.seuil_nd_par_jour;
  assert.equal(tendance([seuil, seuil], seuil).sens, 'hausse');
  assert.equal(tendance([-seuil], seuil).sens, 'baisse');
  // Pente flottante à 1e-10 du seuil : bornes toujours incluses.
  assert.equal(tendance([seuil - 1e-10], seuil).sens, 'hausse');
  assert.equal(tendance([-seuil + 1e-10], seuil).sens, 'baisse');
  assert.equal(tendance([seuil - 1e-6], seuil).sens, 'stable');
  assert.equal(tendance([seuil - 0.1, null, -0.5], seuil).sens, 'stable');
  assert.deepEqual(tendance([null, null], seuil), { pente: null, sens: null });
  assert.deepEqual(tendance([], seuil), { pente: null, sens: null });
  assert.equal(tendance([2, null, 0], seuil).pente, 1);
});

// Exemples de Mathieu : deux modèles, marges d'il y a un ou deux jours -> aujourd'hui.
// Jour J+1 (k = 1) : « hier » = décalage 2, « il y a 2 jours » = décalage 3.
function exemple(avant1, apres1, avant2, apres2, joursEcart) {
  const decalage = joursEcart + 1;
  return [
    sv(J1, 'arome_hd', apres1), sv(J1, 'arome_hd', avant1, decalage),
    sv(J1, 'arpege', apres2), sv(J1, 'arpege', avant2, decalage),
  ];
}
const exProfil = (jours) => appliquerReglages(profil, { tendance: { jours_compares: jours } });
const tendanceDe = (series, jours) => {
  const c = cl({ profil: exProfil(jours) });
  return statutJour(series, J1, c).tendance;
};

test('exemple 1 de Mathieu : 10 -> 12 nd et 14 -> 16 nd (marges -2 -> 0, +2 -> +4) : hausse', () => {
  // écart sur 1 jour : pentes +2 et +2
  const un = tendanceDe(exemple(10, 12, 14, 16, 1), 1);
  assert.equal(un.pente, 2);
  assert.equal(un.sens, 'hausse');
  // écart sur 2 jours : pentes +1 et +1, au seuil (inclus)
  const deux = tendanceDe(exemple(10, 12, 14, 16, 2), 2);
  assert.equal(deux.pente, 1);
  assert.equal(deux.sens, 'hausse');
  const m = analyserModeles(exemple(10, 12, 14, 16, 1), J1, cl());
  assert.deepEqual(m.find((x) => x.modele === 'arome_hd').marges, [0, -2, null, null]);
  assert.deepEqual(m.find((x) => x.modele === 'arpege').marges, [4, 2, null, null]);
});

test('exemple 2 de Mathieu : 10 -> 8 nd et 14 -> 11 nd (marges -2 -> -4, +2 -> -1) : baisse', () => {
  const un = tendanceDe(exemple(10, 8, 14, 11, 1), 1); // pentes -2 et -3
  assert.equal(un.pente, -2.5);
  assert.equal(un.sens, 'baisse');
  const deux = tendanceDe(exemple(10, 8, 14, 11, 2), 2); // pentes -1 et -1,5
  assert.equal(deux.pente, -1.25);
  assert.equal(deux.sens, 'baisse');
});

test('décalage N <= k ignoré (série recopiée par l\'API)', () => {
  // J+1 : le décalage 1 est une recopie du run courant, jamais lu ; le décalage 0 est le run courant
  const series = [sv(J1, 'arome_hd', 12), sv(J1, 'arome_hd', 10, 1), sv(J1, 'arome_hd', 10, 0 + 1)];
  const m = analyserModeles(series, J1, cl()).find((x) => x.modele === 'arome_hd');
  assert.deepEqual(m.marges, [0, null, null, null]);
  assert.equal(m.pente, null);
  // le jour J, le décalage 1 est bien « hier »
  const mJ = analyserModeles([sv(J, 'arome_hd', 12), sv(J, 'arome_hd', 10, 1)], J, cl()).find((x) => x.modele === 'arome_hd');
  assert.deepEqual(mJ.marges, [0, -2, null, null]);
  assert.equal(mJ.pente, 2);
});

// ------------------------------------------------------------ convergence des modèles

const J3 = '2026-06-20'; // k = 3
const vp = (jour, modele, vent, decalage = 0, h0 = 10, h1 = 14) => sv(jour, modele, vent, decalage, plage(h0, h1));
const ecartSeuil = profil.affichage.convergence_ecart_nd;

test('ventSurPlage : moyenne des heures [début, fin[, null si une heure manque ou est nulle', () => {
  const hs = jourComplet(L, J1, plage(10, 13), {}, { vent: 14 });
  hs[11] = { ...hs[11], vent: 16 }; // 11 h
  const s = serie(L, 'arpege', hs);
  assert.equal(ventSurPlage(s, J1, 10, 14, cl()), (14 + 16 + 14 + 14) / 4);
  assert.equal(ventSurPlage(s, J1, 10, 11, cl()), 14); // fin exclue : une seule heure
  assert.equal(ventSurPlage(s, J1, 9, 11, cl()), (0 + 14) / 2); // le calme à 0 nd est une valeur valide
  const trou = serie(L, 'arpege', hs.filter((x, i) => i !== 12));
  assert.equal(ventSurPlage(trou, J1, 10, 14, cl()), null);
  const nul = serie(L, 'arpege', hs.map((x, i) => (i === 12 ? { ...x, vent: null } : x)));
  assert.equal(ventSurPlage(nul, J1, 10, 14, cl()), null);
  assert.equal(ventSurPlage(s, J1, 14, 10, cl()), null);
  assert.equal(ventSurPlage(s, J1, 10, 25, cl()), null);
  assert.equal(ventSurPlage(null, J1, 10, 14, cl()), null);
  assert.equal(ventSurPlage(s, J, 10, 14, cl()), null); // autre jour : rien
});

test('ventSurPlage : jour de 25 h, les heures sont les heures locales', () => {
  const jour = '2026-10-25';
  const hs = [];
  for (let t = ts('2026-10-24', 23); t < ts('2026-10-25', 23) + 2 * H; t += H) hs.push({ t, vent: 10, dir: 0 });
  const cx = ctx(L, [jour], { maintenant: ts('2026-10-20', 7) });
  assert.equal(ventSurPlage(serie(L, 'arpege', hs), jour, 10, 14, cx), 10);
});

test('convergence : j = jours depuis la prévision, décalage N <= k ignoré (recopie du run courant)', () => {
  // J+3 : décalages 1 à 3 recopient le run courant (jamais lus) ; 4 = faite hier (j = 1), 5 = j = 2.
  const series = [
    vp(J3, 'ecmwf_ifs', 14), vp(J3, 'ecmwf_ifs', 99, 1), vp(J3, 'ecmwf_ifs', 99, 3),
    vp(J3, 'ecmwf_ifs', 13, 4), vp(J3, 'ecmwf_ifs', 11, 5),
  ];
  const r = convergence(series, J3, 10, 14, cl());
  assert.equal(r.k, 3);
  const e = r.modeles.find((m) => m.modele === 'ecmwf_ifs');
  assert.deepEqual(e.points, [{ j: 0, decalage: 0, vent: 14 }, { j: 1, decalage: 4, vent: 13 }, { j: 2, decalage: 5, vent: 11 }]);
  assert.equal(r.joursMax, 2);
  assert.equal(r.modeles.length, profil.previsions.modeles.length);
  assert.deepEqual(r.modeles.find((m) => m.modele === 'gfs').points, []); // modèle sans série : rien
});

test('convergence : jour J, le décalage 1 est bien « hier » ; un point manquant est absent, jamais interpolé', () => {
  const series = [vp(J, 'arpege', 15), vp(J, 'arpege', 13, 1), vp(J, 'arpege', 11, 3)];
  const r = convergence(series, J, 10, 14, cl());
  const a = r.modeles.find((m) => m.modele === 'arpege');
  assert.deepEqual(a.points.map((p) => [p.j, p.vent]), [[0, 15], [1, 13], [3, 11]]);
  // une série d'historique à trou sur la plage : le point disparaît
  const trou = serie(L, 'arpege', jourComplet(L, J, plage(10, 12), {}, { vent: 12 }).filter((x) => x.t !== ts(J, 13)), 2);
  const r2 = convergence([...series, trou], J, 10, 14, cl());
  assert.deepEqual(r2.modeles.find((m) => m.modele === 'arpege').points.map((p) => p.j), [0, 1, 3]);
});

test('convergence : jour passé ou modèle sans prévision actuelle', () => {
  const r = convergence([vp(J, 'arpege', 15)], '2026-06-16', 10, 14, cl());
  assert.ok(r.modeles.every((m) => m.points.length === 0));
  assert.equal(r.lecture, null);
  const sans = convergence([vp(J, 'arpege', 13, 1)], J, 10, 14, cl());
  assert.equal(sans.lecture, null); // pas de prévision d'aujourd'hui : pas de lecture
});

test('convergence : lecture resserre / écarte / stable, au seuil inclus', () => {
  const faire = (ecartAvant, ecartApres) => convergence([
    vp(J, 'arpege', 12), vp(J, 'gfs', 12 + ecartApres), vp(J, 'arpege', 12, 2), vp(J, 'gfs', 12 + ecartAvant, 2),
  ], J, 10, 14, cl()).lecture;
  const resserre = faire(6, 2);
  assert.deepEqual(resserre, { sens: 'resserre', de: 2, ecartDe: 6, ecartVers: 2, nb: 2 });
  assert.equal(faire(2, 6).sens, 'ecarte');
  assert.equal(faire(3, 3).sens, 'stable');
  assert.equal(faire(3 + ecartSeuil, 3).sens, 'resserre'); // seuil inclus
  assert.equal(faire(3 + ecartSeuil - 0.1, 3).sens, 'stable');
  assert.equal(faire(3, 3 + ecartSeuil).sens, 'ecarte');
});

test('convergence : la lecture compare les mêmes modèles, au plus ancien jour où deux en ont une', () => {
  const series = [
    vp(J, 'arpege', 12), vp(J, 'gfs', 14), vp(J, 'ecmwf_ifs', 20), // aujourd'hui : trois modèles
    vp(J, 'arpege', 10, 1), vp(J, 'gfs', 16, 1), // hier : deux
    vp(J, 'arpege', 11, 3), // il y a 3 jours : un seul, pas de lecture à ce j
  ];
  const l = convergence(series, J, 10, 14, cl()).lecture;
  assert.deepEqual(l, { sens: 'resserre', de: 1, ecartDe: 6, ecartVers: 2, nb: 2 }); // ECMWF (20) exclu : absent hier
});

test('convergence : évolution du vent des modèles présents aux deux dates', () => {
  const series = [
    vp(J, 'arpege', 13), vp(J, 'gfs', 13), vp(J, 'ecmwf_ifs', 20),
    vp(J, 'arpege', 17, 3), vp(J, 'gfs', 17, 3), // ECMWF absent il y a 3 jours : exclu
    vp(J, 'arpege', 15, 1),
  ];
  const ev = convergence(series, J, 10, 14, cl()).evolution;
  assert.deepEqual(ev, { sens: 'baisse', de: 3, ventDe: 17, ventVers: 13, nb: 2 });
  const monte = convergence([vp(J, 'arpege', 15), vp(J, 'arpege', 12, 2)], J, 10, 14, cl()).evolution;
  assert.equal(monte.sens, 'monte');
  const stable = convergence([vp(J, 'arpege', 13.5), vp(J, 'arpege', 13, 1)], J, 10, 14, cl()).evolution;
  assert.equal(stable.sens, 'stable');
  assert.equal(convergence([vp(J, 'arpege', 13)], J, 10, 14, cl()).evolution, null);
});

test('convergence : accord du jour, modèle isolé au-delà du seuil de la médiane des autres', () => {
  const iso = profil.affichage.ecart_isole_nd;
  const series = [vp(J, 'arpege', 15), vp(J, 'icon_eu', 16), vp(J, 'ecmwf_ifs', 15), vp(J, 'gfs', 15 - iso - 0.5)];
  const a = convergence(series, J, 10, 14, cl()).accord;
  assert.deepEqual(a.groupe, { nb: 3, min: 15, max: 16 });
  assert.deepEqual(a.isoles, [{ modele: 'gfs', vent: 15 - iso - 0.5 }]);
  // juste au seuil : pas isolé
  const pile = convergence([...series.slice(0, 3), vp(J, 'gfs', 15 - iso)], J, 10, 14, cl()).accord;
  assert.equal(pile.isoles.length, 0);
  // deux modèles seulement : jamais d'isolé
  const deux = convergence([vp(J, 'arpege', 10), vp(J, 'gfs', 20)], J, 10, 14, cl()).accord;
  assert.deepEqual(deux.isoles, []);
  assert.equal(convergence([], J, 10, 14, cl()).accord, null);
  // deux camps égaux (0, 0, 10, 10) : personne n'est isolé, le groupe contient les quatre modèles
  const camps = convergence([vp(J, 'arpege', 0), vp(J, 'gfs', 0), vp(J, 'icon_eu', 10), vp(J, 'ecmwf_ifs', 10)], J, 10, 14, cl()).accord;
  assert.deepEqual(camps.isoles, []);
  assert.deepEqual(camps.groupe, { nb: 4, min: 0, max: 10 });
});

test('convergence : disponibleLe = premier jour où ce jour a une prévision passée archivée', () => {
  const dmax = 7;
  const series = [vp(J, 'arpege', 13), vp(J, 'arpege', 12, dmax)];
  assert.equal(convergence(series, '2026-06-25', 10, 14, cl()).disponibleLe, ajouterJours('2026-06-25', -(dmax - 1)));
  assert.equal(convergence([vp(J, 'arpege', 13)], J, 10, 14, cl()).disponibleLe, null);
});

test('convergence : un seul modèle ou aucun historique : pas de lecture', () => {
  assert.equal(convergence([vp(J, 'arpege', 12), vp(J, 'arpege', 10, 1)], J, 10, 14, cl()).lecture, null);
  assert.equal(convergence([vp(J, 'arpege', 12), vp(J, 'gfs', 13)], J, 10, 14, cl()).lecture, null);
});

test('analyserModeles : un élément par modèle du profil, dans l\'ordre ; modèle perdu', () => {
  const m = analyserModeles([sv(J1, 'gem', 10), sv(J1, 'gem', 14, 2)], J1, cl());
  assert.deepEqual(m.map((x) => x.modele), profil.previsions.modeles);
  const gem = m.find((x) => x.modele === 'gem');
  assert.equal(gem.couvert, true);
  assert.equal(gem.perdu, true);
  const arome = m.find((x) => x.modele === 'arome_hd');
  assert.equal(arome.couvert, false);
  assert.deepEqual(arome.marges, [null, null, null, null]);
  assert.equal(arome.perdu, false);
});

// ------------------------------------------------------------ statuts
const J4 = jourPlus(4);

test('statut Go : AROME confirme, sans balise', () => {
  const s = statutJour([arome(J, plage(13, 16))], J, cs());
  assert.equal(s.statut, 'go');
  assert.equal(s.modele, 'arome_hd');
  assert.equal(s.creneau.debut, ts(J, 13));
});

test('statut Go : balise hors du créneau ignorée', () => {
  const balise = { lac: L, t: ts(J, 7), vent: 0, dir: 0 };
  assert.equal(statutJour([arome(J, plage(13, 16))], J, cs({ balise })).statut, 'go');
});

test('statut Go : balise dans le créneau et cohérente', () => {
  const balise = { lac: L, t: ts(J, 14) + 600000, vent: ventCentre('7m') + 1, dir: dirFavorable(L) };
  const s = statutJour([arome(J, plage(13, 16))], J, cs({ balise, maintenant: ts(J, 13) }));
  assert.equal(s.statut, 'go');
  assert.match(s.raisons[0], /balise/);
});

test('statut Go : mesure de balise récente (passée) dans l\'heure en cours du créneau', () => {
  const maintenant = ts(J, 14) + 30 * 60000;
  const balise = { lac: L, t: ts(J, 14) + 25 * 60000, vent: ventCentre('7m') + 1, dir: dirFavorable(L) };
  const s = statutJour([arome(J, plage(13, 16))], J, cs({ balise, maintenant }));
  assert.equal(s.statut, 'go');
  assert.match(s.raisons[0], /balise/);
});

test('balise dans le créneau mais discordante : pas de Go, raison indiquée', () => {
  const t = ts(J, 14) + 600000;
  const ecart = profil.statuts.balise_tolerance_go_nd + 1;
  const base = { maintenant: ts(J, 13) };
  const a = statutJour([arome(J, plage(13, 16))], J, cs({ ...base, balise: { lac: L, t, vent: ventCentre('7m') + ecart, dir: 0 } }));
  assert.notEqual(a.statut, 'go');
  assert.equal(a.statut, 'possible'); // un seul modèle : Possible au plus
  assert.match(a.raisons.join(' '), /Go non confirmé/);
  const b = statutJour([arome(J, plage(13, 16))], J, cs({ ...base, balise: { lac: L, t, vent: vmin - 3, dir: 0 } }));
  assert.notEqual(b.statut, 'go');
  // deux modèles d'accord avec tendance stable : Probable
  const deux = [
    sv(J, 'arome_hd', 15, 0, plage(13, 16)), sv(J, 'arome_hd', 15, 1, plage(13, 16)),
    sv(J, 'arpege', 15, 0, plage(13, 16)), sv(J, 'arpege', 15, 1, plage(13, 16)),
  ];
  const c = statutJour(deux, J, cs({ ...base, balise: { lac: L, t, vent: vmin - 3, dir: 0 } }));
  assert.equal(c.statut, 'probable');
});

test('Go : indépendant de l\'ordre des séries', () => {
  assert.equal(statutJour([arpege(J, plage(13, 16)), arome(J, plage(13, 16))], J, cs()).statut, 'go');
});

// ------------------------------------------------------------ conditions extrêmes : le statut baisse d'un cran
const SEUIL_RAFALES = vmax + profil.statuts.rafales_au_dessus_plage_nd;
const SEUIL_RESSENTI = profil.statuts.ressenti_min_c;
// Série avec vent moyen central, `temp` partout (air doux par défaut : ressenti = air) ; `surBonnes` : champs des heures navigables.
const sx = (jour, modele, bonnes, surBonnes = {}, temp = 20, decalage = 0) =>
  serie(L, modele, jourComplet(L, jour, bonnes, { temp }, { vent: 15, rafales: 17, ...surBonnes }), decalage);
const goX = (surBonnes, temp) => statutJour([sx(J, 'arome_hd', plage(13, 16), surBonnes, temp)], J, cs());
const probableX = (surBonnes, temp) => statutJour([
  sx(J1, 'arome_hd', plage(12, 15), surBonnes, temp), sx(J1, 'arpege', plage(13, 16), surBonnes, temp),
  sx(J1, 'arome_hd', plage(12, 15), surBonnes, temp, 2), sx(J1, 'arpege', plage(13, 16), surBonnes, temp, 2),
], J1, cl());

test('conditions extrêmes : sans cause, rien ne baisse', () => {
  const s = goX({});
  assert.equal(s.statut, 'go');
  assert.equal(s.baisse, null);
});

test('conditions extrêmes : Go -> Probable par les rafales, avec la raison', () => {
  const s = goX({ rafales: SEUIL_RAFALES + 1 });
  assert.equal(s.statut, 'probable');
  assert.deepEqual(s.baisse, { de: 'go', causes: [{ type: 'rafales', valeur: SEUIL_RAFALES + 1, seuil: SEUIL_RAFALES }] });
  assert.ok(s.raisons.includes(`rafales jusqu'à ${SEUIL_RAFALES + 1} nd`));
  assert.equal(s.creneau.debut, ts(J, 13)); // les heures restent navigables : seul le statut baisse
  assert.equal(s.creneau.duree, 4);
});

test('conditions extrêmes : Probable -> Possible par le froid', () => {
  assert.equal(probableX({}).statut, 'probable');
  const s = probableX({}, 5); // 5 °C et 15 nd : ressenti bien sous le seuil
  assert.equal(s.statut, 'possible');
  assert.equal(s.baisse.de, 'probable');
  assert.deepEqual(s.baisse.causes.map((c) => c.type), ['froid']);
  assert.ok(s.baisse.causes[0].valeur < SEUIL_RESSENTI);
  assert.ok(s.raisons.some((r) => /^ressenti (−)?\d+ °C$/.test(r)));
});

test('conditions extrêmes : les deux causes à la fois, un seul cran', () => {
  const s = goX({ rafales: SEUIL_RAFALES + 6 }, 5);
  assert.equal(s.statut, 'probable'); // Go -> Probable, pas Possible
  assert.deepEqual(s.baisse.causes.map((c) => c.type), ['rafales', 'froid']);
  assert.equal(s.raisons.filter((r) => r.startsWith('rafales') || r.startsWith('ressenti')).length, 2);
});

test('conditions extrêmes : Possible reste Possible', () => {
  const j = jourPlus(10);
  const s = statutJour([sx(j, 'gem', plage(12, 15), { rafales: SEUIL_RAFALES + 6 }, 5)], j, cl());
  assert.equal(s.statut, 'possible');
  assert.equal(s.baisse, null);
});

test('conditions extrêmes : rafales ou ressenti inconnus ne baissent rien', () => {
  const s = goX({ rafales: null }, null);
  assert.equal(s.statut, 'go');
  assert.equal(s.baisse, null);
  assert.equal(goX({ rafales: null }).statut, 'go');
});

test('conditions extrêmes : rafale pile au seuil ne baisse rien, juste au-dessus oui', () => {
  assert.equal(goX({ rafales: SEUIL_RAFALES }).statut, 'go');
  assert.equal(goX({ rafales: SEUIL_RAFALES + 0.1 }).statut, 'probable');
});

test('conditions extrêmes : seuils réglables', () => {
  const lache = { ...cs(), profil: appliquerReglages(profil, { statuts: { rafales_au_dessus_plage_nd: 20, ressenti_min_c: -50 } }) };
  const s = statutJour([sx(J, 'arome_hd', plage(13, 16), { rafales: SEUIL_RAFALES + 6 }, 5)], J, lache);
  assert.equal(s.statut, 'go');
});

test('conditions extrêmes : recommander et changements utilisent le statut baissé', () => {
  const lacsB = [lac(L)];
  const etat = (extra) => bilan({
    lacs: lacsB, profil, series: [sx(J, 'arome_hd', plage(13, 16), extra)], soleil: [soleil(L, joursLongs)], balises: [], maintenant: ts(J, 7),
  });
  const calme = etat({});
  const rude = etat({ rafales: SEUIL_RAFALES + 5 });
  assert.equal(recommander(calme, profil).principal.statut, 'go');
  assert.equal(recommander(rude, profil).principal.statut, 'probable');
  const ch = changements({}, rude);
  assert.equal(ch.aNotifier.find((x) => x.jour === J).statut, 'probable');
  assert.equal(ch.etat.cases[`${L}|${J}`].s, 'probable');
});

// Deux modèles (AROME, ARPEGE) sur J+1 : créneaux `a` et `b`, vent `v` maintenant, `vh` au run d'hier (décalage 2).
const paire = (a, b, v = 15, vh = 15, hist = true) => [
  sv(J1, 'arome_hd', v, 0, a), sv(J1, 'arpege', v, 0, b),
  ...(hist ? [sv(J1, 'arome_hd', vh, 2, a), sv(J1, 'arpege', vh, 2, b)] : []),
];

test('Probable : deux modèles d\'accord sur au moins 2 h, tendance stable ; créneau réduit à l\'accord', () => {
  const s = statutJour(paire(plage(12, 15), plage(13, 16)), J1, cl());
  assert.equal(s.statut, 'probable');
  assert.equal(s.accord.duree, 3);
  assert.equal(s.accord.debut, ts(J1, 13));
  assert.equal(s.accord.fin, ts(J1, 16));
  assert.deepEqual(s.accord.modeles, ['arome_hd', 'arpege']);
  assert.equal(s.modele, 'arome_hd');
  assert.equal(s.creneau.debut, ts(J1, 13));
  assert.equal(s.creneau.fin, ts(J1, 16));
  assert.equal(s.creneau.duree, 3);
  assert.equal(typeof s.creneau.note, 'number');
  assert.equal(s.tendance.sens, 'stable');
});

test('accord de 2 h -> Probable, de 1 h -> Possible', () => {
  assert.equal(statutJour(paire(plage(12, 14), plage(13, 15)), J1, cl()).statut, 'probable'); // 13 h et 14 h
  const un = statutJour(paire(plage(12, 13), plage(13, 14)), J1, cl()); // 13 h seulement
  assert.equal(un.statut, 'possible');
  assert.equal(un.accord.duree, 1);
  assert.equal(statutJour(paire(plage(12, 13), plage(15, 16)), J1, cl()).accord, null);
});

test('un seul modèle : Possible au plus', () => {
  const s = statutJour([sv(J1, 'arome_hd', 15), sv(J1, 'arome_hd', 15, 2)], J1, cl());
  assert.equal(s.statut, 'possible');
  assert.equal(s.modele, 'arome_hd');
  assert.equal(s.accord, null);
});

test('J+7 sans historique : flèche null, Possible au plus, même avec deux modèles d\'accord', () => {
  const j = jourPlus(7);
  const s = statutJour([sv(j, 'gem', 15), sv(j, 'ecmwf_ifs', 15)], j, cl());
  assert.equal(s.tendance.sens, null);
  assert.equal(s.tendance.pente, null);
  assert.equal(s.accord.duree, 4);
  assert.equal(s.statut, 'possible');
});

test('jusqu\'à J+10 : la dernière colonne est évaluée', () => {
  const j = jourPlus(10);
  assert.equal(joursLongs.at(-1), j);
  const s = statutJour([sv(j, 'gem', 15)], j, cl());
  assert.equal(s.statut, 'possible');
});

test('Doute par la flèche en baisse', () => {
  const s = statutJour(paire(plage(12, 15), plage(12, 15), 15, 20), J1, cl());
  assert.equal(s.tendance.sens, 'baisse');
  assert.equal(s.statut, 'doute');
  assert.ok(s.creneau);
});

test('Doute par modèle perdu (flèche stable, pas d\'accord)', () => {
  // ARPEGE navigable maintenant (+3, hier -1) ; AROME n'a plus de créneau (-2, hier +2) -> perdu
  const series = [
    sv(J1, 'arpege', 15), sv(J1, 'arpege', 11, 2),
    sv(J1, 'arome_hd', 10), sv(J1, 'arome_hd', 14, 2),
  ];
  const s = statutJour(series, J1, cl());
  assert.equal(s.tendance.sens, 'stable');
  assert.equal(s.parModele.find((m) => m.modele === 'arome_hd').perdu, true);
  assert.equal(s.statut, 'doute');
});

test('Probable l\'emporte sur un modèle perdu', () => {
  const series = [
    sv(J1, 'arome_hd', 15), sv(J1, 'arome_hd', 12, 2),
    sv(J1, 'arpege', 15), sv(J1, 'arpege', 12, 2),
    sv(J1, 'icon_eu', 10), sv(J1, 'icon_eu', 14, 2),
  ];
  const s = statutJour(series, J1, cl());
  assert.equal(s.parModele.find((m) => m.modele === 'icon_eu').perdu, true);
  assert.equal(s.tendance.sens, 'stable');
  assert.equal(s.statut, 'probable');
});

test('Annulé : plus aucun créneau alors qu\'un modèle avait une marge >= 0 hier', () => {
  const s = statutJour([arome(J1, []), sv(J1, 'arome_hd', 15, 2)], J1, cl());
  assert.equal(s.statut, 'annule');
  assert.equal(s.creneau, null);
  assert.equal(s.modele, 'arome_hd');
  assert.deepEqual(s.anciensModeles, ['arome_hd']);
});

test('Aucun : pas de créneau et pas de marge >= 0 hier (ou pas d\'historique)', () => {
  assert.equal(statutJour([arome(J1, []), sv(J1, 'arome_hd', 10, 2)], J1, cl()).statut, 'aucun');
  assert.equal(statutJour([arome(J1, [])], J1, cl()).statut, 'aucun');
});

test('statut indisponible : aucune donnée, ou série trop courte', () => {
  assert.equal(statutJour([], J4, cs()).statut, 'indisponible');
  const court = serie(L, 'arome_hd', jourComplet(L, J1, plage(13, 16)).slice(0, 15));
  const s = statutJour([court], J1, cl());
  assert.equal(s.statut, 'indisponible');
  assert.equal(s.parModele.find((m) => m.modele === 'arome_hd').couvert, false);
});

test('champ d\'orage vide retiré de la série (GEM sans cape) : orage jugé sur le code', () => {
  const sansCape = (code) => serie(L, 'gem', jourComplet(L, J1, plage(12, 15), { cape: undefined, code }));
  assert.equal(statutJour([sansCape(0)], J1, cl()).statut, 'possible');
  assert.equal(statutJour([sansCape(CODE_ORAGE)], J1, cl()).statut, 'aucun');
});

test('statut : jour J terminé -> aucun, pas Annulé ; créneau déjà passé -> aucun', () => {
  const s = statutJour([arome(J, plage(13, 16)), sv(J, 'arome_hd', 15, 1)], J, cs({ maintenant: ts(J, 22) }));
  assert.equal(s.statut, 'aucun');
  assert.equal(statutJour([arome(J, plage(10, 12))], J, cs({ maintenant: ts(J, 15) })).statut, 'aucun');
});

test('statut : jour passé -> aucun', () => {
  assert.equal(statutJour([], '2026-06-10', cs()).statut, 'aucun');
});

// ------------------------------------------------------------ bilan, recommandation, anti-spam
function monde() {
  const series = [];
  for (const id of ['aydat', 'bort', 'pareloup']) {
    series.push(
      sv(J1, 'arome_hd', 15, 0, plage(11, 16), id), sv(J1, 'arpege', 15, 0, plage(11, 16), id),
      sv(J1, 'arome_hd', 15, 2, plage(11, 16), id), sv(J1, 'arpege', 15, 2, plage(11, 16), id),
    );
  }
  series.push(sv(jourPlus(5), 'ecmwf_ifs', 15, 0, plage(11, 14), 'naussac'));
  return {
    lacs, profil, series, balises: [], maintenant: ts(J, 18),
    soleil: lacs.map((l) => soleil(l.id, joursLongs)),
  };
}

test('bilan : une case par lac et par jour (J à J+10), forme d\'une case', () => {
  const b = bilan(monde());
  assert.equal(b.lacs.length, lacs.length);
  assert.equal(b.jours.length, profil.previsions.portee_jours);
  assert.equal(b.jours.length, 11);
  assert.ok(b.lacs.every((l) => l.cases.length === b.jours.length));
  const c = b.lacs.find((l) => l.id === 'aydat').cases.find((x) => x.jour === J1);
  assert.equal(c.statut, 'probable');
  assert.deepEqual(Object.keys(c).sort(),
    ['accord', 'baisse', 'creneau', 'jour', 'lac', 'modele', 'parModele', 'raisons', 'statut', 'tendance']);
  assert.deepEqual(Object.keys(c.tendance).sort(), ['pente', 'sens']);
  assert.equal(c.parModele.length, profil.previsions.modeles.length);
  const am = c.parModele.find((m) => m.modele === 'arome_hd');
  assert.deepEqual(Object.keys(am).sort(), ['couvert', 'creneau', 'marges', 'modele', 'pente', 'perdu']);
  assert.deepEqual(am.marges, [3, 3, null, null]);
  assert.equal(am.pente, 0);
  assert.equal(b.lacs.find((l) => l.id === 'naussac').cases.find((x) => x.jour === jourPlus(5)).statut, 'possible');
});

const cas = (lac, jour, statut, extra = {}) => ({ lac, jour, statut, ...extra });
const bilanDe = (cases) => ({ lacs: [{ id: 'x', cases }] });

test('recommandation : meilleur statut puis note ; replis distincts', () => {
  const r = recommander(bilan(monde()), profil);
  assert.equal(r.principal.lac, 'aydat'); // route courte : meilleure note à créneau égal
  assert.equal(r.principal.jour, J1);
  assert.equal(r.replis.length, 2);
  const cles = [r.principal, ...r.replis].map((c) => `${c.lac}|${c.jour}`);
  assert.equal(new Set(cles).size, 3);
  assert.ok(r.replis.every((c) => ['go', 'probable', 'possible', 'doute'].includes(c.statut)));
  assert.ok(r.principal.creneau.note >= r.replis[0].creneau.note);
});

test('recommandation : Go > Probable > Possible > Doute, Doute en dernier', () => {
  const b = bilanDe([
    cas('a', J, 'doute', { creneau: { note: 99 } }),
    cas('b', J, 'possible', { creneau: { note: 10 } }),
    cas('c', J, 'probable', { creneau: { note: 50 } }),
    cas('d', J, 'go', { creneau: { note: 1 } }),
  ]);
  const r = recommander(b, profil);
  assert.equal(r.principal.lac, 'd');
  assert.deepEqual(r.replis.map((c) => c.lac), ['c', 'b']);
  const sansGo = recommander(bilanDe(b.lacs[0].cases.slice(0, 3)), profil);
  assert.deepEqual([sansGo.principal.lac, ...sansGo.replis.map((c) => c.lac)], ['c', 'b', 'a']);
});

test('recommandation : à note égale, la pente puis le nombre de modèles d\'accord départagent', () => {
  const b = bilanDe([
    cas('aydat', J, 'probable', { creneau: { note: 50 }, tendance: { pente: 0.5, sens: 'stable' } }),
    cas('bort', J, 'probable', { creneau: { note: 50 }, tendance: { pente: 2, sens: 'hausse' } }),
    cas('vichy', J, 'probable', { creneau: { note: 50 }, tendance: { pente: 2, sens: 'hausse' }, accord: { modeles: ['a', 'b', 'c'] } }),
  ]);
  const r = recommander(b, profil);
  assert.deepEqual([r.principal.lac, ...r.replis.map((c) => c.lac)], ['vichy', 'bort', 'aydat']);
});

test('recommandation : rien de navigable -> pas de principal', () => {
  const r = recommander(bilanDe([cas('a', J, 'aucun'), cas('b', J, 'annule')]), profil);
  assert.equal(r.principal, null);
  assert.deepEqual(r.replis, []);
});

test('changements : deux passages de suite, rien la seconde fois', () => {
  const b = bilan(monde());
  const un = changements({}, b);
  assert.ok(un.aNotifier.length > 0);
  const deux = changements(un.etat, b);
  assert.deepEqual(deux.aNotifier, []);
  assert.deepEqual(deux.etat, un.etat);
});

const caseDe = (statut, lacId = 'bort', jour = J1) => ({ lacs: [{ id: lacId, cases: [{ lac: lacId, jour, statut }] }] });
const cle = `bort|${J1}`;
// `avant` : statut de l'ancienne forme d'état (migrée : plafond = rang du statut), ou null.
const notifie = (avant, statut) => changements(avant ? { [cle]: avant } : {}, caseDe(statut)).aNotifier.length === 1;
const etatDe = (s, plafond) => ({ version: 2, cases: { [cle]: { s, plafond } } });

test('changements : le rang monte -> notifié', () => {
  assert.ok(notifie(null, 'possible'));
  assert.ok(notifie('possible', 'probable'));
  assert.ok(notifie('doute', 'probable'));
  assert.ok(notifie('probable', 'go'));
  assert.ok(notifie(null, 'go'));
  assert.ok(notifie('annule', 'possible'));
});

test('changements : Possible <-> Doute silencieux, mais l\'état est mis à jour', () => {
  assert.ok(!notifie('possible', 'doute'));
  assert.ok(!notifie('doute', 'possible'));
  assert.deepEqual(changements({ [cle]: 'possible' }, caseDe('doute')).etat, etatDe('doute', 1));
});

test('changements : Doute notifié seulement après Probable ou Go', () => {
  assert.ok(notifie('probable', 'doute'));
  assert.ok(notifie('go', 'doute'));
  assert.ok(!notifie(null, 'doute'));
  assert.ok(!notifie('annule', 'doute'));
});

test('changements : Annulé seulement après un rang >= 1', () => {
  for (const avant of ['possible', 'doute', 'probable', 'go']) assert.ok(notifie(avant, 'annule'), avant);
  assert.ok(!notifie(null, 'annule'));
});

test('changements : baisse de rang silencieuse', () => {
  assert.ok(!notifie('go', 'probable'));
  assert.ok(!notifie('probable', 'possible'));
  assert.ok(!notifie('possible', 'aucun'));
});

test('changements : indisponible ne change rien ; les jours passés quittent l\'état', () => {
  const r = changements({ [cle]: 'probable', 'bort|2020-01-01': 'go' }, caseDe('indisponible'));
  assert.equal(r.aNotifier.length, 0);
  assert.deepEqual(r.etat, etatDe('probable', 2));
});

test('changements : relancé avec le nouvel état, rien ne revient', () => {
  for (const s of ['go', 'probable', 'possible', 'doute', 'annule']) {
    const un = changements({ [cle]: 'probable' }, caseDe(s));
    assert.equal(changements(un.etat, caseDe(s)).aNotifier.length, 0, s);
  }
});

// Un passage à la suite : retourne les statuts notifiés et l'état final.
function passages(suite, depart = { version: 2, cases: {} }) {
  let etat = depart;
  return suite.map((statut) => {
    const r = changements(etat, caseDe(statut));
    etat = r.etat;
    return r.aNotifier.map((x) => x.statut);
  });
}

test('changements (plafond) : Go -> Probable -> Go, le second Go est silencieux', () => {
  assert.deepEqual(passages(['go', 'probable', 'go']), [['go'], [], []]);
});

test('changements (plafond) : Probable -> Doute -> Probable, notifié deux fois', () => {
  assert.deepEqual(passages(['probable', 'doute', 'probable']), [['probable'], ['doute'], ['probable']]);
});

test('changements (plafond) : Probable -> Possible -> Probable reste silencieux ; Possible -> Probable monte', () => {
  assert.deepEqual(passages(['probable', 'possible', 'probable']), [['probable'], [], []]);
  assert.deepEqual(passages(['possible', 'probable', 'go']), [['possible'], ['probable'], ['go']]);
});

test('changements (plafond) : Annulé remet le plafond à 0, Possible suivant est notifié', () => {
  assert.deepEqual(passages(['go', 'annule', 'possible']), [['go'], ['annule'], ['possible']]);
  assert.deepEqual(changements(etatDe('go', 3), caseDe('annule')).etat, etatDe('annule', 0));
});

test('changements (plafond) : Possible <-> Doute garde le plafond ; Doute après Possible est silencieux', () => {
  assert.deepEqual(changements(etatDe('possible', 1), caseDe('doute')).etat, etatDe('doute', 1));
  assert.deepEqual(passages(['possible', 'doute', 'possible']), [['possible'], [], []]);
});

test('changements : deux passages identiques : rien la seconde fois', () => {
  const un = changements(etatDe('possible', 1), caseDe('go'));
  assert.equal(un.aNotifier.length, 1);
  assert.equal(un.aNotifier[0].avant, 'possible');
  assert.equal(un.aNotifier[0].case.statut, 'go');
  assert.deepEqual(changements(un.etat, caseDe('go')).aNotifier, []);
});

test('changements : les clés hors du passage restent inchangées, celles du passage sont traitées', () => {
  const J2 = '2099-01-03';
  const b = { jours: [J1, J2], lacs: [{ id: 'bort', cases: [
    { lac: 'bort', jour: J1, statut: 'go' }, { lac: 'bort', jour: J2, statut: 'go' }] }] };
  const avant = { version: 2, cases: { [`bort|${J1}`]: { s: 'possible', plafond: 1 }, [`bort|${J2}`]: { s: 'possible', plafond: 1 } } };
  const r = changements(avant, b, { jours: [J1] });
  assert.deepEqual(r.aNotifier.map((x) => x.jour), [J1]);
  assert.deepEqual(r.etat.cases[`bort|${J2}`], { s: 'possible', plafond: 1 });
  assert.deepEqual(r.etat.cases[`bort|${J1}`], { s: 'go', plafond: 3 });
});

test('changements : indisponible ne change rien (ni statut, ni plafond)', () => {
  const r = changements(etatDe('go', 3), caseDe('indisponible'));
  assert.deepEqual(r.aNotifier, []);
  assert.deepEqual(r.etat, etatDe('go', 3));
  assert.deepEqual(changements({}, caseDe('indisponible')).etat, { version: 2, cases: {} });
});

test('changements : Annulé seulement après un rang >= 1 (plafond 0 : rien)', () => {
  assert.deepEqual(changements(etatDe('aucun', 0), caseDe('annule')).aNotifier, []);
  assert.equal(changements(etatDe('probable', 2), caseDe('annule')).aNotifier.length, 1);
});

test('changements : les jours passés sont purgés, un état illisible repart de zéro', () => {
  const b = { jours: [J1], lacs: [{ id: 'bort', cases: [{ lac: 'bort', jour: J1, statut: 'aucun' }] }] };
  const avant = { version: 2, cases: { 'bort|2020-01-01': { s: 'go', plafond: 3 }, 'x|2020-01-02': { s: 'go', plafond: 3 } } };
  assert.deepEqual(changements(avant, b, { jours: [J1] }).etat, { version: 2, cases: {} });
  assert.deepEqual(changements('rien de valide', b).etat, { version: 2, cases: {} });
  assert.deepEqual(changements(null, caseDe('go')).aNotifier.length, 1);
});

// ------------------------------------------------------------ réglages
test('appliquerReglages : fusion profonde, tableaux remplacés, défauts intacts', () => {
  const copie = structuredClone(profil);
  const reglages = JSON.parse('{"vent":{"ecart_rafales_rafaleux_nd":7},"ailes":[{"id":"x","taille_m2":4,"vent_min_nd":20,"vent_max_nd":30}],"__proto__":{"pollue":true}}');
  const r = appliquerReglages(profil, reglages);
  assert.equal(r.vent.ecart_rafales_rafaleux_nd, 7);
  assert.equal(r.ailes.length, 1);
  assert.equal(r.direction.tolerance_deg, profil.direction.tolerance_deg);
  assert.deepEqual(profil, copie);
  assert.equal(({}).pollue, undefined);
  assert.equal(r.pollue, undefined);
  assert.deepEqual(appliquerReglages(profil, null), profil);
});

test('un seuil modifié par réglage change le résultat (rien en dur)', () => {
  const strict = appliquerReglages(profil, { orage: { cape_seuil_j_kg: 10 } });
  const h = heure(L, JOUR, 14, { cape: 50 });
  assert.equal(evaluerHeure(h, c0).etat, 'navigable');
  assert.equal(evaluerHeure(h, { ...c0, profil: strict }).etat, 'non_navigable');
  // le plafond de marge et le seuil de tendance viennent du profil
  const p = appliquerReglages(profil, { tendance: { plafond_marge_nd: 1 } });
  assert.equal(margeJour(sv(J1, 'arome_hd', 15), J1, cl({ profil: p })).marge, 1);
  const large = appliquerReglages(profil, { tendance: { seuil_nd_par_jour: 5 } });
  assert.equal(statutJour(exemple(10, 12, 14, 16, 1), J1, cl({ profil: large })).tendance.sens, 'stable');
});

// ------------------------------------------------------------ commentaire d'analyse (pression, tendance, passage perturbé)
const CM = profil.commentaire;
const CV = '2026-06-16';
const CJ = '2026-06-17';
const CL = '2026-06-18';
const MAINT = ts('2026-06-15', 8); // J+2 : tendance sur 3 h permise
const ctxA = (extra = {}) => ctx(L, [CV, CJ, CL], { maintenant: MAINT, ...extra });

/**
 * Série d'un modèle : pour chaque jour { p, p9, vent, dir, pluie } ; p = pression (hPa) à toutes les heures
 * (undefined = champ absent), p9 = valeur de 9 h, pluie = cumul mis à 12 h.
 */
function mk(modele, jours) {
  const heures = [];
  for (const [jour, d] of [[CV, jours.V], [CJ, jours.J], [CL, jours.L]]) {
    if (!d) continue;
    for (const x of jourComplet(L, jour)) {
      const hl = heureLocale(x.t, FUSEAU);
      const o = { ...x };
      if (d.vent !== undefined) o.vent = d.vent;
      if (d.dir !== undefined) o.dir = d.dir;
      if (d.p !== undefined) o.pression = d.p;
      if (hl === 9 && d.p9 !== undefined) o.pression = d.p9;
      if (hl === 12 && d.pluie !== undefined) o.pluie = d.pluie;
      if (d.pluieNull) o.pluie = null;
      heures.push(o);
    }
  }
  return serie(L, modele, heures);
}
const un = (jours, modele = 'arpege') => analyseSituation([mk(modele, jours)], CJ, ctxA());
const niv = (p) => un({ J: { p } }).pression.niveau;
const MODELES = ['arpege', 'icon_eu', 'icon_global', 'ecmwf_ifs', 'gfs', 'gem'];
const plusieurs = (ids, f) => analyseSituation(ids.map((id, i) => mk(id, f(id, i))), CJ, ctxA());

test('commentaire : niveau de pression aux bornes (1005, 1013, 1015, 1025 hPa)', () => {
  assert.equal(CM.pression_haute_hpa, 1015);
  assert.equal(niv(1015), 'haute');
  assert.equal(niv(1014.9), 'moyenne');
  assert.equal(niv(1013), 'moyenne');
  assert.equal(niv(1012.9), 'basse');
  assert.equal(niv(1025), 'forte');
  assert.equal(niv(1024.9), 'haute');
  assert.equal(niv(1005), 'basse');
  assert.equal(niv(1004.9), 'tres_basse');
});

test('commentaire : tendance sur 24 h aux bornes (±2 et ±5 hPa)', () => {
  const t = (veille, jour) => un({ V: { p: veille }, J: { p: jour } }).tendance24;
  assert.equal(t(1020, 1018).sens, 'baisse');
  assert.equal(t(1020, 1018.1).sens, 'stable');
  assert.equal(t(1020, 1022).sens, 'hausse');
  assert.equal(t(1020, 1021.9).sens, 'stable');
  assert.equal(t(1020, 1015).marquee, true);
  assert.equal(t(1020, 1015.1).marquee, false);
  assert.equal(t(1020, 1025).marquee, true);
  assert.equal(t(1020, 1018).delta, -2);
});

test('commentaire : tendance sur 3 h (1,6 hPa, jusqu\'à J+3 seulement)', () => {
  const t = (p9, p12, maintenant = MAINT) => analyseSituation([mk('arpege', { J: { p: p12, p9 } })], CJ, ctxA({ maintenant })).tendance3h;
  assert.equal(t(1015, 1016.6).sensible, true);
  assert.equal(t(1015, 1016.5).sensible, false);
  assert.equal(t(1016.6, 1015).sens, 'baisse');
  assert.equal(t(1016.6, 1015).sensible, true);
  assert.equal(t(1015, 1016.6, ts('2026-06-14', 8)).sensible, true); // J+3
  assert.equal(t(1015, 1016.6, ts('2026-06-13', 8)), null);          // J+4 : pas de tendance sur 3 h
});

test('commentaire : passage perturbé (baisse, pluie >= 1 mm, >= 2 modèles, part de modèles)', () => {
  const f = (pluies, veille = 1025, jour = 1020) => plusieurs(['arpege', 'icon_eu', 'ecmwf_ifs', 'gfs'].slice(0, pluies.length),
    (id, i) => ({ V: { p: veille }, J: { p: jour, pluie: pluies[i] } }));
  assert.equal(f([2, 2, 0]).perturbe.niveau, 'probable');
  assert.equal(f([2, 0, 0]).perturbe.niveau, 'possible');
  assert.equal(f([1, 0]).perturbe.niveau, 'possible'); // 50 % : pas une majorité stricte
  assert.equal(f([1, 1, 0, 0]).perturbe.niveau, 'possible');
  assert.equal(f([1, 1, 1, 0]).perturbe.niveau, 'probable');
  assert.equal(f([0.9, 0.9, 0.9]).perturbe, null);
  assert.equal(f([1, 1, 1]).perturbe.niveau, 'probable'); // 1 mm : à la borne
  assert.equal(f([3]).perturbe, null);                     // un seul modèle couvrant
  assert.equal(f([2, 2, 2], 1020, 1019).perturbe, null);   // pas de baisse (-1)
  assert.equal(f([2, 2, 2], 1020, 1018).perturbe.niveau, 'probable'); // -2 : à la borne
  assert.equal(f([2, 2, 2], 1020, 1018).perturbe.avec, 3);
});

test('commentaire : un modèle sans pluie renseignée ne compte pas dans la pluie', () => {
  const a = analyseSituation([
    mk('arpege', { V: { p: 1025 }, J: { p: 1020, pluie: 2, pluieNull: false } }),
    mk('icon_eu', { V: { p: 1025 }, J: { p: 1020, pluieNull: true } }),
  ], CJ, ctxA());
  assert.equal(a.pluie.nb, 1);
  assert.equal(a.perturbe, null); // moins de 2 modèles avec pluie
});

test('commentaire : rotation du vent (90°, vent >= 5 nd les deux jours)', () => {
  const r = (dirV, dirJ, ventV = 10, ventJ = 10) => un({ V: { p: 1020, vent: ventV, dir: dirV }, J: { p: 1020, vent: ventJ, dir: dirJ } }).rotation;
  assert.equal(Math.round(r(315, 225).ecart), 90);
  assert.equal(r(315, 226), null);          // 89°
  assert.equal(r(350, 80).ecart > 89, true); // modulo 360
  assert.equal(r(315, 225, 4.9, 10), null);
  assert.equal(r(315, 225, 10, 4.9), null);
  assert.ok(r(315, 225, 5, 5));
  assert.equal(r(315, 225).nb, 1);
  assert.match(phraseAnalyse(un({ V: { p: 1020, vent: 10, dir: 315 }, J: { p: 1020, vent: 10, dir: 225 } })), /vent qui tourne du nord-ouest vers le sud-ouest/i);
});

test('commentaire : accord des modèles (5 hPa, 4 nd, pluie dans certains modèles seulement)', () => {
  const ecart = (dp, dv, pluies = [0, 0]) => plusieurs(['arpege', 'ecmwf_ifs'],
    (id, i) => ({ V: { p: 1020, vent: 8 }, J: { p: 1020 + (i ? dp : 0), vent: 8 + (i ? dv : 0), pluie: pluies[i] } }));
  assert.equal(ecart(5, 0).accord, 'desaccord');
  assert.deepEqual(ecart(5, 0).causesDesaccord, ['pression']);
  assert.equal(ecart(4.9, 0).accord, 'accord');
  assert.deepEqual(ecart(0, 4).causesDesaccord, ['vent']);
  assert.equal(ecart(0, 3.9).accord, 'accord');
  assert.deepEqual(ecart(0, 0, [2, 0]).causesDesaccord, ['pluie']);
  assert.equal(ecart(0, 0, [2, 2]).accord, 'accord');
  assert.equal(un({ J: { p: 1020, vent: 8 } }).accord, null); // un seul modèle : pas de jugement
});

test('commentaire : remontée de pression seulement après une baisse et si le lendemain est >= +2 hPa', () => {
  const r = (lend, veille = 1025) => un({ V: { p: veille }, J: { p: 1020 }, L: { p: lend } }).remontee;
  assert.equal(r(1022).delta, 2);
  assert.equal(r(1021.9), null);
  assert.equal(r(1030, 1020), null); // pas de baisse la veille
});

test('commentaire : « anticyclone en place » = >= 1025 hPa, stable, sans pluie annoncée', () => {
  const an = (p, veille, pluie = 0) => un({ V: { p: veille }, J: { p, pluie } }).anticyclone;
  assert.equal(an(1025, 1025), true);
  assert.equal(an(1024.9, 1025), false);
  assert.equal(an(1026, 1024), false);   // +2 : plus stable
  assert.equal(an(1026, 1024.1), true);
  assert.equal(an(1030, 1030, 1), false); // pluie annoncée
  assert.equal(un({ J: { p: 1030, pluie: 0 } }).anticyclone, false); // pas de veille : tendance inconnue
  assert.equal(un({ V: { p: 1030 }, J: { p: 1030, pluieNull: true } }).anticyclone, false); // pluie inconnue
});

test('commentaire : vent faible = vent prévu < 5 nd, sous haute pression seulement', () => {
  assert.equal(un({ J: { p: 1020, vent: 4.9 } }).ventFaible, true);
  assert.equal(un({ J: { p: 1020, vent: 5 } }).ventFaible, false);
  assert.equal(un({ J: { p: 1012, vent: 2 } }).ventFaible, false);
  assert.equal(un({ J: { p: 1020, vent: 3 } }).vent.mediane, 3);
});

test('commentaire : données manquantes, jamais d\'estimation', () => {
  assert.deepEqual(analyseSituation([], CJ, ctxA()), { disponible: false, raison: 'aucun_modele' });
  assert.equal(phraseAnalyse(analyseSituation([], CJ, ctxA())), null);
  // AROME seul : couvre le jour mais ne fournit pas de pression
  const arome = analyseSituation([mk('arome_hd', { J: {} })], CJ, ctxA());
  assert.equal(arome.raison, 'pas_de_pression');
  assert.match(phraseAnalyse(arome), /^Analyse indisponible : /);
  // AROME ignoré quand un autre modèle fournit la pression
  const deux = analyseSituation([mk('arome_hd', { J: {} }), mk('arpege', { J: { p: 1020 } })], CJ, ctxA());
  assert.deepEqual(deux.pression.modeles, ['arpege']);
  assert.equal(deux.pression.nb, 1);
  assert.deepEqual(deux.modeles, ['arome_hd', 'arpege']);
  // modèle qui ne couvre pas toutes les heures de jour : ignoré
  const court = mk('arpege', { J: { p: 1020 } });
  court.heures = court.heures.filter((x) => heureLocale(x.t, FUSEAU) !== 15);
  assert.equal(analyseSituation([court], CJ, ctxA()).raison, 'aucun_modele');
  // pression nulle à midi : modèle écarté ; séries d'anciens runs ignorées
  const nul = mk('arpege', { J: { p: 1020 } });
  nul.heures.find((x) => heureLocale(x.t, FUSEAU) === 12 && x.t === ts(CJ, 12)).pression = null;
  assert.equal(analyseSituation([nul], CJ, ctxA()).raison, 'pas_de_pression');
  assert.equal(analyseSituation([{ ...mk('arpege', { J: { p: 1020 } }), decalage: 2 }], CJ, ctxA()).raison, 'aucun_modele');
  // pas de veille : tendance sur 24 h absente, et la phrase n'en parle pas
  const sansVeille = un({ J: { p: 1020 } });
  assert.equal(sansVeille.tendance24, null);
  assert.doesNotMatch(phraseAnalyse(sansVeille), /24 h/);
  // maintenant inconnu : pas de tendance sur 3 h
  assert.equal(analyseSituation([mk('arpege', { J: { p: 1020, p9: 1018 } })], CJ, ctxA({ maintenant: null })).tendance3h, null);
});

test('commentaire : seuils contrôlés par validerConfig', () => {
  assert.deepEqual(validerConfig(profil, lacs), []);
  const sans = structuredClone(profil);
  delete sans.commentaire;
  assert.ok(validerConfig(sans, lacs).some((x) => x.includes('commentaire')));
  const desordre = structuredClone(profil);
  desordre.commentaire.pression_basse_hpa = 1020;
  assert.ok(validerConfig(desordre, lacs).some((x) => x.includes('désordre')));
  const part = structuredClone(profil);
  part.commentaire.perturbe_majorite_pct = 150;
  assert.ok(validerConfig(part, lacs).some((x) => x.includes('perturbe_majorite_pct')));
  const sansExclus = structuredClone(profil);
  delete sansExclus.commentaire.modeles_sans_pression;
  assert.ok(validerConfig(sansExclus, lacs).some((x) => x.includes('modeles_sans_pression')));
});

test('commentaire : formulations interdites jamais produites', () => {
  const interdit = /front|temp[êe]te|coup de vent|vent fort|rafales? à prévoir|orage|garanti|occlusion|aucune pluie|baromètre/i;
  const textes = [];
  for (const p of [1000, 1004, 1008, 1014, 1020, 1030]) {
    for (const veille of [undefined, p - 8, p - 3, p, p + 5]) {
      for (const pluie of [0, 3]) {
        for (const [vent, dirV, dirJ] of [[2, 315, 225], [12, 315, 225], [12, 10, 12]]) {
          const a = plusieurs(['arpege', 'icon_eu', 'ecmwf_ifs', 'gfs'], (id, i) => ({
            V: { p: veille, vent, dir: dirV }, J: { p: p + i * 2, p9: p + i * 2 - 2, vent: vent + i, dir: dirJ, pluie: i % 2 ? pluie : 0 }, L: { p: p + 4 },
          }));
          textes.push(phraseAnalyse(a));
        }
      }
    }
  }
  assert.ok(textes.length > 100);
  for (const t of textes) {
    assert.match(t, /^Analyse automatique : /);
    assert.doesNotMatch(t, interdit, t);
    assert.ok((t.match(/\. |\.$/g) || []).length <= 3, t);
  }
});

test('commentaire : AROME est exclu de la pression même s\'il en fournit', () => {
  assert.deepEqual(profil.commentaire.modeles_sans_pression, ['arome_hd']);
  const a = analyseSituation([mk('arome_hd', { J: { p: 1005 } }), mk('arpege', { J: { p: 1020 } })], CJ, ctxA());
  assert.deepEqual(a.pression.modeles, ['arpege']);
  assert.equal(a.pression.mediane, 1020);
  assert.equal(analyseSituation([mk('arome_hd', { J: { p: 1005 } })], CJ, ctxA()).raison, 'pas_de_pression');
});

test('commentaire : heure de la pression et durée de la tendance courte viennent de la config', () => {
  const a = un({ J: { p: 1020 } });
  assert.equal(a.heurePression, CM.heure_pression_h);
  assert.equal(a.tendanceCourteH, CM.tendance_courte_h);
  const autre = structuredClone(profil);
  autre.commentaire.heure_pression_h = 15;
  autre.commentaire.tendance_courte_h = 2;
  const heures = mk('arpege', { J: { p: 1020 } }).heures.map((x) => {
    const hl = heureLocale(x.t, FUSEAU);
    return { ...x, pression: hl === 15 ? 1010 : hl === 13 ? 1008 : 1020 };
  });
  const b = analyseSituation([serie(L, 'arpege', heures)], CJ, ctx(L, [CV, CJ, CL], { profil: autre, maintenant: MAINT }));
  assert.equal(b.pression.mediane, 1010);
  assert.equal(b.tendance3h.delta, 2);
  assert.match(detailAnalyse(b).join(' '), /Pression à 15 h/);
  assert.match(detailAnalyse(b).join(' '), /Sur 2 h/);
});

// Heures de pluie : `pluies` = { heure locale: mm } pour chaque modèle.
const avecPluieHeures = (ids, pluies, creneau = null, extra = {}) => analyseSituation(ids.map((id, i) => {
  const s = mk(id, { V: { p: 1025 }, J: { p: 1020 }, ...extra });
  for (const x of s.heures) {
    const hl = heureLocale(x.t, FUSEAU);
    if (jourLocal(x.t, FUSEAU) === CJ && pluies(i)[hl] !== undefined) x.pluie = pluies(i)[hl];
  }
  return s;
}), CJ, ctxA({ creneau }));
const CRENEAU = { debut: ts(CJ, 10), fin: ts(CJ, 18) };
const blocPluie = (de, a, mm = 1) => Object.fromEntries(Array.from({ length: a - de }, (_, i) => [de + i, mm]));

test('commentaire : heures de pluie (au moins la moitié des modèles), pendant ou hors créneau', () => {
  const ids = ['arpege', 'icon_eu', 'ecmwf_ifs', 'gfs'];
  const dedans = avecPluieHeures(ids, () => blocPluie(14, 18), CRENEAU);
  assert.equal(dedans.pluieHeures.debut, ts(CJ, 14));
  assert.equal(dedans.pluieHeures.fin, ts(CJ, 18));
  assert.equal(dedans.pluieHeures.pendantCreneau, true);
  assert.equal(dedans.perturbe.niveau, 'probable');
  const t = phraseAnalyse(dedans);
  assert.match(t, /^Analyse automatique : Le temps se dégrade : un passage perturbé est probable, avec pluie annoncée par 4 modèles sur 4, de 14 h à 18 h, pendant votre créneau \(10 h–18 h\)\./);
  assert.doesNotMatch(t, /hPa/);
  // hors créneau
  const hors = avecPluieHeures(ids, () => blocPluie(19, 21), CRENEAU);
  assert.equal(hors.pluieHeures.pendantCreneau, false);
  assert.match(phraseAnalyse(hors), /de 19 h à 21 h, en dehors de votre créneau \(10 h–18 h\)/);
  // pile la moitié des modèles : l'heure compte ; moins de la moitié : non
  assert.ok(avecPluieHeures(ids, (i) => (i < 2 ? blocPluie(14, 16) : {})).pluieHeures);
  assert.equal(avecPluieHeures(ids, (i) => (i < 1 ? blocPluie(14, 16) : {})).pluieHeures, null);
  // seuil horaire : pluie_seche_mm (borne incluse)
  const seuil = profil.note_qualite.references.pluie_seche_mm;
  assert.ok(avecPluieHeures(ids, () => blocPluie(14, 16, seuil)).pluieHeures);
  assert.equal(avecPluieHeures(ids, () => blocPluie(14, 16, seuil - 0.01)).pluieHeures, null);
  // sans créneau : pas de mention du créneau
  const sans = avecPluieHeures(ids, () => blocPluie(14, 16));
  assert.equal(sans.pluieHeures.pendantCreneau, null);
  assert.doesNotMatch(phraseAnalyse(sans), /créneau/);
  // pluieAnnoncee seule (résumé), sans pression
  const seule = pluieAnnoncee([mk('arome_hd', { J: {} })].map((s) => { for (const x of s.heures) if (heureLocale(x.t, FUSEAU) === 15) x.pluie = 2; return s; }), CJ, ctxA({ creneau: CRENEAU }));
  assert.equal(seule.pendantCreneau, true);
  assert.equal(seule.debut, ts(CJ, 15));
});

test('commentaire : phrase simple, désaccord toujours chiffré, pas de pression ni de liste de modèles', () => {
  const sec = (ps, vent) => plusieurs(['arpege', 'icon_eu', 'ecmwf_ifs'], (id, i) => ({ V: { p: ps[i], vent: 8 }, J: { p: ps[i], vent: vent[i], pluie: 0 } }));
  const calme = phraseAnalyse(sec([1030, 1030, 1030], [2, 2, 2]));
  assert.match(calme, /^Analyse automatique : Temps calme et stable \(anticyclone\), pas de pluie annoncée\./);
  assert.match(calme, /Les modèles sont d'accord\.$/);
  assert.doesNotMatch(calme, /hPa|ARPEGE|ECMWF|midi|évolution incertaine/);
  const vent = phraseAnalyse(sec([1022, 1022, 1022], [9, 12, 16]));
  assert.match(vent, /Temps stable, pas de pluie annoncée\./);
  assert.match(vent, /Les modèles ne sont pas d'accord sur le vent : de 9 à 16 nd selon le modèle\./);
  assert.doesNotMatch(vent, /évolution incertaine/);
  const pression = phraseAnalyse(sec([1015, 1022, 1030], [9, 9, 9]));
  assert.match(pression, /Les modèles ne sont pas d'accord sur la pression\./);
  const deux = phraseAnalyse(sec([1015, 1022, 1030], [9, 12, 16]));
  assert.match(deux, /sur le vent \(de 9 à 16 nd selon le modèle\) ni sur la pression\./);
  assert.doesNotMatch(phraseAnalyse(sec([1030, 1030, 1030], [2, 2, 2])), /forte haute/);
});

test('commentaire : détail de l\'analyse (pression, tendances, modèles, sources) et « haute pression marquée »', () => {
  const a = plusieurs(['arpege', 'ecmwf_ifs'], (id, i) => ({ V: { p: 1033 }, J: { p: 1035 + i, p9: 1033, vent: 3 } }));
  const d = detailAnalyse(a);
  assert.match(d[0], /^Pression à 12 h : haute pression marquée, 1036 hPa \(2 modèles entre 1035 et 1036 hPa\)\./);
  assert.ok(d.some((l) => /^Sur 24 h : pression en hausse/.test(l)));
  assert.ok(d.some((l) => /^Sur 3 h : hausse sensible/.test(l)));
  assert.ok(d.some((l) => /ARPEGE, ECMWF/.test(l)));
  assert.match(d[d.length - 1], /Règles basées sur Météo-France et le Met Office, seuils réglables/);
  assert.deepEqual(detailAnalyse(analyseSituation([], CJ, ctxA())), []);
});

test('commentaire : formulations interdites jamais produites dans la phrase ni dans le détail', () => {
  const interdit = /front|temp[êe]te|coup de vent|vent fort|rafales? à prévoir|orage|garanti|occlusion|aucune pluie|baromètre|forte haute/i;
  let n = 0;
  for (const p of [1000, 1004, 1008, 1014, 1020, 1030]) {
    for (const veille of [undefined, p - 8, p - 3, p, p + 5]) {
      for (const pluie of [0, 3]) {
        for (const [vent, dirV, dirJ] of [[2, 315, 225], [12, 315, 225], [12, 10, 12]]) {
          const a = analyseSituation(['arpege', 'icon_eu', 'ecmwf_ifs', 'gfs'].map((id, i) => mk(id, {
            V: { p: veille, vent, dir: dirV }, J: { p: p + i * 2, p9: p + i * 2 - 2, vent: vent + i, dir: dirJ, pluie: i % 2 ? pluie : 0 }, L: { p: p + 4 },
          })), CJ, ctxA({ creneau: CRENEAU }));
          const t = phraseAnalyse(a);
          assert.match(t, /^Analyse automatique : /);
          assert.doesNotMatch(t, interdit, t);
          assert.doesNotMatch(detailAnalyse(a).join(' '), interdit);
          assert.doesNotMatch(t, /hPa|ARPEGE|ICON|ECMWF|GFS/, t);
          assert.ok((t.match(/[.!?](?= |$)/g) || []).length <= 5, t);
          n++;
        }
      }
    }
  }
  assert.ok(n > 100);
});

// ------------------------------------------------------------ spots : liste effective, spot personnel, route inconnue

import { lacsEffectifs, profilAvecRoutes, secteursDepuisIndices, indicesSecteurs } from '../site/src/core.js';

const perso = (plus = {}) => ({
  id: 'perso-t1', nom: 'Spot test', lat: 45.1, lon: 3.2, secteurs: [9, 10], balise: null, actif: true, ...plus,
});

test('lacsEffectifs : sans réglage, les lacs du dépôt, tous cochés, intacts', () => {
  const avant = structuredClone(lacs);
  const r = lacsEffectifs(lacs, undefined);
  assert.deepEqual(lacs, avant);
  assert.deepEqual(r.map((l) => l.id), lacs.map((l) => l.id));
  assert.ok(r.every((l) => l.actif === true && !l.perso));
  assert.deepEqual(lacsEffectifs(lacs, []).map((l) => l.id), lacs.map((l) => l.id));
  assert.deepEqual(lacsEffectifs(lacs, 'n\'importe quoi').length, lacs.length);
});

test('lacsEffectifs : décoché, secteurs choisis, spot personnel ajouté après les lacs du dépôt', () => {
  const r = lacsEffectifs(lacs, [{ id: 'bort', actif: false }, { id: 'aydat', secteurs: [4] }, perso({ temps_route_min: 40, balise: 2011, balise_nom: 'Vernet', balise_km: 4.2 })]);
  assert.equal(r.length, lacs.length + 1);
  assert.equal(r.find((l) => l.id === 'bort').actif, false);
  assert.equal(r.find((l) => l.id === 'aydat').secteurs_personnalises, true);
  assert.deepEqual(indicesSecteurs(r.find((l) => l.id === 'aydat').secteurs), [4]);
  const p = r[r.length - 1];
  assert.equal(p.id, 'perso-t1');
  assert.equal(p.perso, true);
  assert.deepEqual(p.coordonnees, { lat: 45.1, lon: 3.2 });
  assert.deepEqual(p.secteurs, secteursDepuisIndices([9, 10]));
  assert.equal(p.balise.id, 2011);
  assert.equal(p.balise.nom, 'Vernet');
  assert.equal(p.temps_route_min, 40);
  assert.equal(lacsEffectifs(lacs, [perso()])[lacs.length].balise, null);
  assert.equal(lacsEffectifs(lacs, [perso()])[lacs.length].temps_route_min, null);
});

test('lacsEffectifs : une entrée invalide est ignorée, un lac du dépôt n\'est jamais retiré ni renommé', () => {
  const r = lacsEffectifs(lacs, [
    { id: 'aydat', nom: 'Piraté', coordonnees: { lat: 0, lon: 0 }, secteurs: [] }, null, 3, { id: 5 },
    perso({ id: 'sans-prefixe' }), perso({ id: 'perso-t2', lat: 200 }), perso({ id: 'perso-t3', secteurs: [] }),
    perso({ id: 'perso-t4', nom: '' }), perso({ id: 'perso-t5', nom: 3 }),
  ]);
  assert.equal(r.length, lacs.length);
  assert.deepEqual(r.find((l) => l.id === 'aydat'), { ...lac('aydat'), actif: true });
});

test('profilAvecRoutes : la route d\'un spot personnel entre au profil, un spot sans route n\'a aucune entrée', () => {
  const eff = lacsEffectifs(lacs, [perso({ temps_route_min: 25 }), perso({ id: 'perso-t2' })]);
  const avant = structuredClone(profil);
  const p = profilAvecRoutes(profil, eff);
  assert.deepEqual(profil, avant);
  assert.equal(p.temps_route_min['perso-t1'], 25);
  assert.equal('perso-t2' in p.temps_route_min, false);
  assert.equal(p.temps_route_min.aydat, profil.temps_route_min.aydat);
});

test('spot personnel dans le bilan : statut calculé avec ses propres secteurs, route inconnue acceptée', () => {
  const eff = lacsEffectifs(lacs, [perso(), perso({ id: 'perso-t2', temps_route_min: 5, secteurs: [4] })]);
  const p = profilAvecRoutes(profil, eff);
  const lacsPerso = eff.filter((l) => l.perso);
  const dirSSO = 213; // dans les secteurs [9, 10] (SSO, SO), hors de [4] (E)
  const series = [];
  for (const l of lacsPerso) {
    for (const m of ['arome_hd', 'arpege']) {
      for (const d of [0, 2]) {
        series.push(serie(l.id, m, jourComplet('aydat', J1, plage(11, 16), { dir: dirSSO }), d));
      }
    }
  }
  const b = bilan({
    lacs: lacsPerso, profil: p, series, balises: [], maintenant: ts(J, 18),
    soleil: lacsPerso.map((l) => soleil(l.id, joursLongs)),
  });
  assert.equal(b.lacs.length, 2);
  const c1 = b.lacs.find((l) => l.id === 'perso-t1').cases.find((x) => x.jour === J1);
  const c2 = b.lacs.find((l) => l.id === 'perso-t2').cases.find((x) => x.jour === J1);
  assert.equal(c1.statut, 'probable');
  assert.ok(c1.creneau && Number.isFinite(c1.creneau.note), 'la route inconnue ne casse pas la note');
  assert.equal(c2.statut, 'aucun', 'le vent vient du SSO : défavorable pour le spot qui n\'a coché que E');
});

test('route inconnue : à égalité, un spot sans route passe après un spot avec route', () => {
  const p = { ...profil, temps_route_min: { ...profil.temps_route_min, 'perso-t1': 200 } };
  const cases = [cas('perso-sans', J, 'go', { creneau: { note: 50 } }), cas('perso-t1', J, 'go', { creneau: { note: 50 } })];
  assert.equal(recommander(bilanDe(cases), p).principal.lac, 'perso-t1');
  assert.equal(recommander(bilanDe([...cases].reverse()), p).principal.lac, 'perso-t1');
  // la route ne l'emporte jamais sur le statut ni sur la note
  const mieux = [cas('perso-sans', J, 'go', { creneau: { note: 60 } }), cas('perso-t1', J, 'go', { creneau: { note: 50 } })];
  assert.equal(recommander(bilanDe(mieux), p).principal.lac, 'perso-sans');
});

test('note du créneau : sans temps de route, la composante est retirée (note quand même calculée)', () => {
  const p = profilAvecRoutes(profil, lacsEffectifs(lacs, [perso()]));
  const hs = plage(11, 14).map((h) => evaluerHeure(heure('aydat', J, h), ctx('aydat', [J])));
  const cr = creneaux(hs, p.creneau.duree_min_h)[0];
  const sans = noterCreneau(cr, 'perso-t1', p);
  const avec = noterCreneau(cr, 'aydat', p);
  assert.ok(Number.isFinite(sans.note));
  assert.equal('temps_route' in sans.composantes, false);
  assert.equal('temps_route' in avec.composantes, true);
});

test('lacsEffectifs : identifiants dangereux ignorés, doublons écartés, coordonnées arrondies', () => {
  const lacs = [{ id: 'aydat', nom: 'Aydat', coordonnees: { lat: 45, lon: 3 }, secteurs: [] }];
  const base = { nom: 'X', lat: 45.123456789, lon: 1e-7, secteurs: [0], balise: null };
  const r = lacsEffectifs(lacs, [
    { ...base, id: '__proto__' }, { ...base, id: 'constructor' }, { ...base, id: 'prototype' },
    { ...base, id: 'perso-a' }, { ...base, id: 'perso-a', nom: 'Doublon' }, { ...base, id: 'aydat', actif: false },
  ]);
  assert.deepEqual(r.map((l) => l.id), ['aydat', 'perso-a']);
  assert.equal(r[0].actif, false);
  assert.equal(r[1].nom, 'X');
  assert.equal(r[1].coordonnees.lat, 45.12346);
  assert.equal(r[1].coordonnees.lon, 0);
});

test('recommandation : un créneau baissé pour rafales passe derrière tous les autres (décision du 2026-12-06)', () => {
  const rafales = { de: 'probable', causes: [{ type: 'rafales', valeur: 36, seuil: 30 }] };
  const froid = { de: 'probable', causes: [{ type: 'froid', valeur: -8, seuil: 9 }] };
  const b = bilanDe([
    cas('naussac', '2099-01-03', 'possible', { baisse: rafales, creneau: { note: 9 } }),
    cas('aydat', '2099-01-02', 'doute', { creneau: { note: 1 } }),
    cas('bort', '2099-01-04', 'possible', { baisse: froid, creneau: { note: 2 } }),
  ]);
  const r = recommander(b, profil);
  assert.equal(r.principal.lac, 'bort'); // baissé pour le froid seulement : reste classé par statut
  assert.equal(r.replis[0].lac, 'aydat');
  assert.equal(r.replis[1].lac, 'naussac');
  const seul = recommander(bilanDe([cas('naussac', '2099-01-03', 'go', { baisse: rafales, creneau: { note: 9 } })]), profil);
  assert.equal(seul.principal.lac, 'naussac'); // rien d'autre : il reste proposé
});

test('recommandation : un Possible non baissé mais à rafales au-dessus du seuil passe aussi derrière', () => {
  const seuil = Math.max(...profil.ailes.map((a) => a.vent_max_nd)) + profil.statuts.rafales_au_dessus_plage_nd;
  const cr = (raf, note) => ({ note, heures: [{ t: 0, vent: 13, rafales: raf }, { t: 3600000, vent: 14, rafales: null }] });
  const b = bilanDe([
    cas('naussac', '2099-01-05', 'possible', { creneau: cr(seuil + 1, 9) }),
    cas('aydat', '2099-01-02', 'possible', { creneau: cr(seuil, 1) }),
  ]);
  const r = recommander(b, profil);
  assert.equal(r.principal.lac, 'aydat'); // rafales pile au seuil : pas pénalisé
  assert.equal(r.replis[0].lac, 'naussac');
});
