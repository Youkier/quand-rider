// Tests de openmeteo.js sur des réponses réelles enregistrées (tests/fixtures/), sans appel réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bilan, jourLocal } from '../site/src/core.js';
import {
  construireUrls, urlBalise, normaliser, normaliserCourant, normaliserHistorique, normaliserBalise,
  charger, cacheStockage, DUREES_CACHE_MS, MODELES,
} from '../site/src/openmeteo.js';
import { profil, lacs as tousLesLacs, FUSEAU, H } from './aide.mjs';

const fixture = (nom) => JSON.parse(readFileSync(new URL(`./fixtures/${nom}.json`, import.meta.url), 'utf8'));
const lacs = tousLesLacs.filter((l) => l.id === 'aydat' || l.id === 'vichy');
const courant = fixture('openmeteo-courant').reponse;
const historique = fixture('openmeteo-historique').reponse;
const courantDst = fixture('openmeteo-courant-dst').reponse;
const balise = fixture('openwindmap-balise').reponse;
const copie = (x) => JSON.parse(JSON.stringify(x));

const NOMS = ['arome_hd', 'arpege', 'icon_eu', 'icon_global', 'ecmwf_ifs', 'gfs', 'gem'];

// Instant d'essai : 9 h UTC du premier jour de la réponse (indépendant de la date d'enregistrement).
const maintenantDe = (reponse) => {
  const premier = Array.isArray(reponse) ? reponse[0] : reponse;
  return premier.hourly.time[0] * 1000 + 9 * H;
};

// ---------------------------------------------------------------- URL

test('construireUrls R1 : api forecast, 7 modèles, variables, soleil, portée du profil, nœuds, unixtime, sans timezone', () => {
  const u = new URL(construireUrls(tousLesLacs, profil).courant);
  const q = u.searchParams;
  assert.equal(u.origin + u.pathname, 'https://api.open-meteo.com/v1/forecast');
  assert.equal(q.get('latitude').split(',').length, tousLesLacs.length);
  assert.equal(q.get('longitude').split(',').length, tousLesLacs.length);
  assert.equal(q.get('wind_speed_unit'), 'kn');
  assert.equal(q.get('timeformat'), 'unixtime');
  assert.equal(q.has('timezone'), false, 'un seul décalage horaire serait appliqué à toute la réponse');
  assert.equal(q.get('daily'), 'sunrise,sunset');
  assert.equal(q.get('forecast_days'), String(profil.previsions.portee_jours), 'jamais en dur');
  assert.ok(profil.previsions.portee_jours >= 11, 'J+10 inclus');
  assert.equal(q.get('models'),
    'meteofrance_arome_france_hd,meteofrance_arpege_europe,icon_eu,icon_global,ecmwf_ifs,gfs_seamless,gem_global');
  assert.equal(q.get('hourly'),
    'wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,precipitation,cape,weather_code,pressure_msl');
});

test('construireUrls R2 : previous-runs-api, 6 modèles sans AROME, vent et direction previous_day1..7, 7 jours', () => {
  const u = new URL(construireUrls(tousLesLacs, profil).historique);
  const q = u.searchParams;
  assert.equal(u.origin + u.pathname, 'https://previous-runs-api.open-meteo.com/v1/forecast');
  assert.equal(q.get('models'), 'meteofrance_arpege_europe,icon_eu,icon_global,ecmwf_ifs,gfs_seamless,gem_global');
  assert.ok(!q.get('models').includes('arome'));
  const variables = q.get('hourly').split(',');
  assert.equal(variables.length, 14);
  for (let n = 1; n <= 7; n += 1) {
    assert.ok(variables.includes(`wind_speed_10m_previous_day${n}`));
    assert.ok(variables.includes(`wind_direction_10m_previous_day${n}`));
  }
  assert.equal(q.get('forecast_days'), '7');
  assert.equal(q.get('wind_speed_unit'), 'kn');
  assert.equal(q.get('timeformat'), 'unixtime');
  assert.equal(q.has('timezone'), false);
  assert.equal(q.has('daily'), false);
});

