// Tests de openmeteo.js sur des réponses réelles enregistrées (tests/fixtures/), sans appel réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bilan, jourLocal } from '../site/src/core.js';
import {
  construireUrls, urlBalise, normaliser, normaliserBalise, charger, cacheStockage, DUREES_CACHE_MS,
} from '../site/src/openmeteo.js';
import { profil, lacs as tousLesLacs, FUSEAU, H } from './aide.mjs';

const fixture = (nom) => JSON.parse(readFileSync(new URL(`./fixtures/${nom}.json`, import.meta.url), 'utf8'));
const lacs = tousLesLacs.filter((l) => l.id === 'aydat' || l.id === 'vichy');
const det = fixture('openmeteo-deterministe').reponse;
const ens = fixture('openmeteo-ensemble').reponse;
const detDst = fixture('openmeteo-deterministe-dst').reponse;
const ensDst = fixture('openmeteo-ensemble-dst').reponse;
const balise = fixture('openwindmap-balise').reponse;

// Instant d'essai : 9 h UTC du premier jour de la réponse (indépendant de la date d'enregistrement).
const maintenantDe = (reponse) => {
  const premier = Array.isArray(reponse) ? reponse[0] : reponse;
  return premier.hourly.time[0] * 1000 + 9 * H;
};

// ---------------------------------------------------------------- URL

test('construireUrls : une requête groupée par source, tous les lacs, nœuds, unixtime, sans timezone', () => {
  const { deterministe, ensemble } = construireUrls(tousLesLacs, profil);
  for (const url of [deterministe, ensemble]) {
    const q = new URL(url).searchParams;
    assert.equal(q.get('latitude').split(',').length, tousLesLacs.length);
    assert.equal(q.get('longitude').split(',').length, tousLesLacs.length);
    assert.equal(q.get('wind_speed_unit'), 'kn');
    assert.equal(q.get('timeformat'), 'unixtime');
    assert.equal(q.get('daily'), 'sunrise,sunset');
    assert.equal(q.has('timezone'), false, 'un seul décalage horaire serait appliqué à toute la réponse');
  }
  assert.equal(new URL(deterministe).origin + new URL(deterministe).pathname, 'https://api.open-meteo.com/v1/meteofrance');
  assert.equal(new URL(deterministe).searchParams.get('models'), 'meteofrance_arome_france_hd,meteofrance_arpege_europe');
  assert.equal(new URL(ensemble).origin + new URL(ensemble).pathname, 'https://ensemble-api.open-meteo.com/v1/ensemble');
  assert.equal(new URL(ensemble).searchParams.get('models'), 'ecmwf_ifs025,gfs025');
  assert.equal(new URL(ensemble).searchParams.get('hourly'), 'wind_speed_10m,wind_direction_10m,cape');
});

test('construireUrls : coordonnées dans l\'ordre des lacs, période par options', () => {
  const q = new URL(construireUrls(lacs, profil).deterministe).searchParams;
  assert.equal(q.get('latitude'), lacs.map((l) => l.coordonnees.lat).join(','));
  const p = new URL(construireUrls(lacs, profil, { debut: '2026-10-24', fin: '2026-10-26' }).ensemble).searchParams;
  assert.equal(p.get('start_date'), '2026-10-24');
  assert.equal(p.has('forecast_days'), false);
});

test('urlBalise', () => {
  assert.equal(urlBalise(2011), 'https://api.openwindmap.org/v1/live/2011');
});

// ---------------------------------------------------------------- normalisation

test('normaliser : AROME sans code, ARPEGE avec code, epoch ms, un Serie par lac et modèle', () => {
  const { series, soleil } = normaliser({ deterministe: det }, lacs);
  assert.equal(series.length, lacs.length * 2);
  for (const lac of lacs) {
    const arome = series.find((s) => s.lac === lac.id && s.modele === 'arome_hd');
    const arpege = series.find((s) => s.lac === lac.id && s.modele === 'arpege');
    assert.equal(arome.membre, null);
    assert.equal(arome.run, null);
    assert.ok(arome.heures.length >= 72);
    assert.ok(arome.heures.every((h) => !('code' in h)), 'AROME : champ code omis');
    assert.ok(arpege.heures.every((h) => 'code' in h));
    assert.ok(arpege.heures.some((h) => typeof h.code === 'number'));
    for (const h of arome.heures) {
      assert.ok(Number.isInteger(h.t) && h.t > 1.7e12, 'epoch en millisecondes');
      for (const champ of ['vent', 'rafales', 'dir', 'pluie', 'cape', 'ressenti']) {
        assert.ok(champ in h);
        assert.ok(h[champ] === null || typeof h[champ] === 'number');
      }
    }
    // Les trous au-delà de la portée d'AROME restent null (jamais remplacés).
    assert.ok(arome.heures.every((h, i, a) => i === 0 || h.t - a[i - 1].t === H));
  }
  assert.deepEqual(soleil.map((s) => s.lac), lacs.map((l) => l.id));
});

