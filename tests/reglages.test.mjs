// Tests de reglages.js : écarts en localStorage, validation, import et export.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLE_REGLAGES, VERSION_REGLAGES, ecartsVides, sansEcart, validerEcarts, construireProfil, lacsVisibles,
  ecartsDepuisSaisie, lireReglages, ecrireReglages, exporterReglages, importerReglages,
} from '../site/src/reglages.js';
import { profil, lacs } from './aide.mjs';

const faux = (init = {}) => {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    m,
  };
};

test('sans écart : le profil effectif est le profil par défaut', () => {
  const r = construireProfil(profil, lacs, ecartsVides());
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.profil, profil);
  assert.ok(sansEcart(ecartsVides()));
});

test('écarts valides (v2) : appliqués, défauts non modifiés', () => {
  const avant = structuredClone(profil);
  const { ecarts, erreurs } = validerEcarts({
    version: 2, ailes: { '5m': { vent_min_nd: 17, vent_max_nd: 27 } }, direction: { tolerance_deg: 10 },
    creneau: { duree_min_h: 3 }, lacs_masques: ['pareloup', 'naussac'],
  }, profil, lacs);
  assert.deepEqual(erreurs, []);
  const r = construireProfil(profil, lacs, ecarts);
  assert.deepEqual(r.erreurs, []);
  assert.equal(r.profil.ailes.find((a) => a.id === '5m').vent_max_nd, 27);
  assert.equal(r.profil.ailes.find((a) => a.id === '7m').vent_max_nd, 18);
  assert.equal(r.profil.direction.tolerance_deg, 10);
  assert.equal(r.profil.creneau.duree_min_h, 3);
  assert.deepEqual(profil, avant);
  assert.deepEqual(lacsVisibles(lacs, ecarts).map((l) => l.id).sort(), ['aydat', 'bort', 'mallet', 'vichy']);
});

test('validation : valeurs absurdes et champs inconnus refusés', () => {
  const faute = (brut) => validerEcarts(brut, profil, lacs).erreurs.length > 0;
  assert.ok(faute(null));
  assert.ok(faute([]));
  assert.ok(faute({}));
  assert.ok(faute({ version: 3 }));
  assert.ok(faute({ version: 2, truc: 1 }));
  assert.ok(faute({ version: 2, ailes: { '9m': { vent_min_nd: 5, vent_max_nd: 10 } } }));
  assert.ok(faute({ version: 2, ailes: { '5m': { vent_min_nd: 20, vent_max_nd: 20 } } }));
  assert.ok(faute({ version: 2, ailes: { '5m': { vent_min_nd: '5', vent_max_nd: 10 } } }));
  assert.ok(faute({ version: 2, direction: { tolerance_deg: 120 } }));
  assert.ok(faute({ version: 2, creneau: { duree_min_h: 1.5 } }));
  assert.ok(faute({ version: 2, creneau: { duree_min_h: 0 } }));
  assert.ok(faute({ version: 2, lacs_masques: ['inconnu'] }));
  assert.ok(faute({ version: 2, lacs_masques: lacs.map((l) => l.id) }));
  // eau et seuil de probabilité n'existent plus en v2
  assert.ok(faute({ version: 2, eau: { bort: { temperature_c: 10, le: '2026-12-01' } } }));
  assert.ok(faute({ version: 2, statuts: { seuil_probabilite_possible_pct: 40 } }));
  assert.ok(!faute({ version: 2 }));
});

