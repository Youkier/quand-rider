// Tests de la rose des vents dans core.js : points, secteurs choisis par le visiteur, application aux lacs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POINTS_ROSE, indicesSecteurs, erreurIndicesSecteurs, secteursDepuisIndices, appliquerReglagesLacs,
  dansSecteurs, validerConfig,
} from '../site/src/core.js';
import { profil, lacs, lac, tol } from './aide.mjs';

test('rose : 16 points, N en premier, O pour ouest', () => {
  assert.equal(POINTS_ROSE.length, 16);
  assert.equal(POINTS_ROSE[0], 'N');
  assert.equal(POINTS_ROSE[4], 'E');
  assert.equal(POINTS_ROSE[8], 'S');
  assert.equal(POINTS_ROSE[12], 'O');
});

test('indicesSecteurs : points dont le centre est dans les secteurs par défaut (SO et NE d\'Aydat)', () => {
  // SO 202,5 à 247,5 : SSO, SO, OSO ; NE 22,5 à 67,5 : NNE, NE, ENE
  assert.deepEqual(indicesSecteurs(lac('aydat').secteurs), [1, 2, 3, 9, 10, 11]);
});

test('indicesSecteurs : la tolérance élargit la liste, sans jamais la réduire', () => {
  const seuls = indicesSecteurs(lac('aydat').secteurs);
  const larges = indicesSecteurs(lac('aydat').secteurs, tol);
  assert.ok(seuls.every((i) => larges.includes(i)));
  assert.ok(larges.length > seuls.length);
  // même règle que la décision : un point est dans la liste si dansSecteurs le dit
  for (let i = 0; i < 16; i++) assert.equal(larges.includes(i), dansSecteurs(i * 22.5, lac('aydat').secteurs, tol));
});

test('secteur à cheval sur le nord (Pareloup ou autre) : les indices passent par 0', () => {
  const sect = [{ nom: 'N', debut: 337.5, fin: 22.5 }];
  assert.deepEqual(indicesSecteurs(sect), [0, 1, 15]);
});

test('erreurIndicesSecteurs : au moins un point, entiers de 0 à 15, sans doublon', () => {
  assert.equal(erreurIndicesSecteurs([0]), null);
  assert.equal(erreurIndicesSecteurs([0, 15, 7]), null);
  assert.ok(erreurIndicesSecteurs([]));
  assert.ok(erreurIndicesSecteurs(null));
  assert.ok(erreurIndicesSecteurs('SO'));
  assert.ok(erreurIndicesSecteurs([16]));
  assert.ok(erreurIndicesSecteurs([-1]));
  assert.ok(erreurIndicesSecteurs([1.5]));
  assert.ok(erreurIndicesSecteurs(['1']));
  assert.ok(erreurIndicesSecteurs([2, 2]));
});

test('secteursDepuisIndices : une série de points voisins = un secteur, bords inclus', () => {
  const [s] = secteursDepuisIndices([9, 10, 11]);
  assert.equal(s.nom, 'SSO–OSO');
  assert.equal(s.debut, 191.25);
  assert.equal(s.fin, 258.75);
  assert.equal(secteursDepuisIndices([9, 10, 11]).length, 1);
  assert.equal(secteursDepuisIndices([2, 9, 10]).length, 2, 'deux séries séparées');
  // un point seul garde une largeur (22,5°)
  const [seul] = secteursDepuisIndices([10]);
  assert.equal(seul.nom, 'SO');
  assert.deepEqual([seul.debut, seul.fin], [213.75, 236.25]);
});

test('secteursDepuisIndices : série à cheval sur le nord, 16 points, liste invalide', () => {
  const [n] = secteursDepuisIndices([15, 0, 1]);
  assert.deepEqual([n.debut, n.fin, n.nom], [326.25, 33.75, 'NNO–NNE']);
  assert.ok(dansSecteurs(350, [n], 0) && dansSecteurs(10, [n], 0) && !dansSecteurs(60, [n], 0));
  const tous = secteursDepuisIndices([...Array(16).keys()]);
  assert.equal(tous.length, 2);
  for (let d = 0; d < 360; d += 7.5) assert.ok(dansSecteurs(d, tous, 0), `${d}° doit être dedans`);
  assert.deepEqual(secteursDepuisIndices([]), []);
  assert.deepEqual(secteursDepuisIndices([99]), []);
  // un secteur obtenu valide la configuration
  const test = lacs.map((l) => ({ ...l, secteurs: secteursDepuisIndices([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]) }));
  assert.deepEqual(validerConfig(profil, test), []);
});

test('appliquerReglagesLacs : remplace les secteurs du lac choisi, ne touche ni les autres ni les défauts', () => {
  const avant = structuredClone(lacs);
  const r = appliquerReglagesLacs(lacs, { secteurs: { aydat: [9, 10] } });
  assert.deepEqual(lacs, avant);
  const a = r.find((l) => l.id === 'aydat');
  assert.equal(a.secteurs_personnalises, true);
  assert.deepEqual(a.secteurs.map((s) => [s.debut, s.fin]), [[191.25, 236.25]]);
  for (const l of r.filter((x) => x.id !== 'aydat')) {
    assert.equal(l, lacs.find((x) => x.id === l.id), 'même objet : rien copié');
  }
  assert.equal(lac('aydat').secteurs_personnalises, undefined);
});

test('appliquerReglagesLacs : choix invalide, absent ou prototype = secteurs par défaut', () => {
  for (const reglages of [null, undefined, {}, { secteurs: null }, { secteurs: { aydat: [] } }, { secteurs: { aydat: [20] } },
    { secteurs: { aydat: 'SO' } }, { secteurs: { inconnu: [1] } }, { secteurs: Object.create({ aydat: [1] }) }]) {
    assert.deepEqual(appliquerReglagesLacs(lacs, reglages), lacs);
  }
});

test('un secteur choisi change bien la décision de dansSecteurs (même fonction que le calcul)', () => {
  const r = appliquerReglagesLacs(lacs, { secteurs: { aydat: [4] } }).find((l) => l.id === 'aydat'); // E
  assert.ok(dansSecteurs(90, r.secteurs, 0));
  assert.ok(!dansSecteurs(225, r.secteurs, tol), 'le SO par défaut n\'est plus favorable');
  assert.ok(dansSecteurs(225, lac('aydat').secteurs, 0));
});