test('normaliser : lever et coucher par jour de Paris, lever avant coucher', () => {
  const { soleil } = normaliser({ deterministe: det }, lacs);
  for (const s of soleil) {
    const jours = Object.keys(s.jours);
    assert.ok(jours.length >= 3);
    for (const [jour, v] of Object.entries(s.jours)) {
      assert.ok(v.lever < v.coucher);
      assert.equal(jourLocal(v.lever, FUSEAU), jour);
      assert.equal(jourLocal(v.coucher, FUSEAU), jour);
    }
  }
});

test('normaliser : ensembles, 5 membres par modèle et par lac, contrôle = membre 0', () => {
  const { series } = normaliser({ ensemble: ens }, lacs);
  for (const lac of lacs) {
    for (const modele of ['ecmwf_ens', 'gfs_ens']) {
      const membres = series.filter((s) => s.lac === lac.id && s.modele === modele).map((s) => s.membre);
      assert.deepEqual(membres, [0, 1, 2, 3, 4]);
    }
  }
  const s = series[0];
  assert.deepEqual(Object.keys(s.heures[0]).sort(), ['cape', 'dir', 't', 'vent']);
  assert.ok(s.heures.every((h) => typeof h.vent === 'number'));
});

test('normaliser : déterministe et ensembles ensemble, le soleil du déterministe prime', () => {
  const seul = normaliser({ deterministe: det }, lacs).soleil[0];
  const { series, soleil } = normaliser({ deterministe: det, ensemble: ens }, lacs);
  assert.equal(series.length, lacs.length * (2 + 10));
  const premier = Object.keys(seul.jours)[0];
  assert.deepEqual(soleil[0].jours[premier], seul.jours[premier]);
});

test('normaliser : source absente ignorée, nombre de lieux incohérent refusé', () => {
  assert.deepEqual(normaliser({}, lacs), { series: [], soleil: [] });
  assert.throws(() => normaliser({ deterministe: det }, [lacs[0]]), /lieu/);
});

test('normaliser : un seul lieu (objet et non tableau)', () => {
  const { series } = normaliser({ deterministe: det[0] }, [lacs[0]]);
  assert.equal(series.length, 2);
});

test('normaliser : unité du vent autre que les nœuds refusée', () => {
  const faux = JSON.parse(JSON.stringify(det));
  faux[0].hourly_units.wind_speed_10m_meteofrance_arpege_europe = 'km/h';
  assert.throws(() => normaliser({ deterministe: faux }, lacs), /unité du vent/);
});

test('normaliser : null conservé, valeur invalide devient null', () => {
  const copie = JSON.parse(JSON.stringify(det));
  copie[0].hourly.wind_speed_10m_meteofrance_arpege_europe[3] = null;
  copie[0].hourly.wind_gusts_10m_meteofrance_arpege_europe[3] = 'x';
  const { series } = normaliser({ deterministe: copie }, lacs);
  const h = series.find((s) => s.lac === lacs[0].id && s.modele === 'arpege').heures[3];
  assert.equal(h.vent, null);
  assert.equal(h.rafales, null);
});

test('normaliser : AROME garde code s\'il devient fourni', () => {
  const copie = JSON.parse(JSON.stringify(det));
  copie[0].hourly.weather_code_meteofrance_arome_france_hd[5] = 3;
  const { series } = normaliser({ deterministe: copie }, lacs);
  const arome = series.find((s) => s.lac === lacs[0].id && s.modele === 'arome_hd');
  assert.ok(arome.heures.every((h) => 'code' in h));
  assert.equal(arome.heures[5].code, 3);
});

test('changement d\'heure (25-10-2026) : 25 heures le jour même, soleil du jour présent', () => {
  const { series, soleil } = normaliser({ deterministe: detDst }, lacs);
  const arome = series.find((s) => s.lac === 'aydat' && s.modele === 'arome_hd');
  assert.equal(arome.heures.filter((h) => jourLocal(h.t, FUSEAU) === '2026-10-25').length, 25);
  assert.ok(soleil[0].jours['2026-10-25']);
  assert.ok(arome.heures.filter((h) => jourLocal(h.t, FUSEAU) === '2026-10-25').every((h) => h.vent !== null));
  const v = soleil[0].jours['2026-10-25'];
  assert.equal(jourLocal(v.coucher, FUSEAU), '2026-10-25');
});