test('construireUrls : coordonnées dans l\'ordre des lacs, période par options', () => {
  const urls = construireUrls(lacs, profil);
  assert.equal(new URL(urls.courant).searchParams.get('latitude'), lacs.map((l) => l.coordonnees.lat).join(','));
  assert.equal(new URL(urls.historique).searchParams.get('longitude'), lacs.map((l) => l.coordonnees.lon).join(','));
  const p = construireUrls(lacs, profil, { debut: '2026-10-24', fin: '2026-10-26' });
  for (const url of [p.courant, p.historique]) {
    const q = new URL(url).searchParams;
    assert.equal(q.get('start_date'), '2026-10-24');
    assert.equal(q.has('forecast_days'), false);
  }
  const court = construireUrls(lacs, profil, { jours: 6, joursHistorique: 4 });
  assert.equal(new URL(court.courant).searchParams.get('forecast_days'), '6');
  assert.equal(new URL(court.historique).searchParams.get('forecast_days'), '4');
});

test('urlBalise', () => {
  assert.equal(urlBalise(2011), 'https://api.openwindmap.org/v1/live/2011');
});

// ---------------------------------------------------------------- normalisation du run courant

test('normaliserCourant : 7 modèles par lac, noms courts, decalage 0, epoch ms, pas de champ membre ni run', () => {
  const { series, soleil } = normaliserCourant(courant, lacs);
  assert.equal(series.length, lacs.length * 7);
  assert.deepEqual(MODELES.map((m) => m.modele), NOMS);
  for (const lac of lacs) {
    const modeles = series.filter((s) => s.lac === lac.id).map((s) => s.modele);
    assert.deepEqual(modeles, NOMS);
  }
  for (const s of series) {
    assert.equal(s.decalage, 0);
    assert.deepEqual(Object.keys(s).sort(), ['decalage', 'heures', 'lac', 'modele']);
    assert.ok(s.heures.length >= 144);
    for (const h of s.heures) {
      assert.ok(Number.isInteger(h.t) && h.t > 1.7e12, 'epoch en millisecondes');
      for (const champ of ['vent', 'dir', 'rafales', 'temp', 'pluie']) {
        assert.ok(champ in h, champ);
        assert.ok(h[champ] === null || typeof h[champ] === 'number');
      }
    }
    assert.ok(s.heures.every((h, i, a) => i === 0 || h.t - a[i - 1].t === H), 'pas horaire, sans trou');
    assert.ok(s.heures.some((h) => typeof h.vent === 'number'));
  }
  assert.deepEqual(soleil.map((s) => s.lac), lacs.map((l) => l.id));
});

test('normaliserCourant : les trous au-delà de la portée d\'un modèle restent null (jamais remplacés)', () => {
  const { series } = normaliserCourant(courant, lacs);
  const arome = series.find((s) => s.lac === 'aydat' && s.modele === 'arome_hd');
  const ecmwf = series.find((s) => s.lac === 'aydat' && s.modele === 'ecmwf_ifs');
  assert.ok(arome.heures.some((h) => h.vent === null), 'AROME s\'arrête avant la fin de la période');
  assert.ok(ecmwf.heures.every((h) => h.vent !== null), 'ECMWF couvre toute la période');
  assert.equal(arome.heures[0].vent !== null, true);
});

test('normaliserCourant : champ d\'orage vide retiré (code d\'AROME, cape de GEM), les autres gardés', () => {
  const { series } = normaliserCourant(courant, lacs);
  for (const lac of lacs) {
    const de = (m) => series.find((s) => s.lac === lac.id && s.modele === m);
    assert.ok(de('arome_hd').heures.every((h) => !('code' in h)), 'AROME : weather_code toujours null');
    assert.ok(de('arome_hd').heures.every((h) => 'cape' in h));
    // GEM : cape remplie seulement sur 24-48 h. Les heures renseignées gardent leur CAPE (un orage doit
    // bloquer) ; seule la fin vide est « non fournie ».
    const gem = de('gem').heures;
    const nb = gem.filter((h) => 'cape' in h).length;
    assert.ok(nb > 0 && nb < gem.length, 'GEM : cape gardée sur les premières heures seulement');
    const renseignees = gem.filter((h) => typeof h.cape === 'number').length;
    assert.ok(renseignees > 0, 'aucune heure renseignée perdue');
    assert.equal(typeof gem[nb - 1].cape, 'number', 'la dernière heure gardée est renseignée');
    assert.ok(gem.slice(nb).every((h) => !('cape' in h)));
    assert.ok(de('gem').heures.every((h) => 'code' in h && h.code !== null));
    for (const m of ['arpege', 'icon_eu', 'icon_global', 'ecmwf_ifs', 'gfs']) {
      assert.ok(de(m).heures.every((h) => 'cape' in h && 'code' in h), m);
    }
  }
});

