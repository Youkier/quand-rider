// Tests de resume.js : calculs d'affichage (pastilles de marge, âge des données, direction moyenne).
import test from 'node:test';
import assert from 'node:assert/strict';
import { categorieMarge, donneesPerimees, dirMoyenne, alerteAile } from '../site/src/resume.js';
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
