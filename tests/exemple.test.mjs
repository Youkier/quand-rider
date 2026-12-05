// Les copies du mode exemple (site/exemple/) doivent rester identiques aux fixtures de tests/fixtures/,
// et le scénario fictif (?exemple=2) doit montrer tous les statuts voulus.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { bilan } from '../site/src/core.js';
import { chargerExemple, MAINTENANT_EXEMPLE } from '../site/src/exemple.js';
import { profil, lacs } from './aide.mjs';

const FICHIERS = ['openmeteo-courant', 'openmeteo-historique', 'openwindmap-balise'];

test('site/exemple/ = copies exactes de tests/fixtures/, sans reste d\'ensembles', () => {
  for (const f of FICHIERS) {
    const a = readFileSync(new URL(`../site/exemple/${f}.json`, import.meta.url), 'utf8');
    const b = readFileSync(new URL(`./fixtures/${f}.json`, import.meta.url), 'utf8');
    assert.equal(a, b, f);
  }
  for (const f of ['openmeteo-ensemble', 'openmeteo-deterministe']) {
    assert.equal(existsSync(new URL(`../site/exemple/${f}.json`, import.meta.url)), false, f);
  }
});

async function charger(mode) {
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () => JSON.parse(readFileSync(new URL(`./fixtures/${String(url).replace('exemple/', '')}`, import.meta.url), 'utf8')),
  });
  const d = await chargerExemple(mode, lacs, profil);
  return { d, b: bilan({ lacs: d.lacs, profil, series: d.series, soleil: d.soleil, balises: d.balises, maintenant: MAINTENANT_EXEMPLE }) };
}

test('?exemple=1 : données réelles, deux lacs, 11 jours, aucune erreur', async () => {
  const { d, b } = await charger('1');
  assert.deepEqual(d.lacs.map((l) => l.id), ['aydat', 'vichy']);
  assert.equal(b.jours.length, 11);
  assert.equal(d.meta.historiqueIndisponible, false);
  for (const l of b.lacs) assert.equal(l.cases.length, 11);
});

test('?exemple=2 : Go, Probable avec ↗, Possible sans flèche à J+7 ou plus, Doute ↘ et Annulé', async () => {
  const { b } = await charger('2');
  assert.equal(b.lacs.length, 6);
  const cases = b.lacs.flatMap((l) => l.cases);
  const k = (c) => b.jours.indexOf(c.jour);
  const go = cases.find((c) => c.statut === 'go');
  assert.ok(go && k(go) === 0);
  assert.ok(go.parModele.find((m) => m.modele === 'arome_hd').creneau, 'AROME confirme');
  assert.ok(cases.some((c) => c.statut === 'probable' && c.tendance.sens === 'hausse'));
  assert.ok(cases.some((c) => c.statut === 'possible' && c.tendance.sens === null && k(c) >= 7));
  assert.ok(cases.some((c) => c.statut === 'doute' && c.tendance.sens === 'baisse'));
  assert.ok(cases.some((c) => c.statut === 'annule'));
  // Les marges varient d'un run à l'autre (la grille des modèles est parlante).
  const probable = cases.find((c) => c.statut === 'probable' && c.tendance.sens === 'hausse');
  const m = probable.parModele.find((x) => x.modele === 'ecmwf_ifs').marges;
  assert.ok(m[0] > m[1] && m[1] > m[2]);
});

test('?exemple=2 : une baisse de statut par les rafales et une par le froid', async () => {
  const { b } = await charger('2');
  const baisses = b.lacs.flatMap((l) => l.cases).filter((c) => c.baisse);
  assert.ok(baisses.some((c) => c.baisse.causes.some((x) => x.type === 'rafales')), 'rafales');
  assert.ok(baisses.some((c) => c.baisse.causes.some((x) => x.type === 'froid')), 'froid');
  for (const c of baisses) assert.ok(['probable', 'possible'].includes(c.statut));
});