test('normaliserCourant : champ d’orage retiré seulement si vide sur une fin continue ; un trou isolé le garde', () => {
  const faux = copie(courant);
  const e = faux[0].hourly;
  e.weather_code_meteofrance_arome_france_hd[5] = 3; // un code au début, vide ensuite jusqu'à la fin du vent
  e.cape_ecmwf_ifs[10] = null; // trou isolé au milieu d'une série de vent complète
  e.cape_meteofrance_arome_france_hd[4] = null; // trou isolé dans la portée d'AROME
  const { series } = normaliserCourant(faux, lacs);
  const aydat = (m) => series.find((s) => s.lac === lacs[0].id && s.modele === m);
  const ah = aydat('arome_hd').heures;
  assert.ok(ah.slice(0, 6).every((h) => 'code' in h) && ah.slice(6).every((h) => !('code' in h)), 'AROME : code retiré sur la seule fin vide');
  assert.equal(ah[5].code, 3);
  assert.ok(aydat('ecmwf_ifs').heures.every((h) => 'cape' in h), 'ECMWF : trou isolé, champ gardé');
  assert.equal(aydat('ecmwf_ifs').heures[10].cape, null, 'l’heure reste indéterminée');
  assert.ok(aydat('arome_hd').heures.every((h) => 'cape' in h), 'AROME : trou isolé de cape, champ gardé');
  assert.equal(aydat('arome_hd').heures[4].cape, null);
  assert.ok(aydat('gfs').heures.every((h) => 'cape' in h), 'les autres séries ne sont pas touchées');
  // Dernière heure du vent sans cape : fin de série vide, retirée sur cette seule heure.
  const fin = copie(courant);
  fin[0].hourly.cape_ecmwf_ifs[fin[0].hourly.cape_ecmwf_ifs.length - 1] = null;
  const hf = normaliserCourant(fin, lacs).series.find((s) => s.lac === lacs[0].id && s.modele === 'ecmwf_ifs').heures;
  assert.ok(!('cape' in hf[hf.length - 1]));
  assert.ok(hf.slice(0, -1).every((h) => 'cape' in h), 'les heures renseignées gardent leur CAPE');
});

test('normaliserCourant : cape à 0 valide (jamais traitée comme un trou)', () => {
  const faux = copie(courant);
  faux[0].hourly.cape_ecmwf_ifs.fill(0);
  const s = normaliserCourant(faux, lacs).series.find((x) => x.lac === lacs[0].id && x.modele === 'ecmwf_ifs');
  assert.ok(s.heures.every((h) => h.cape === 0));
});

test('normaliserCourant : lever et coucher par jour de Paris, 10 jours, lever avant coucher', () => {
  const { soleil } = normaliserCourant(courant, lacs);
  for (const s of soleil) {
    const jours = Object.keys(s.jours);
    assert.ok(jours.length >= 6);
    for (const [jour, v] of Object.entries(s.jours)) {
      assert.ok(v.lever < v.coucher);
      assert.equal(jourLocal(v.lever, FUSEAU), jour);
      assert.equal(jourLocal(v.coucher, FUSEAU), jour);
    }
  }
});

test('normaliserCourant : un lieu et non un tableau, nombre de lieux incohérent refusé, valeur invalide = null', () => {
  assert.equal(normaliserCourant(courant[0], [lacs[0]]).series.length, 7);
  assert.throws(() => normaliserCourant(courant, [lacs[0]]), /lieu/);
  const faux = copie(courant);
  faux[0].hourly.wind_speed_10m_icon_eu[3] = null;
  faux[0].hourly.wind_gusts_10m_icon_eu[3] = 'x';
  const h = normaliserCourant(faux, lacs).series.find((s) => s.lac === lacs[0].id && s.modele === 'icon_eu').heures[3];
  assert.equal(h.vent, null);
  assert.equal(h.rafales, null);
});

