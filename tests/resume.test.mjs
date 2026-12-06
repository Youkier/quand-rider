// Tests de resume.js : calculs d'affichage (pastilles de marge, âge des données, direction moyenne).
import test from 'node:test';
import assert from 'node:assert/strict';
import { categorieMarge, donneesPerimees, dirMoyenne, alerteAile, ligneAile, grouperHeures, resumeAucun, motsRaisons, ventTexte, intervalleVent } from '../site/src/resume.js';
import { profil } from './aide.mjs';

test('categorieMarge : confortable (>= 2 nd), faible (0 à < 2), hors (< 0), nd', () => {
  const seuil = profil.affichage.ecart_confortable_nd;
  assert.equal(categorieMarge(4, seuil), 'confortable');
  assert.equal(categorieMarge(2, seuil), 'confortable');
  assert.equal(categorieMarge(1.9, seuil), 'faible');
  assert.equal(categorieMarge(0, seuil), 'faible');
  assert.equal(categorieMarge(-0.1, seuil), 'hors');
  assert.equal(categorieMarge(null, seuil), 'nd');
});

test('donneesPerimees : rouge au-delà de 12 h, horodatage inconnu = périmé', () => {
  const t = Date.parse('2026-12-03T08:00:00Z');
  const age = profil.affichage.age_donnees_max_h;
  assert.equal(age, 12);
  assert.equal(donneesPerimees(t, t + 12 * 3600000, age), false);
  assert.equal(donneesPerimees(t, t + 12 * 3600000 + 1, age), true);
  assert.equal(donneesPerimees(null, t, age), true);
});

test('dirMoyenne : moyenne circulaire (350° et 10° donnent 0°)', () => {
  assert.ok(Math.abs(dirMoyenne([350, 10]) % 360) < 1e-6 || Math.abs(dirMoyenne([350, 10]) - 360) < 1e-6);
  assert.equal(Math.round(dirMoyenne([200, 220])), 210);
  assert.equal(dirMoyenne([null]), null);
});

