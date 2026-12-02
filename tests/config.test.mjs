import test from 'node:test';
import assert from 'node:assert/strict';
import { validerConfig, appliquerReglages } from '../site/src/core.js';
import { profil, lacs } from './aide.mjs';

test('la configuration livrée est valide', () => {
  assert.deepEqual(validerConfig(profil, lacs), []);
});

test('ids de lacs uniques', () => {
  assert.equal(new Set(lacs.map((l) => l.id)).size, lacs.length);
});

test('coordonnées plausibles (Auvergne et alentours)', () => {
  for (const l of lacs) {
    assert.ok(l.coordonnees.lat > 43 && l.coordonnees.lat < 47, `${l.id} lat`);
    assert.ok(l.coordonnees.lon > 1 && l.coordonnees.lon < 5, `${l.id} lon`);
  }
});

test('secteurs : degrés dans [0, 360[ et début différent de fin', () => {
  for (const l of lacs) {
    assert.ok(l.secteurs.length > 0);
    for (const s of l.secteurs) {
      for (const d of [s.debut, s.fin]) assert.ok(d >= 0 && d < 360, `${l.id} ${s.nom}`);
      assert.notEqual(s.debut, s.fin);
    }
  }
});

test('un temps de route par lac, dans le profil', () => {
  for (const l of lacs) assert.ok(profil.temps_route_min[l.id] >= 0, l.id);
});

test('poids de la note strictement positifs', () => {
  for (const [k, v] of Object.entries(profil.note_qualite.poids)) assert.ok(v > 0, k);
});

test('validerConfig détecte les erreurs', () => {
  const mauvais = appliquerReglages(profil, { note_qualite: { poids: { duree: 0 } }, fuseau: 'Nulle/Part' });
  const e = validerConfig(mauvais, [
    { id: 'a', coordonnees: { lat: 95, lon: 3 }, secteurs: [{ nom: 'N', debut: 360, fin: 360 }] },
    { id: 'a', coordonnees: { lat: 45, lon: 3 }, secteurs: [{ nom: 'S', debut: 10, fin: 20 }] },
  ]);
  for (const attendu of ['fuseau invalide', 'note_qualite.poids.duree', 'latitude invalide', 'hors [0, 360[', 'largeur nulle', 'id en double', 'temps de route absent']) {
    assert.ok(e.some((m) => m.includes(attendu)), attendu);
  }
});

test('anciens champs retirés du profil', () => {
  assert.equal(profil.vent.moyen_min_nd, undefined);
  assert.equal(profil.ailes_note, undefined);
  assert.equal(profil.ailes_regle, 'plus_petite_couvrante');
});