test('normaliserCourant : unité du vent autre que les nœuds refusée', () => {
  const faux = copie(courant);
  faux[0].hourly_units.wind_speed_10m_icon_eu = 'km/h';
  assert.throws(() => normaliserCourant(faux, lacs), /unité du vent/);
});

test('changement d\'heure (25-10-2026) : 25 heures le jour même, soleil du jour présent', () => {
  const { series, soleil } = normaliserCourant(courantDst, lacs);
  const arome = series.find((s) => s.lac === 'aydat' && s.modele === 'arome_hd');
  const jour = arome.heures.filter((h) => jourLocal(h.t, FUSEAU) === '2026-10-25');
  assert.equal(jour.length, 25);
  assert.ok(jour.every((h) => h.vent !== null));
  assert.equal(jourLocal(soleil[0].jours['2026-10-25'].coucher, FUSEAU), '2026-10-25');
});

// ---------------------------------------------------------------- normalisation de l'historique

test('normaliserHistorique : une série par lac, modèle et décalage brut, vent et direction seulement', () => {
  const { series } = normaliserHistorique(historique, lacs);
  assert.ok(series.every((s) => s.modele !== 'arome_hd'), 'pas d\'historique AROME');
  for (const s of series) {
    assert.deepEqual(Object.keys(s).sort(), ['decalage', 'heures', 'lac', 'modele']);
    assert.ok(Number.isInteger(s.decalage) && s.decalage >= 1 && s.decalage <= 7);
    assert.ok(s.heures.length >= 96);
    assert.deepEqual(Object.keys(s.heures[0]).sort(), ['dir', 't', 'vent']);
    assert.ok(Number.isInteger(s.heures[0].t) && s.heures[0].t > 1.7e12);
  }
  // Décalages réellement disponibles par modèle (constat du 2026-12-03) : les séries vides sont omises.
  const decalages = (lac, m) => series.filter((s) => s.lac === lac && s.modele === m).map((s) => s.decalage);
  for (const lac of lacs) {
    assert.deepEqual(decalages(lac.id, 'arpege'), [1, 2, 3]);
    assert.deepEqual(decalages(lac.id, 'icon_eu'), [1, 2, 3, 4]);
    assert.deepEqual(decalages(lac.id, 'icon_global'), [1, 2, 3, 4, 5, 6]);
    for (const m of ['ecmwf_ifs', 'gfs', 'gem']) assert.deepEqual(decalages(lac.id, m), [1, 2, 3, 4, 5, 6, 7]);
  }
});

test('normaliserHistorique : le décalage est celui de l\'API, sans correspondance jour ; la recopie est conservée telle quelle', () => {
  // Constat du 2026-12-03 : previous_dayN recopie le run courant quand T - N jours est futur.
  // openmeteo.js ne filtre rien : core.js écarte les décalages N <= k. À la fin de la période,
  // previous_day1 et le run courant (même modèle) sont donc identiques.
  const h = normaliserHistorique(historique, lacs).series.find((s) => s.lac === 'aydat' && s.modele === 'ecmwf_ifs' && s.decalage === 1);
  const c = normaliserCourant(courant, lacs).series.find((s) => s.lac === 'aydat' && s.modele === 'ecmwf_ifs');
  const parT = new Map(c.heures.map((x) => [x.t, x.vent]));
  const derniere = h.heures[h.heures.length - 1];
  assert.equal(derniere.vent, parT.get(derniere.t));
  assert.ok(h.heures.some((x) => x.vent !== parT.get(x.t)), 'mais le début diffère du run courant');
});

