// Tests de composants.js : règle d'affichage des rafales fortes du récap (meilleur créneau, tête du détail).
import test from 'node:test';
import assert from 'node:assert/strict';
import { rafalesFortesCreneau } from '../site/src/composants.js';
import { profil } from './aide.mjs';

const max7 = profil.ailes.find((a) => a.id === '7m').vent_max_nd;
const max5 = profil.ailes.find((a) => a.id === '5m').vent_max_nd;
const heure = (aile, rafales) => ({ aile, rafales });

test('rafales fortes : une heure au-dessus du haut de son aile suffit, jamais à égalité', () => {
  assert.equal(rafalesFortesCreneau([heure('7m', max7 + 0.4)], profil), true);
  assert.equal(rafalesFortesCreneau([heure('7m', max7)], profil), false);
  // 7 m puis 5 m : chaque heure est jugée avec son aile, comme dans le détail heure par heure.
  assert.equal(rafalesFortesCreneau([heure('7m', max7 + 2), heure('5m', max7 + 2)], profil), true);
  assert.equal(rafalesFortesCreneau([heure('7m', max7), heure('5m', max5)], profil), false);
});

test('rafales ou ailes inconnues : jamais « fortes »', () => {
  assert.equal(rafalesFortesCreneau([heure('7m', null)], profil), false);
  assert.equal(rafalesFortesCreneau([heure(null, 40)], profil), false);
  assert.equal(rafalesFortesCreneau([heure('inconnue', 40)], profil), false);
  assert.equal(rafalesFortesCreneau([], profil), false);
});