test('migration v1 -> v2 : eau et seuil de probabilité jetés, le reste repris', () => {
  const v1 = {
    version: 1, ailes: { '7m': { vent_min_nd: 11, vent_max_nd: 18 } }, creneau: { duree_min_h: 3 },
    statuts: { seuil_probabilite_possible_pct: 60 }, eau: { bort: { temperature_c: 9.5, le: '2026-12-01' } },
    lacs_masques: ['pareloup'],
  };
  const r = validerEcarts(v1, profil, lacs);
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.ecarts, {
    version: VERSION_REGLAGES, ailes: { '7m': { vent_min_nd: 11, vent_max_nd: 18 } }, creneau: { duree_min_h: 3 },
    lacs_masques: ['pareloup'],
  });
  assert.equal(VERSION_REGLAGES, 2);
  // Une v1 même invalide sur les champs jetés ne bloque pas ; une faute sur un champ gardé reste refusée.
  assert.deepEqual(validerEcarts({ version: 1, eau: 'n\'importe quoi' }, profil, lacs).erreurs, []);
  assert.ok(validerEcarts({ version: 1, direction: { tolerance_deg: 500 } }, profil, lacs).erreurs.length);
  // Lecture du stockage : la v1 est lue, rendue en v2 et réécrite en v2.
  const s = faux({ [CLE_REGLAGES]: JSON.stringify(v1) });
  const lu = lireReglages(s, profil, lacs);
  assert.deepEqual(lu.erreurs, []);
  assert.equal(lu.ecarts.version, 2);
  assert.equal(JSON.parse(s.m.get(CLE_REGLAGES)).version, 2);
  assert.equal('eau' in JSON.parse(s.m.get(CLE_REGLAGES)), false);
  // Import d'un fichier v1.
  const imp = importerReglages(JSON.stringify(v1), profil, lacs);
  assert.deepEqual(imp.erreurs, []);
  assert.equal(imp.ecarts.version, 2);
});

test('ecartsDepuisSaisie : seules les différences sont gardées', () => {
  const saisie = {
    ailes: Object.fromEntries(profil.ailes.map((a) => [a.id, { min: a.vent_min_nd, max: a.vent_max_nd }])),
    tolerance: profil.direction.tolerance_deg, duree: profil.creneau.duree_min_h, masques: [],
  };
  assert.deepEqual(ecartsDepuisSaisie(saisie, profil), { version: 2 });
  saisie.ailes['5m'].max = 28;
  saisie.duree = 3;
  saisie.masques = ['bort'];
  const r = ecartsDepuisSaisie(saisie, profil);
  assert.deepEqual(r.ailes, { '5m': { vent_min_nd: 18, vent_max_nd: 28 } });
  assert.deepEqual(r.creneau, { duree_min_h: 3 });
  assert.deepEqual(r.lacs_masques, ['bort']);
});

test('stockage : écriture, lecture, retrait, et repli sur les défauts en cas de problème', () => {
  const s = faux();
  const ecarts = { version: 2, direction: { tolerance_deg: 30 } };
  assert.ok(ecrireReglages(s, ecarts));
  assert.deepEqual(lireReglages(s, profil, lacs), { ecarts, erreurs: [] });
  assert.ok(ecrireReglages(s, ecartsVides()));
  assert.equal(s.m.has(CLE_REGLAGES), false);
  assert.deepEqual(lireReglages(s, profil, lacs), { ecarts: ecartsVides(), erreurs: [] });

  const abime = faux({ [CLE_REGLAGES]: '{pas du json' });
  const r = lireReglages(abime, profil, lacs);
  assert.deepEqual(r.ecarts, ecartsVides());
  assert.equal(r.erreurs.length, 1);
  const faux2 = faux({ [CLE_REGLAGES]: JSON.stringify({ version: 2, direction: { tolerance_deg: 500 } }) });
  assert.equal(lireReglages(faux2, profil, lacs).erreurs.length, 1);

  const casse = { getItem() { throw new Error('bloqué'); }, setItem() { throw new Error('plein'); }, removeItem() { throw new Error('x'); } };
  assert.deepEqual(lireReglages(casse, profil, lacs).ecarts, ecartsVides());
  assert.equal(lireReglages(casse, profil, lacs).erreurs.length, 1);
  assert.equal(ecrireReglages(casse, ecarts), false);
  assert.equal(ecrireReglages(null, ecarts), false);
  assert.deepEqual(lireReglages(null, profil, lacs), { ecarts: ecartsVides(), erreurs: [] });
});

test('export puis import : aller-retour identique ; import invalide refusé', () => {
  const ecarts = {
    version: 2, ailes: { '7m': { vent_min_nd: 11, vent_max_nd: 18 } }, creneau: { duree_min_h: 3 }, lacs_masques: ['pareloup'],
  };
  const r = importerReglages(exporterReglages(ecarts), profil, lacs);
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.ecarts, ecarts);
  assert.ok(importerReglages('pas du json', profil, lacs).erreurs.length);
  assert.ok(importerReglages('{"version":2,"direction":{"tolerance_deg":-4}}', profil, lacs).erreurs.length);
  assert.ok(importerReglages(null, profil, lacs).erreurs.length);
  assert.ok(importerReglages('x'.repeat(30000), profil, lacs).erreurs.length);
});