// ---------------------------------------------------------------- balise

test('normaliserBalise : km/h convertis en nœuds, date ISO en ms', () => {
  const b = normaliserBalise(balise, 'vichy');
  const m = balise.data.measurements;
  assert.equal(b.lac, 'vichy');
  assert.equal(b.t, Date.parse(m.date));
  assert.ok(Math.abs(b.vent - m.wind_speed_avg / 1.852) < 1e-9);
  assert.equal(b.dir, m.wind_heading);
});

test('normaliserBalise : station éteinte, mesure absente ou réponse vide = null', () => {
  const eteinte = JSON.parse(JSON.stringify(balise));
  eteinte.data.status.state = 'off';
  assert.equal(normaliserBalise(eteinte, 'vichy'), null);
  const sans = JSON.parse(JSON.stringify(balise));
  sans.data.measurements.wind_speed_avg = null;
  assert.equal(normaliserBalise(sans, 'vichy'), null);
  assert.equal(normaliserBalise({}, 'vichy'), null);
  assert.equal(normaliserBalise(null, 'vichy'), null);
});

// ---------------------------------------------------------------- parcours complet vers core.bilan

const STATUTS = ['go', 'probable', 'possible', 'annule', 'aucun', 'indisponible'];

test('fixtures -> core.bilan : aucune erreur, statuts valides, jour J évalué', () => {
  const { series, soleil } = normaliser({ deterministe: det, ensemble: ens }, lacs);
  const balises = [normaliserBalise(balise, 'vichy')];
  const maintenant = maintenantDe(det);
  const b = bilan({ lacs, profil, series, soleil, balises, maintenant });
  assert.equal(b.lacs.length, lacs.length);
  for (const lac of b.lacs) {
    assert.equal(lac.cases.length, profil.previsions.ensemble_portee_jours);
    for (const c of lac.cases) assert.ok(STATUTS.includes(c.statut), `${lac.id} ${c.jour} : ${c.statut}`);
    // Jour J : AROME et ARPEGE couvrent la journée, ce n'est donc jamais « indisponible ».
    assert.notEqual(lac.cases[0].statut, 'indisponible', `${lac.id} jour J`);
    assert.ok(['arome_hd', 'arpege'].includes(lac.cases[0].modele));
  }
});

test('fixtures -> core.bilan : jour du changement d\'heure, sans erreur', () => {
  const { series, soleil } = normaliser({ deterministe: detDst, ensemble: ensDst }, lacs);
  const maintenant = Date.parse('2026-10-25T06:00:00Z');
  const b = bilan({ lacs, profil, series, soleil, balises: [], maintenant });
  for (const lac of b.lacs) {
    assert.equal(lac.cases[0].jour, '2026-10-25');
    for (const c of lac.cases) assert.ok(STATUTS.includes(c.statut));
    // Ensembles tout à null : indisponibles, jamais navigables.
    assert.ok(!['possible'].includes(lac.cases[2].statut));
  }
});

// ---------------------------------------------------------------- charger

function fetchSimule(table, appels = []) {
  return async (url) => {
    appels.push(url);
    const cle = Object.keys(table).find((k) => url.startsWith(k));
    if (!cle) throw new Error('réseau coupé');
    const r = table[cle];
    if (r instanceof Error) throw r;
    if (typeof r === 'number') return { ok: false, status: r, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(r)) };
  };
}
const memoire = () => {
  const m = new Map();
  return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, v); }, taille: () => m.size };
};
const TABLE = {
  'https://api.open-meteo.com/': det,
  'https://ensemble-api.open-meteo.com/': ens,
  'https://api.openwindmap.org/': balise,
};
const t0 = Date.parse('2026-12-02T09:00:00Z');

test('charger : tout réussit, horodatage par source, aucune erreur', async () => {
  const r = await charger({ lacs, profil, fetchFn: fetchSimule(TABLE), cache: null, maintenant: t0 });
  assert.equal(r.series.length, lacs.length * 12);
  assert.equal(r.soleil.length, lacs.length);
  assert.deepEqual(r.balises.map((b) => b.lac), ['vichy']);
  assert.deepEqual(r.meta.erreurs, []);
  assert.deepEqual(r.meta.horodatage, { deterministe: t0, ensemble: t0, balises: t0 });
});

test('charger : un appel groupé par source, une requête de balise par lac équipé', async () => {
  const appels = [];
  await charger({ lacs, profil, fetchFn: fetchSimule(TABLE, appels), cache: null, maintenant: t0 });
  assert.equal(appels.length, 3);
  assert.equal(appels.filter((u) => u.includes('open-meteo.com')).length, 2);
});