test('normaliserHistorique : séries sans aucune valeur omises, valeur invalide = null, unité refusée', () => {
  const faux = copie(historique);
  faux[0].hourly.wind_speed_10m_previous_day2_gem_global.fill(null);
  faux[0].hourly.wind_direction_10m_previous_day1_gfs_seamless[4] = 'x';
  const { series } = normaliserHistorique(faux, lacs);
  const de = (lac, m) => series.filter((s) => s.lac === lac && s.modele === m).map((s) => s.decalage);
  assert.deepEqual(de(lacs[0].id, 'gem'), [1, 3, 4, 5, 6, 7]);
  assert.equal(series.find((s) => s.lac === lacs[0].id && s.modele === 'gfs' && s.decalage === 1).heures[4].dir, null);
  faux[0].hourly_units.wind_speed_10m_previous_day1_gfs_seamless = 'km/h';
  assert.throws(() => normaliserHistorique(faux, lacs), /unité du vent/);
});

test('normaliser : courant et historique ensemble ; source absente ignorée', () => {
  const { series, soleil } = normaliser({ courant, historique }, lacs);
  assert.ok(series.some((s) => s.decalage === 0) && series.some((s) => s.decalage > 0));
  assert.equal(soleil.length, lacs.length);
  assert.deepEqual(normaliser({}, lacs), { series: [], soleil: [] });
  assert.ok(normaliser({ courant }, lacs).series.every((s) => s.decalage === 0));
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
  const eteinte = copie(balise);
  eteinte.data.status.state = 'off';
  assert.equal(normaliserBalise(eteinte, 'vichy'), null);
  const sans = copie(balise);
  sans.data.measurements.wind_speed_avg = null;
  assert.equal(normaliserBalise(sans, 'vichy'), null);
  assert.equal(normaliserBalise({}, 'vichy'), null);
  assert.equal(normaliserBalise(null, 'vichy'), null);
});

// ---------------------------------------------------------------- parcours complet vers core.bilan
// Le format de bilan est celui de la refonte (statuts go, probable, possible, doute, annule, aucun,
// indisponible) ; ce test suit le contrat de docs/refonte-tendances.md.

const STATUTS = ['go', 'probable', 'possible', 'doute', 'annule', 'aucun', 'indisponible'];

test('fixtures réelles -> core.bilan : aucune erreur, statuts valides, jour J évalué', () => {
  const { series, soleil } = normaliser({ courant, historique }, lacs);
  const balises = [normaliserBalise(balise, 'vichy')];
  const b = bilan({ lacs, profil, series, soleil, balises, maintenant: maintenantDe(courant) });
  assert.equal(b.lacs.length, lacs.length);
  for (const lac of b.lacs) {
    assert.ok(lac.cases.length > 0);
    for (const c of lac.cases) assert.ok(STATUTS.includes(c.statut), `${lac.id} ${c.jour} : ${c.statut}`);
    // Jour J : AROME, ARPEGE et les autres couvrent la journée, ce n'est jamais « indisponible ».
    assert.notEqual(lac.cases[0].statut, 'indisponible', `${lac.id} jour J`);
  }
});

test('fixtures -> core.bilan : jour du changement d\'heure, sans erreur', () => {
  const { series, soleil } = normaliser({ courant: courantDst }, lacs);
  const b = bilan({ lacs, profil, series, soleil, balises: [], maintenant: Date.parse('2026-10-25T06:00:00Z') });
  for (const lac of b.lacs) {
    assert.equal(lac.cases[0].jour, '2026-10-25');
    for (const c of lac.cases) assert.ok(STATUTS.includes(c.statut));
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
    return { ok: true, status: 200, json: async () => copie(r) };
  };
}
const memoire = () => {
  const m = new Map();
  return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, v); }, cles: () => [...m.keys()].sort() };
};
const URL_R1 = 'https://api.open-meteo.com/';
const URL_R2 = 'https://previous-runs-api.open-meteo.com/';
const TABLE = { [URL_R1]: courant, [URL_R2]: historique, 'https://api.openwindmap.org/': balise };
const t0 = Date.parse('2026-12-02T09:00:00Z');
const compte = (appels, debut) => appels.filter((u) => u.startsWith(debut)).length;

test('charger : tout réussit, séries des deux sources, horodatage par source, aucune erreur', async () => {
  const r = await charger({ lacs, profil, fetchFn: fetchSimule(TABLE), cache: null, maintenant: t0 });
  assert.ok(r.series.some((s) => s.decalage === 0) && r.series.some((s) => s.decalage > 0));
  assert.equal(r.series.filter((s) => s.decalage === 0).length, lacs.length * 7);
  assert.equal(r.soleil.length, lacs.length);
  assert.deepEqual(r.balises.map((b) => b.lac), ['vichy']);
  assert.deepEqual(r.meta.erreurs, []);
  assert.equal(r.meta.historiqueIndisponible, false);
  assert.deepEqual(r.meta.horodatage, { courant: t0, historique: t0, balises: t0 });
});

