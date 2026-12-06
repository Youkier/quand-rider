// Tests de composants.js : règle d'affichage des rafales fortes du récap (meilleur créneau, tête du détail).
import test from 'node:test';
import assert from 'node:assert/strict';
import { rafalesFortesCreneau } from '../site/src/composants.js';
import { profil } from './aide.mjs';

test('rafales fortes : au-dessus du haut de la plus grande aile du créneau, jamais à égalité', () => {
  const max7 = profil.ailes.find((a) => a.id === '7m').vent_max_nd;
  const max5 = profil.ailes.find((a) => a.id === '5m').vent_max_nd;
  assert.equal(rafalesFortesCreneau(max7 + 1, ['7m'], profil), true);
  assert.equal(rafalesFortesCreneau(max7, ['7m'], profil), false);
  // 7 m puis 5 m : la référence est le haut de la 5 m.
  assert.equal(rafalesFortesCreneau(max7 + 1, ['7m', '5m'], profil), max7 + 1 > max5);
  assert.equal(rafalesFortesCreneau(max5 + 1, ['7m', '5m'], profil), true);
});

test('rafales ou ailes inconnues : jamais « fortes »', () => {
  assert.equal(rafalesFortesCreneau(null, ['7m'], profil), false);
  assert.equal(rafalesFortesCreneau(40, [], profil), false);
  assert.equal(rafalesFortesCreneau(40, ['inconnue'], profil), false);
});
