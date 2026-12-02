import test from 'node:test';
import assert from 'node:assert/strict';
import {
  jourLocal, heureLocale, dansSecteurs, aileConseillee, evaluerHeure, creneaux, noterCreneau,
  meilleurCreneau, analyserJour, probabilite, statutJour, bilan, recommander, changements,
  appliquerReglages, ajouterJours,
} from '../site/src/core.js';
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

test('statut Go : mesure de balise récente (passée) dans l’heure en cours du créneau', () => {
  const maintenant = ts(J, 14) + 30 * 60000; // 14 h 30
  const balise = { lac: L, t: ts(J, 14) + 25 * 60000, vent: ventCentre('7m') + 1, dir: dirFavorable(L) };
  const s = statutJour([arome(J, plage(13, 16))], J, cs({ balise, maintenant }));
  assert.equal(s.statut, 'go');
  assert.match(s.raisons[0], /balise/);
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

// ------------------------------------------------------------ ensembles
const membres = (jour, nbAvec, nbSans, modele = 'ecmwf_ens', id = L) => {
  const r = [];
  for (let i = 0; i < nbAvec; i++) r.push(serie(id, modele, jourComplet(id, jour, plage(11, 14)), i));
  for (let i = 0; i < nbSans; i++) r.push(serie(id, modele, jourComplet(id, jour), nbAvec + i));
  return r;
};

test('probabilité : part des membres valides avec créneau, détail par modèle', () => {
  const m = [...membres(JOUR, 3, 7, 'ecmwf_ens'), ...membres(JOUR, 3, 7, 'gfs_ens')];
  const p = probabilite(m, JOUR, c0);
  assert.equal(p.pct, 30);
  assert.equal(p.avecCreneau, 6);
  assert.equal(p.valides, 20);
  assert.equal(p.total, 20);
  assert.equal(p.parModele.ecmwf_ens.pct, 30);
  assert.equal(p.parModele.gfs_ens.total, 10);
});

test('probabilité : membres valides sous le minimum -> indisponible', () => {
  const invalides = Array.from({ length: 16 }, (_, i) => serie(L, 'gfs_ens', jourComplet(L, JOUR).slice(0, 10), i));
  const p = probabilite([...membres(JOUR, 2, 2), ...invalides], JOUR, c0);
  assert.equal(p.valides, 4);
  assert.equal(p.total, 20);
  assert.equal(p.pct, null);
});

test('probabilité : au-delà de la portée de GFS, ECMWF seul', () => {
  const gfsCourt = Array.from({ length: 10 }, (_, i) => serie(L, 'gfs_ens', [], i));
  const p = probabilite([...membres(JOUR, 5, 5), ...gfsCourt], JOUR, c0);
  assert.equal(p.valides, 10);
  assert.equal(p.pct, 50);
  assert.equal(p.parModele.gfs_ens.valides, 0);
  assert.equal(p.parModele.gfs_ens.pct, null);
});

// ------------------------------------------------------------ statuts
const J = '2026-06-17';
const J1 = '2026-06-18';
const J4 = '2026-06-21';
const tous = [J, J1, '2026-06-19', '2026-06-20', J4];
const cs = (extra = {}) => ({ ...ctx(L, tous, { maintenant: ts(J, 7) }), ...extra });
const arome = (jour, bonnes, id = L) => serie(id, 'arome_hd', jourComplet(id, jour, bonnes));
const arpege = (jour, bonnes, id = L) => serie(id, 'arpege', jourComplet(id, jour, bonnes));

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

test('statut : balise dans le créneau mais hors tolérance ou hors plage -> pas Go', () => {
  const t = ts(J, 14) + 600000;
  const ecart = profil.statuts.balise_tolerance_go_nd + 1;
  const base = { maintenant: ts(J, 13) };
  const a = statutJour([arome(J, plage(13, 16))], J, cs({ ...base, balise: { lac: L, t, vent: ventCentre('7m') + ecart, dir: 0 } }));
  assert.equal(a.statut, 'probable');
  const b = statutJour([arome(J, plage(13, 16))], J, cs({ ...base, balise: { lac: L, t, vent: vmin - 3, dir: 0 } }));
  assert.equal(b.statut, 'probable');
});

test('statut Probable à J+1 avec AROME qui couvre le jour', () => {
  const s = statutJour([arome(J1, plage(13, 16))], J1, cs());
  assert.equal(s.statut, 'probable');
  assert.equal(s.modele, 'arome_hd');
});

test('J+1 : AROME qui ne couvre pas toutes les heures de jour -> ARPEGE', () => {
  const court = serie(L, 'arome_hd', jourComplet(L, J1, plage(13, 16)).slice(0, 15));
  const s = statutJour([court, arpege(J1, plage(13, 16))], J1, cs());
  assert.equal(s.statut, 'probable');
  assert.equal(s.modele, 'arpege');
});

test('J+4 : ensembles, Possible au seuil, Aucun en dessous', () => {
  const seuil = profil.statuts.seuil_probabilite_possible_pct;
  const s = statutJour(membres(J4, 4, 6), J4, cs());
  assert.equal(s.statut, 'possible');
  assert.equal(s.modele, 'ensemble');
  assert.equal(s.probabilite.pct, seuil);
  const moins = statutJour(membres(J4, 3, 7), J4, cs());
  assert.equal(moins.statut, 'aucun');
  assert.equal(moins.creneau, null);
});

test('J+4 : AROME n\'est pas utilisé même s\'il existe', () => {
  const s = statutJour([arome(J4, plage(13, 16)), ...membres(J4, 0, 10)], J4, cs());
  assert.equal(s.modele, 'ensemble');
  assert.equal(s.statut, 'aucun');
});

test('statut indisponible : aucune donnée, ou membres valides sous le minimum', () => {
  assert.equal(statutJour([], J4, cs()).statut, 'indisponible');
  const invalides = Array.from({ length: 16 }, (_, i) => serie(L, 'gfs_ens', [], i));
  assert.equal(statutJour([...membres(J4, 4, 0), ...invalides], J4, cs()).statut, 'indisponible');
});

test('statut Annulé : AROME ne donne plus le créneau annoncé par ARPEGE', () => {
  assert.equal(statutJour([arome(J1, []), arpege(J1, plage(13, 16))], J1, cs()).statut, 'annule');
});

test('statut Annulé : l\'ensemble au seuil annonçait un créneau, AROME non', () => {
  assert.equal(statutJour([arome(J1, []), ...membres(J1, 5, 5)], J1, cs()).statut, 'annule');
});

test('statut Aucun : personne n\'annonçait de créneau', () => {
  assert.equal(statutJour([arome(J1, []), arpege(J1, []), ...membres(J1, 1, 9)], J1, cs()).statut, 'aucun');
});

test('statut : jour J terminé (plus d\'heure de jour) -> aucun, pas Annulé', () => {
  const s = statutJour([arome(J, plage(13, 16)), ...membres(J, 5, 5)], J, cs({ maintenant: ts(J, 22) }));
  assert.equal(s.statut, 'aucun');
});

test('statut jour J : un créneau déjà passé ne compte pas', () => {
  const s = statutJour([arome(J, plage(10, 12))], J, cs({ maintenant: ts(J, 15) }));
  assert.equal(s.statut, 'aucun');
});

test('Go : indépendant de l\'ordre des séries', () => {
  assert.equal(statutJour([arpege(J, plage(13, 16)), arome(J, plage(13, 16))], J, cs()).statut, 'go');
});

// ------------------------------------------------------------ bilan, recommandation, anti-spam
function monde() {
  const jours = Array.from({ length: profil.previsions.ensemble_portee_jours }, (_, i) => ajouterJours(J, i));
  const dirs = (s) => ({
    ...s, heures: s.heures.map((h) => (h.vent === 0 ? h : { ...h, dir: dirFavorable(s.lac) })),
  });
  const series = [];
  for (const id of ['aydat', 'bort', 'pareloup']) {
    series.push(arome(J1, plage(11, 16), id), arpege(J1, plage(11, 16), id));
  }
  series.push(arome('2026-06-19', plage(13, 15), 'bort'));
  series.push(...membres('2026-06-22', 6, 4, 'ecmwf_ens', 'naussac'));
  return {
    lacs, profil, series: series.map(dirs), balises: [], maintenant: ts(J, 18),
    soleil: lacs.map((l) => soleil(l.id, jours)),
  };
}

test('bilan : une case par lac et par jour (J à J+9)', () => {
  const b = bilan(monde());
  assert.equal(b.lacs.length, lacs.length);
  assert.equal(b.jours.length, profil.previsions.ensemble_portee_jours);
  assert.ok(b.lacs.every((l) => l.cases.length === b.jours.length));
  assert.equal(b.lacs.find((l) => l.id === 'aydat').cases.find((c) => c.jour === J1).statut, 'probable');
  assert.equal(b.lacs.find((l) => l.id === 'naussac').cases.find((c) => c.jour === '2026-06-22').statut, 'possible');
});

test('recommandation : meilleur statut puis note ; replis distincts', () => {
  const r = recommander(bilan(monde()), profil);
  // Aydat (route courte) a la meilleure note à créneau égal
  assert.equal(r.principal.lac, 'aydat');
  assert.equal(r.principal.jour, J1);
  assert.equal(r.replis.length, 2);
  const cles = [r.principal, ...r.replis].map((c) => `${c.lac}|${c.jour}`);
  assert.equal(new Set(cles).size, 3);
  assert.ok(r.replis.every((c) => ['go', 'probable', 'possible'].includes(c.statut)));
  assert.ok(r.principal.creneau.note >= r.replis[0].creneau.note);
});

test('recommandation : rien de navigable -> pas de principal', () => {
  const r = recommander({ lacs: [{ cases: [{ lac: 'a', jour: J, statut: 'aucun' }] }] }, profil);
  assert.equal(r.principal, null);
  assert.deepEqual(r.replis, []);
});

test('changements : deux passages de suite, rien la seconde fois', () => {
  const b = bilan(monde());
  const un = changements({}, b);
  assert.ok(un.aNotifier.length > 0);
  const deux = changements(un.nouvelEtat, b);
  assert.deepEqual(deux.aNotifier, []);
  assert.deepEqual(deux.nouvelEtat, un.nouvelEtat);
});

const caseDe = (statut, lacId = 'bort', jour = J1) => ({ lacs: [{ id: lacId, cases: [{ lac: lacId, jour, statut }] }] });

test('changements : changement notifié ; annulé seulement si quelque chose avait été annoncé', () => {
  const k = `bort|${J1}`;
  assert.equal(changements({ [k]: 'possible' }, caseDe('probable')).aNotifier[0].statut, 'probable');
  assert.equal(changements({ [k]: 'go' }, caseDe('annule')).aNotifier[0].statut, 'annule');
  assert.equal(changements({}, caseDe('annule')).aNotifier.length, 0);
  assert.equal(changements({ [k]: 'possible' }, caseDe('aucun')).aNotifier.length, 0);
});

test('changements : indisponible ne change rien ; les jours passés quittent l\'état', () => {
  const k = `bort|${J1}`;
  const r = changements({ [k]: 'probable', 'bort|2020-01-01': 'go' }, caseDe('indisponible'));
  assert.equal(r.aNotifier.length, 0);
  assert.deepEqual(r.nouvelEtat, { [k]: 'probable' });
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
});