test('charger : un appel groupé par source, une requête de balise par lac équipé', async () => {
  const appels = [];
  await charger({ lacs, profil, fetchFn: fetchSimule(TABLE, appels), cache: null, maintenant: t0 });
  assert.equal(appels.length, 3);
  assert.equal(compte(appels, URL_R1), 1);
  assert.equal(compte(appels, URL_R2), 1);
  assert.equal(compte(appels, 'https://api.openwindmap.org/'), 1);
});

// fetch dont la réponse de l'historique attend `portail` (une promesse) : le courant arrive avant.
function fetchHistoriqueRetarde(portail) {
  const base = fetchSimule(TABLE);
  return async (url) => {
    if (url.startsWith(URL_R2)) await portail;
    return base(url);
  };
}

test('charger : surCourant reçoit la prévision courante avant l historique, le résultat final est le même', async () => {
  let ouvrir;
  const portail = new Promise((ok) => { ouvrir = ok; });
  const recus = [];
  let historiqueArrive = false;
  const promesse = charger({
    lacs, profil, fetchFn: fetchHistoriqueRetarde(portail.then(() => { historiqueArrive = true; })), cache: null, maintenant: t0,
    surCourant: (p) => recus.push({ p, historiqueArrive }),
  });
  // Laisse le courant et les balises se terminer pendant que l'historique attend.
  await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(recus.length, 1);
  assert.equal(recus[0].historiqueArrive, false);
  const partiel = recus[0].p;
  assert.ok(partiel.series.length > 0 && partiel.series.every((s) => s.decalage === 0), 'séries courantes seulement');
  assert.equal(partiel.soleil.length, lacs.length);
  assert.deepEqual(partiel.balises.map((b) => b.lac), ['vichy']);
  assert.equal(partiel.meta.historiqueEnAttente, true);
  assert.equal(partiel.meta.historiqueIndisponible, false);
  assert.equal(partiel.meta.horodatage.historique, null);
  ouvrir();
  const final = await promesse;
  const sans = await charger({ lacs, profil, fetchFn: fetchSimule(TABLE), cache: null, maintenant: t0 });
  assert.deepEqual(final, sans, 'le rappel ne change pas le résultat final');
  assert.equal(final.meta.historiqueEnAttente, undefined);
  assert.equal(recus.length, 1, 'appelé une seule fois');
});

test('charger : surCourant non appelé si l historique est déjà là, ou si le courant échoue ; une exception du rappel est sans effet', async () => {
  const cache = memoire();
  await charger({ lacs, profil, fetchFn: fetchSimule(TABLE), cache, maintenant: t0 });
  let n = 0;
  await charger({ lacs, profil, fetchFn: fetchSimule({}), cache, maintenant: t0 + 60000, surCourant: () => { n += 1; } });
  assert.equal(n, 0, 'tout vient du cache : pas de premier temps séparé');
  const sansCourant = { ...TABLE, [URL_R1]: new Error('hors ligne') };
  await charger({ lacs, profil, fetchFn: fetchSimule(sansCourant), cache: null, maintenant: t0, surCourant: () => { n += 1; } });
  assert.equal(n, 0, 'courant en échec : rien à montrer en avance');
  const r = await charger({ lacs, profil, fetchFn: fetchHistoriqueRetarde(new Promise((ok) => setTimeout(ok, 10))), cache: null, maintenant: t0,
    surCourant: () => { throw new Error('affichage raté'); } });
  assert.equal(r.meta.historiqueIndisponible, false);
  assert.ok(r.series.some((s) => s.decalage > 0));
});