test("alerteAile : proche du haut de l'aile ou rafales au-dessus du maximum, sinon rien", () => {
  const h = (vent, rafales, aile) => ({ t: 0, vent, rafales, aile });
  const max7 = profil.ailes.find((a) => a.id === '7m').vent_max_nd;
  assert.equal(profil.affichage.proche_haut_aile_nd, 2);
  const a = alerteAile({ heures: [h(max7 - 2, max7 + 3, '7m'), h(max7 - 3, max7, '7m')] }, profil);
  assert.match(a.texte, /^Proche du haut de la 7 m \(max 18 nd\) · rafales jusqu'à 21 nd$/);
  assert.equal(alerteAile({ heures: [h(max7 - 2.1, max7, '7m')] }, profil), null);
  const r = alerteAile({ heures: [h(14, max7 + 1, '7m')] }, profil);
  assert.match(r.texte, /^Rafales au-dessus du maximum de la 7 m/);
  assert.equal(alerteAile({ heures: [h(14, null, '7m')] }, profil), null);
  assert.equal(alerteAile(null, profil), null);
});

const evh = (t, sur = {}) => ({ t, etat: 'navigable', aile: '7m', orage: false, raisons: [], vent: 15, rafales: 19, dir: 200, ...sur });
const H1 = 3600000;

test("ligneAile : plage de l'aile, rafales comparées à sa plage, aile qui les couvre", () => {
  const a7 = profil.ailes.find((a) => a.id === '7m');
  const a5 = profil.ailes.find((a) => a.id === '5m');
  const dessus = ligneAile({ heures: [evh(0, { rafales: a7.vent_max_nd + 3 })] }, profil);
  assert.ok(dessus.startsWith(`Aile 7 m (${a7.vent_min_nd}–${a7.vent_max_nd} nd) · rafales jusqu'à ${a7.vent_max_nd + 3} nd, au-dessus de sa plage`), dessus);
  assert.ok(dessus.endsWith(`la 5 m couvre ${a5.vent_min_nd}–${a5.vent_max_nd} nd`), dessus);
  const dedans = ligneAile({ heures: [evh(0, { rafales: a7.vent_max_nd })] }, profil);
  assert.ok(dedans.includes('dans sa plage') && !dedans.includes('couvre'), dedans);
  assert.ok(ligneAile({ heures: [evh(0, { rafales: null })] }, profil).endsWith('rafales indisponibles'));
  assert.equal(ligneAile({ heures: [evh(0, { aile: null })] }, profil), null);
  assert.equal(ligneAile(null, profil), null);
});

test('grouperHeures : heures consécutives de même état regroupées, créneau et raisons', () => {
  const hs = [
    evh(0, { etat: 'non_navigable', aile: null, vent: 5, rafales: 9, raisons: ['vent trop faible'] }),
    evh(1 * H1), evh(2 * H1, { vent: 17, rafales: 21 }),
    evh(3 * H1, { aile: '5m', vent: 20 }),
    evh(5 * H1, { etat: 'non_navigable', aile: null, raisons: ['vent hors plage', 'direction hors secteur'] }),
  ];
  const g = grouperHeures(hs, { debut: 1 * H1, fin: 4 * H1 });
  assert.deepEqual(g.map((x) => [x.type, x.aile, x.mots.join('+'), x.debut / H1, x.fin / H1]), [
    ['hors', null, 'trop faible', 0, 1], ['creneau', '7m', '', 1, 3], ['creneau', '5m', '', 3, 4], ['hors', null, 'trop fort+hors direction', 5, 6],
  ]);
  assert.equal(g[1].ventMin, 15); assert.equal(g[1].ventMax, 17);
  assert.equal(g[1].rafMin, 19); assert.equal(g[1].rafMax, 21);
  // navigable hors créneau = trop court ; orage prime
  const court = grouperHeures([evh(0), evh(H1, { orage: true, etat: 'non_navigable', raisons: ['orage'] })], null);
  assert.deepEqual(court.map((x) => x.type), ['court', 'orage']);
});

test("resumeAucun : vent du jour et raison commune, sinon raisons réunies", () => {
  const faible = (t, v) => evh(t, { etat: 'non_navigable', aile: null, vent: v, raisons: ['vent trop faible'] });
  assert.equal(resumeAucun([faible(0, 9), faible(H1, 10), faible(2 * H1, 9.4)], profil), '9–10 nd, trop faible');
  const mixte = [faible(0, 9), evh(H1, { etat: 'non_navigable', aile: null, vent: 30, raisons: ['vent hors plage'] })];
  assert.equal(resumeAucun(mixte, profil), '9–30 nd, trop faible ou trop fort');
  assert.equal(resumeAucun([], profil), null);
  // orage : jamais passé sous silence
  const orage = (t) => evh(t, { etat: 'non_navigable', aile: null, vent: 15, orage: true, raisons: ['orage'] });
  assert.equal(resumeAucun([orage(0), orage(H1)], profil), '15 nd, orage');
  assert.equal(resumeAucun([orage(0), faible(H1, 9)], profil), '9–15 nd, orage ou trop faible');
  assert.deepEqual(motsRaisons({ raisons: ['orage', 'direction hors secteur'] }), ['hors direction']);
});

test("ventTexte : décimales quand l'arrondi tombe sur une borne d'aile que la valeur n'atteint pas", () => {
  const min = Math.min(...profil.ailes.map((a) => a.vent_min_nd));
  assert.equal(ventTexte(min, profil), String(min)); // exactement la borne : entier
  assert.equal(ventTexte(min - 0.4, profil), String(min - 0.4).replace('.', ',')); // 11,6 : pas « 12 »
  assert.equal(ventTexte(min + 0.4, profil), String(min + 0.4).replace('.', ',')); // 12,4 : arrondi à 12 = borne
  assert.equal(ventTexte(min - 0.04, profil), String(min - 0.04).replace('.', ',')); // 11,96 : deux décimales
  assert.equal(ventTexte(15.3, profil), '15'); // loin d'une borne : entier
  assert.equal(ventTexte(null, profil), 'indisponible');
  assert.equal(intervalleVent(min - 0.4, min + 1.3, profil), `${String(min - 0.4).replace('.', ',')}–${min + 1} nd`);
  assert.equal(intervalleVent(15.2, 15.4, profil), '15 nd');
});

test('phraseSecurite : une seule phrase, par ordre de gravité (orage, statut baissé de X à Y, avertissement d\'aile)', async () => {
  const { phraseSecurite } = await import('../site/src/resume.js');
  const alerte = { depasse: true, proche: false, nom: '7 m', maxi: '18', texte: "Rafales au-dessus du maximum de la 7 m (18 nd) : jusqu'à 36 nd" };
  const baisse = { de: 'probable', causes: [{ type: 'rafales', valeur: 36, seuil: 30 }] };
  assert.equal(phraseSecurite({ orage: true, baisse, alerte }), 'Orage annoncé : ne pas naviguer.');
  assert.equal(phraseSecurite({ baisse, alerte, statut: 'possible' }),
    "Statut baissé de Probable à Possible : rafales jusqu'à 36 nd (max de la 7 m : 18 nd)");
  const deux = { de: 'probable', causes: [{ type: 'rafales', valeur: 36, seuil: 30 }, { type: 'froid', valeur: -8, seuil: 0 }] };
  assert.equal(phraseSecurite({ baisse: deux, alerte, statut: 'possible', autres: ['la 5 m couvre 18–25 nd'] }),
    "Statut baissé de Probable à Possible : rafales jusqu'à 36 nd (max de la 7 m : 18 nd), ressenti −8 °C · la 5 m couvre 18–25 nd");
  assert.equal(phraseSecurite({ alerte }), alerte.texte);
  assert.equal(phraseSecurite({ baisse: { de: 'go', causes: [{ type: 'froid', valeur: -8, seuil: 0 }] }, statut: 'probable' }), 'Statut baissé de Go à Probable : ressenti −8 °C');
  assert.equal(phraseSecurite({}), null);
});

test('ailesCouvrantRafales : bornes alignées sur ligneAile (rafales = max de l\'aile : rien ; au-dessus : l\'autre aile)', async () => {
  const { ailesCouvrantRafales } = await import('../site/src/resume.js');
  const creneau = (raf) => ({ heures: [{ t: 0, vent: 14, rafales: raf, aile: '7m' }, { t: 3600000, vent: 15, rafales: raf - 2, aile: '7m' }] });
  const max7 = profil.ailes.find((a) => a.id === '7m').vent_max_nd;
  assert.deepEqual(ailesCouvrantRafales(creneau(max7), profil), []);
  assert.match(ailesCouvrantRafales(creneau(max7 + 1), profil)[0], /^la 5 m couvre /);
  const lignePile = ligneAile(creneau(max7), profil);
  assert.doesNotMatch(lignePile, /au-dessus de sa plage/);
  assert.match(ligneAile(creneau(max7 + 1), profil), /au-dessus de sa plage/);
  assert.deepEqual(ailesCouvrantRafales({ heures: [{ t: 0, vent: 14, rafales: null, aile: '7m' }] }, profil), []);
});