test('charger : le cache évite les appels, puis expire selon la source', async () => {
  const cache = memoire();
  const appels = [];
  const fetchFn = fetchSimule(TABLE, appels);
  await charger({ lacs, profil, fetchFn, cache, maintenant: t0 });
  assert.equal(appels.length, 3);
  // 5 minutes plus tard : tout vient du cache.
  const r2 = await charger({ lacs, profil, fetchFn, cache, maintenant: t0 + 5 * 60000 });
  assert.equal(appels.length, 3);
  assert.equal(r2.meta.horodatage.deterministe, t0, 'horodatage = instant d\'obtention des données');
  assert.equal(r2.series.length, lacs.length * 12);
  // 1 h plus tard : balise périmée (10 min), modèles encore valides (3 h et 6 h).
  await charger({ lacs, profil, fetchFn, cache, maintenant: t0 + 3600000 });
  assert.equal(appels.length, 4);
  assert.ok(appels[3].includes('openwindmap'));
  // 4 h plus tard : déterministe périmé (3 h), ensemble encore valide (6 h).
  await charger({ lacs, profil, fetchFn, cache, maintenant: t0 + 4 * 3600000 });
  const apres = appels.slice(4);
  assert.ok(apres.some((u) => u.includes('api.open-meteo.com')));
  assert.ok(!apres.some((u) => u.includes('ensemble-api')));
  assert.deepEqual(DUREES_CACHE_MS, { deterministe: 3 * 3600000, ensemble: 6 * 3600000, balise: 600000 });
});

test('charger : une source en échec est signalée, les autres passent, rien n\'est inventé', async () => {
  const table = { ...TABLE, 'https://ensemble-api.open-meteo.com/': 503 };
  const r = await charger({ lacs, profil, fetchFn: fetchSimule(table), cache: null, maintenant: t0 });
  assert.deepEqual(r.meta.erreurs.map((e) => e.source), ['ensemble']);
  assert.match(r.meta.erreurs[0].message, /503/);
  assert.equal(r.meta.horodatage.ensemble, null);
  assert.ok(r.series.every((s) => s.modele === 'arome_hd' || s.modele === 'arpege'));
  assert.equal(r.series.length, lacs.length * 2);
  // Sans ensemble, un jour lointain est indisponible (pas d'estimation).
  const b = bilan({ lacs, profil, series: r.series, soleil: r.soleil, balises: r.balises, maintenant: t0 });
  assert.equal(b.lacs[0].cases[profil.previsions.ensemble_portee_jours - 1].statut, 'indisponible');
});

test('charger : balise en échec (réseau coupé) signalée sans casser les prévisions', async () => {
  const table = { ...TABLE, 'https://api.openwindmap.org/': new Error('hors ligne') };
  const r = await charger({ lacs, profil, fetchFn: fetchSimule(table), cache: null, maintenant: t0 });
  assert.deepEqual(r.meta.erreurs.map((e) => e.source), ['balise:vichy']);
  assert.deepEqual(r.balises, []);
  assert.equal(r.meta.horodatage.balises, null);
  assert.equal(r.series.length, lacs.length * 12);
});

test('charger : réponse inexploitable (unité) = source en erreur, jamais mise en cache', async () => {
  const faux = JSON.parse(JSON.stringify(det));
  faux[0].hourly_units.wind_speed_10m_meteofrance_arome_france_hd = 'km/h';
  const cache = memoire();
  const r = await charger({ lacs, profil, fetchFn: fetchSimule({ ...TABLE, 'https://api.open-meteo.com/': faux }), cache, maintenant: t0 });
  assert.deepEqual(r.meta.erreurs.map((e) => e.source), ['deterministe']);
  assert.equal(r.meta.horodatage.deterministe, null);
  assert.equal(cache.get(construireUrls(lacs, profil).deterministe), null, 'réponse invalide non conservée');
});

test('cacheStockage : JSON, tolère un stockage défaillant', () => {
  const m = new Map();
  const stockage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) };
  const c = cacheStockage(stockage, 'p:');
  assert.equal(c.get('x'), null);
  c.set('x', { a: 1 });
  assert.deepEqual(c.get('x'), { a: 1 });
  assert.ok(m.has('p:x'));
  const casse = { getItem() { throw new Error('refusé'); }, setItem() { throw new Error('quota'); } };
  const c2 = cacheStockage(casse);
  assert.equal(c2.get('x'), null);
  assert.doesNotThrow(() => c2.set('x', 1));
});