test('charger : historique en échec après le premier temps, signalé dans le résultat final', async () => {
  const recus = [];
  const table = { ...TABLE, [URL_R2]: 500 };
  const base = fetchSimule(table);
  const fetchFn = async (u) => { if (u.startsWith(URL_R2)) await new Promise((ok) => setTimeout(ok, 10)); return base(u); };
  const r = await charger({ lacs, profil, fetchFn, cache: null, maintenant: t0, surCourant: (p) => recus.push(p) });
  assert.equal(recus.length, 1);
  assert.equal(recus[0].meta.historiqueEnAttente, true);
  assert.equal(r.meta.historiqueIndisponible, true);
  assert.ok(r.meta.erreurs.some((x) => x.source === 'historique'));
});

test('charger : cache à clé fixe par source, URL rangée dans l\'entrée', async () => {
  const cache = memoire();
  await charger({ lacs, profil, fetchFn: fetchSimule(TABLE), cache, maintenant: t0 });
  const id = lacs.find((l) => l.balise).balise.id;
  assert.deepEqual(cache.cles(), ['balise:' + id, 'courant', 'historique'].sort());
  const urls = construireUrls(lacs, profil);
  assert.equal(cache.get('courant').url, urls.courant);
  assert.equal(cache.get('historique').url, urls.historique);
  assert.equal(cache.get('balise:' + id).url, urlBalise(id));
  assert.equal(cache.get('courant').t, t0);
});

test('charger : le cache évite les appels, puis expire selon la source (3 h, 6 h, 10 min)', async () => {
  assert.deepEqual(DUREES_CACHE_MS, { courant: 3 * 3600000, historique: 6 * 3600000, balise: 600000 });
  const cache = memoire();
  const appels = [];
  const fetchFn = fetchSimule(TABLE, appels);
  await charger({ lacs, profil, fetchFn, cache, maintenant: t0 });
  // 5 minutes plus tard : tout vient du cache.
  const r2 = await charger({ lacs, profil, fetchFn, cache, maintenant: t0 + 5 * 60000 });
  assert.equal(appels.length, 3);
  assert.equal(r2.meta.horodatage.courant, t0, 'horodatage = instant d\'obtention des données');
  assert.equal(r2.series.filter((s) => s.decalage === 0).length, lacs.length * 7);
  // 1 h plus tard : seule la balise est périmée.
  await charger({ lacs, profil, fetchFn, cache, maintenant: t0 + 3600000 });
  assert.deepEqual(appels.slice(3).map((u) => new URL(u).host), ['api.openwindmap.org']);
  // 4 h plus tard : le courant est périmé (3 h), l'historique encore valide (6 h).
  const avant = appels.length;
  await charger({ lacs, profil, fetchFn, cache, maintenant: t0 + 4 * 3600000 });
  const apres = appels.slice(avant);
  assert.equal(compte(apres, URL_R1), 1);
  assert.equal(compte(apres, URL_R2), 0);
  // 7 h plus tard : tout est périmé.
  const avant2 = appels.length;
  await charger({ lacs, profil, fetchFn, cache, maintenant: t0 + 7 * 3600000 });
  assert.equal(compte(appels.slice(avant2), URL_R2), 1);
});

test('charger : une URL différente rend l\'entrée de cache périmée', async () => {
  const cache = memoire();
  cache.set('courant', { t: t0, url: 'https://api.open-meteo.com/v1/forecast?ancienne=1', donnees: courant });
  const appels = [];
  await charger({ lacs, profil, fetchFn: fetchSimule(TABLE, appels), cache, maintenant: t0 + 60000 });
  assert.equal(compte(appels, URL_R1), 1);
  assert.equal(cache.get('courant').url, construireUrls(lacs, profil).courant);
});

test('charger : une entrée de cache illisible est ignorée (retour au réseau)', async () => {
  const cache = memoire();
  cache.set('courant', { t: t0, url: construireUrls(lacs, profil).courant, donnees: { n: 'importe quoi' } });
  const appels = [];
  const r = await charger({ lacs, profil, fetchFn: fetchSimule(TABLE, appels), cache, maintenant: t0 + 60000 });
  assert.equal(compte(appels, URL_R1), 1);
  assert.deepEqual(r.meta.erreurs, []);
});

test('charger : purge les anciennes clés « quand-rider:http… » au démarrage, garde les autres', async () => {
  const m = new Map([
    ['quand-rider:https://api.open-meteo.com/v1/meteofrance?x=1', '{}'],
    ['quand-rider:https://ensemble-api.open-meteo.com/v1/ensemble?x=1', '{}'],
    ['quand-rider:https://api.openwindmap.org/v1/live/2011', '{}'],
    ['quand-rider.reglages', '{"version":2}'],
    ['autre:http-chose', 'x'],
  ]);
  const stockage = {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, v); },
    removeItem: (k) => { m.delete(k); },
  };
  await charger({ lacs, profil, fetchFn: fetchSimule(TABLE), cache: cacheStockage(stockage), maintenant: t0 });
  assert.deepEqual([...m.keys()].filter((k) => k.startsWith('quand-rider:http')), []);
  assert.ok(m.has('quand-rider.reglages'));
  assert.ok(m.has('autre:http-chose'));
  assert.ok(m.has('quand-rider:courant') && m.has('quand-rider:historique'));
});

test('charger : échec de l\'historique signalé à part, le courant passe, aucune tendance inventée', async () => {
  const table = { ...TABLE, [URL_R2]: 503 };
  const r = await charger({ lacs, profil, fetchFn: fetchSimule(table), cache: null, maintenant: t0 });
  assert.equal(r.meta.historiqueIndisponible, true);
  assert.deepEqual(r.meta.erreurs.map((e) => e.source), ['historique']);
  assert.match(r.meta.erreurs[0].message, /503/);
  assert.equal(r.meta.horodatage.historique, null);
  assert.equal(r.meta.horodatage.courant, t0);
  assert.ok(r.series.length > 0 && r.series.every((s) => s.decalage === 0));
});

test('charger : échec du courant signalé, l\'historique ne suffit pas à fournir des séries courantes', async () => {
  const table = { ...TABLE, [URL_R1]: new Error('hors ligne') };
  const r = await charger({ lacs, profil, fetchFn: fetchSimule(table), cache: null, maintenant: t0 });
  assert.deepEqual(r.meta.erreurs.map((e) => e.source), ['courant']);
  assert.equal(r.meta.historiqueIndisponible, false);
  assert.deepEqual(r.soleil, []);
  assert.ok(r.series.every((s) => s.decalage > 0));
});

test('charger : balise en échec (réseau coupé) signalée sans casser les prévisions', async () => {
  const table = { ...TABLE, 'https://api.openwindmap.org/': new Error('hors ligne') };
  const r = await charger({ lacs, profil, fetchFn: fetchSimule(table), cache: null, maintenant: t0 });
  assert.deepEqual(r.meta.erreurs.map((e) => e.source), ['balise:vichy']);
  assert.deepEqual(r.balises, []);
  assert.equal(r.meta.horodatage.balises, null);
  assert.equal(r.series.filter((s) => s.decalage === 0).length, lacs.length * 7);
});

test('charger : réponse inexploitable (unité) = source en erreur, jamais mise en cache', async () => {
  const faux = copie(courant);
  faux[0].hourly_units.wind_speed_10m_meteofrance_arome_france_hd = 'km/h';
  const cache = memoire();
  const r = await charger({ lacs, profil, fetchFn: fetchSimule({ ...TABLE, [URL_R1]: faux }), cache, maintenant: t0 });
  assert.deepEqual(r.meta.erreurs.map((e) => e.source), ['courant']);
  assert.equal(r.meta.horodatage.courant, null);
  assert.equal(cache.get('courant'), null, 'réponse invalide non conservée');
});

test('cacheStockage : JSON, tolère un stockage défaillant', () => {
  const m = new Map();
  const stockage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) };
  const c = cacheStockage(stockage, 'p:');
  assert.equal(c.get('x'), null);
  c.set('x', { a: 1 });
  assert.deepEqual(c.get('x'), { a: 1 });
  assert.ok(m.has('p:x'));
  const casse = { getItem() { throw new Error('refusé'); }, setItem() { throw new Error('quota'); }, key() { throw new Error('refusé'); }, get length() { throw new Error('refusé'); } };
  const c2 = cacheStockage(casse);
  assert.equal(c2.get('x'), null);
  assert.doesNotThrow(() => c2.set('x', 1));
  assert.doesNotThrow(() => c2.purger());
});
