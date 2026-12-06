// Tests de scripts/alerts.mjs : aucun appel réseau (faux fetch sur les fixtures), aucun fichier écrit,
// aucune vraie notification. Le canal utilisé ici est une valeur d'essai, sans valeur de secret.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bilan, changements, heureLocale } from '../site/src/core.js';
import { configurationEffective, ecartsVides } from '../site/src/reglages.js';
import { messageAlerte } from '../site/src/alertes.js';
import { charger } from '../site/src/openmeteo.js';
import {
  executer, lireOptions, deduirePassage, enSilence, joursDuPassage, raisonsIncompletes, jsonTrie, corpsNtfy,
  URL_NTFY, URL_PAGE,
} from '../scripts/alerts.mjs';

const fixture = (nom) => JSON.parse(readFileSync(new URL(`./fixtures/${nom}.json`, import.meta.url), 'utf8')).reponse;
const config = (nom) => readFileSync(new URL(`../site/config/${nom}.json`, import.meta.url), 'utf8');
const courant = fixture('openmeteo-courant');
const historique = fixture('openmeteo-historique');
const balise = fixture('openwindmap-balise');

// Les fixtures couvrent deux lacs : le dépôt de l'essai n'en déclare que deux.
const LACS_ESSAI = JSON.stringify({ lacs: JSON.parse(config('lakes')).lacs.filter((l) => ['aydat', 'vichy'].includes(l.id)) });
const PROFIL = config('profile');
const TOPIC = 'essai-canal-sans-valeur-0123456789';
const MAINTENANT = courant[0].hourly.time[0] * 1000 + 9 * 3600000; // 9 h UTC du premier jour = 10 h à Paris
const ETAT = 'etat-essai.json';

// Heures calmes en décembre : tous les statuts sont « aucun ». Pour avoir un changement, on force
// « possible » sur Aydat, au jour d'indice `jour` du bilan ; changements et messageAlerte restent les vrais.
function depsReelles(forcer = null) {
  return {
    configurationEffective, ecartsVides, changements, heureLocale, messageAlerte, charger,
    bilan: (entree) => {
      const b = bilan(entree);
      if (forcer !== null) b.lacs.find((l) => l.id === 'aydat').cases[forcer].statut = 'possible';
      return b;
    },
  };
}

function reponse(corps, statut = 200) {
  return { ok: statut >= 200 && statut < 300, status: statut, json: async () => JSON.parse(JSON.stringify(corps)) };
}

/** Faux fetch : Open-Meteo et balise sur les fixtures, ntfy enregistré. `pannes` = préfixes d'URL en échec. */
function monde({ pannes = {}, statutNtfy = 200, fichiers = {} } = {}) {
  const appels = [];
  const posts = [];
  const ecrits = {};
  const fetchFn = async (url, opts = {}) => {
    appels.push(url);
    if (url === URL_NTFY) {
      posts.push({ url, opts });
      return { ok: statutNtfy < 300, status: statutNtfy, body: null, json: async () => ({ topic: TOPIC, id: 'x' }) };
    }
    const panne = Object.keys(pannes).find((p) => url.startsWith(p));
    if (panne) return reponse({}, pannes[panne]);
    if (url.startsWith('https://api.open-meteo.com/')) return reponse(courant);
    if (url.startsWith('https://previous-runs-api.open-meteo.com/')) return reponse(historique);
    if (url.startsWith('https://api.openwindmap.org/')) return reponse(balise);
    throw new Error('réseau coupé');
  };
  const lireFichier = (chemin) => {
    if (chemin.endsWith('profile.json')) return PROFIL;
    if (chemin.endsWith('lakes.json')) return LACS_ESSAI;
    return chemin in ecrits ? ecrits[chemin] : (fichiers[chemin] ?? null);
  };
  const ecrireFichier = (chemin, texte) => { ecrits[chemin] = texte; };
  return { fetchFn, lireFichier, ecrireFichier, appels, posts, ecrits };
}

async function lancer(m, { argv = [], env = {}, forcer = null, maintenant = MAINTENANT } = {}) {
  const lignes = [];
  const code = await executer({
    argv: [`--etat=${ETAT}`, ...argv], env, fetchFn: m.fetchFn, lireFichier: m.lireFichier, ecrireFichier: m.ecrireFichier,
    maintenant, journal: (l) => lignes.push(l), deps: depsReelles(forcer),
  });
  return { code, sortie: lignes.join('\n') };
}

// ---------------------------------------------------------------- fonctions pures

test('lireOptions : valeurs valides, options inconnues et valeurs absurdes refusées', () => {
  const ok = lireOptions(['--passage=18h', '--etat=a.json', '--envoyer', '--ecrire-etat', '--maintenant=2026-12-05T17:00:00Z']).options;
  assert.deepEqual(ok, { passage: '18h', etat: 'a.json', envoyer: true, ecrireEtat: true, maintenant: Date.parse('2026-12-05T17:00:00Z') });
  for (const mauvais of [['--passage=midi'], ['--passage'], ['--envoyer=oui'], ['--inconnu'], ['envoyer'], ['--maintenant=hier'], ['--etat=']]) {
    assert.ok(lireOptions(mauvais).erreur, mauvais.join(' '));
  }
});

test('deduirePassage : avant 13 h à Paris = 7h30, ensuite 18h (heure d\'été comprise)', () => {
  assert.equal(deduirePassage(Date.parse('2026-12-05T06:00:00Z'), heureLocale, 'Europe/Paris'), '7h30');
  assert.equal(deduirePassage(Date.parse('2026-12-05T11:59:00Z'), heureLocale, 'Europe/Paris'), '7h30'); // 12 h 59
  assert.equal(deduirePassage(Date.parse('2026-12-05T12:00:00Z'), heureLocale, 'Europe/Paris'), '18h'); // 13 h
  assert.equal(deduirePassage(Date.parse('2026-07-05T10:59:00Z'), heureLocale, 'Europe/Paris'), '7h30'); // 12 h 59 en été
  assert.equal(deduirePassage(Date.parse('2026-07-05T11:00:00Z'), heureLocale, 'Europe/Paris'), '18h');
});

test('joursDuPassage : J pour 7h30, tous les jours pour 18h', () => {
  const jours = ['a', 'b', 'c'];
  assert.deepEqual(joursDuPassage('7h30', jours), ['a']);
  assert.deepEqual(joursDuPassage('18h', jours), jours);
});

test('raisonsIncompletes : courant, historique, modèles ; une panne de balise ne compte pas', () => {
  const sain = { series: [1], meta: { erreurs: [], historiqueIndisponible: false, modelesIndisponibles: [] } };
  assert.deepEqual(raisonsIncompletes(sain), []);
  const balises = { series: [1], meta: { erreurs: [{ source: 'balise:vichy', message: 'HTTP 500' }], modelesIndisponibles: [] } };
  assert.deepEqual(raisonsIncompletes(balises), []);
  assert.equal(raisonsIncompletes({ series: [1], meta: { erreurs: [{ source: 'courant', message: 'HTTP 500' }] } }).length, 1);
  assert.equal(raisonsIncompletes({ series: [1], meta: { erreurs: [{ source: 'courant:aydat', message: 'x' }] } }).length, 1);
  assert.equal(raisonsIncompletes({ series: [1], meta: { historiqueIndisponible: true, erreurs: [] } }).length, 1);
  assert.equal(raisonsIncompletes({ series: [1], meta: { modelesIndisponibles: [{ source: 'courant', lac: 'aydat', modele: 'arome_hd' }] } }).length, 1);
  assert.ok(raisonsIncompletes({ series: [], meta: {} }).length >= 1);
});

test('jsonTrie : clés triées à tous les niveaux, fin de ligne', () => {
  assert.equal(jsonTrie({ b: 1, a: { d: 1, c: [{ z: 1, y: 2 }] } }), '{\n  "a": {\n    "c": [\n      {\n        "y": 2,\n        "z": 1\n      }\n    ],\n    "d": 1\n  },\n  "b": 1\n}\n');
});

test('corpsNtfy : champs documentés de « Publish as JSON »', () => {
  const corps = JSON.parse(corpsNtfy(TOPIC, { titre: 'T é', message: 'M', priorite: 4, clic: 'https://x/' }));
  assert.deepEqual(corps, { topic: TOPIC, title: 'T é', message: 'M', priority: 4, click: 'https://x/' });
});

// ---------------------------------------------------------------- exécution

test('à blanc : affiche titre, message, priorité, clic ; aucun POST, état non écrit', async () => {
  const m = monde();
  const { code, sortie } = await lancer(m, { argv: ['--passage=18h'], forcer: 1 });
  assert.equal(code, 0);
  assert.equal(m.posts.length, 0);
  assert.deepEqual(m.ecrits, {});
  assert.match(sortie, /Titre : /);
  assert.match(sortie, /Priorité : 3/);
  assert.match(sortie, new RegExp(`Clic : ${URL_PAGE.replace(/[.]/g, '\\.')}\\?lac=aydat&jour=`));
  assert.match(sortie, /Aide à la décision/);
  assert.match(sortie, /À blanc/);
  assert.equal(m.appels.some((u) => u.startsWith('https://ntfy.sh')), false);
});

test('à blanc avec --ecrire-etat : l\'état est écrit sans aucun envoi', async () => {
  const m = monde();
  const { code } = await lancer(m, { argv: ['--passage=18h', '--ecrire-etat'], forcer: 1 });
  assert.equal(code, 0);
  assert.equal(m.posts.length, 0);
  assert.ok(m.ecrits[ETAT]);
});

test('sans --passage : 10 h à Paris = 7h30, seul le jour J est examiné (un changement à J+1 attend 18 h)', async () => {
  const m = monde();
  const { code, sortie } = await lancer(m, { forcer: 1 });
  assert.equal(code, 0);
  assert.match(sortie, /Passage 7h30 : 1 jour\(s\) examiné\(s\), 0 changement/);
  assert.match(sortie, /Rien à envoyer/);
});

test('envoi : POST JSON sur la racine de ntfy, topic dans le corps seulement, absent du journal et de l\'état', async () => {
  const m = monde();
  const { code, sortie } = await lancer(m, { argv: ['--passage=18h', '--envoyer'], env: { NTFY_TOPIC: TOPIC }, forcer: 1 });
  assert.equal(code, 0);
  assert.equal(m.posts.length, 1);
  const { url, opts } = m.posts[0];
  assert.equal(url, 'https://ntfy.sh/');
  assert.equal(url.includes(TOPIC), false);
  assert.equal(opts.method, 'POST');
  assert.equal(opts.headers['Content-Type'], 'application/json');
  assert.ok(opts.signal, 'timeout');
  const corps = JSON.parse(opts.body);
  assert.deepEqual(Object.keys(corps).sort(), ['click', 'message', 'priority', 'title', 'topic']);
  assert.equal(corps.topic, TOPIC);
  assert.equal(corps.priority, 3);
  assert.ok(Buffer.byteLength(corps.message, 'utf8') < 4096);
  assert.match(corps.click, /^https:\/\/youkier\.github\.io\/quand-rider\/\?lac=aydat&jour=/);
  assert.equal(sortie.includes(TOPIC), false);
  assert.match(sortie, /ntfy : HTTP 200/);
  assert.equal(m.ecrits[ETAT].includes(TOPIC), false);
  assert.ok(m.ecrits[ETAT].endsWith('\n'));
  assert.equal(m.appels.filter((u) => u.includes(TOPIC)).length, 0);
});

test('envoi : même un message qui contiendrait le canal ne le laisse pas passer dans le journal', async () => {
  const m = monde();
  const lignes = [];
  await executer({
    argv: [`--etat=${ETAT}`, '--passage=18h', '--envoyer'], env: { NTFY_TOPIC: TOPIC }, fetchFn: m.fetchFn,
    lireFichier: m.lireFichier, ecrireFichier: m.ecrireFichier, maintenant: MAINTENANT, journal: (l) => lignes.push(l),
    deps: { ...depsReelles(1), messageAlerte: () => ({ titre: `t ${TOPIC}`, message: `m ${TOPIC}`, priorite: 3, clic: 'https://x/' }) },
  });
  assert.equal(lignes.join('\n').includes(TOPIC), false);
  assert.match(lignes.join('\n'), /\*\*\*/);
});

test('deuxième passage avec l\'état écrit : rien à envoyer, aucun POST', async () => {
  const m = monde();
  const argv = ['--passage=18h', '--envoyer'];
  const env = { NTFY_TOPIC: TOPIC };
  assert.equal((await lancer(m, { argv, env, forcer: 1 })).code, 0);
  assert.equal(m.posts.length, 1);
  const { code, sortie } = await lancer(m, { argv, env, forcer: 1 });
  assert.equal(code, 0);
  assert.equal(m.posts.length, 1, 'pas de second envoi');
  assert.match(sortie, /Rien à envoyer/);
});

test('panne de l\'historique (R2) : ni envoi ni état, code 1, raison claire', async () => {
  const m = monde({ pannes: { 'https://previous-runs-api.open-meteo.com/': 500 } });
  const { code, sortie } = await lancer(m, { argv: ['--passage=18h', '--envoyer'], env: { NTFY_TOPIC: TOPIC }, forcer: 1 });
  assert.equal(code, 1);
  assert.equal(m.posts.length, 0);
  assert.deepEqual(m.ecrits, {});
  assert.match(sortie, /données incomplètes/);
  assert.match(sortie, /historique/);
  assert.equal(sortie.includes(TOPIC), false);
});

test('panne du courant (R1) : ni envoi ni état, code 1', async () => {
  const m = monde({ pannes: { 'https://api.open-meteo.com/': 500 } });
  const { code } = await lancer(m, { argv: ['--passage=18h', '--envoyer'], env: { NTFY_TOPIC: TOPIC }, forcer: 1 });
  assert.equal(code, 1);
  assert.equal(m.posts.length, 0);
  assert.deepEqual(m.ecrits, {});
});

test('panne de balise : seulement journalisée, le passage continue', async () => {
  const m = monde({ pannes: { 'https://api.openwindmap.org/': 500 } });
  const { code, sortie } = await lancer(m, { argv: ['--passage=18h'], forcer: 1 });
  assert.equal(code, 0);
  assert.match(sortie, /Balise indisponible/);
  assert.match(sortie, /Titre : /);
});

test('NTFY_TOPIC manquant ou trop court avec --envoyer : code 1, aucun appel, valeur jamais affichée', async () => {
  for (const env of [{}, { NTFY_TOPIC: '' }, { NTFY_TOPIC: 'court-secret' }]) {
    const m = monde();
    const { code, sortie } = await lancer(m, { argv: ['--passage=18h', '--envoyer'], env, forcer: 1 });
    assert.equal(code, 1);
    assert.equal(m.appels.length, 0);
    assert.deepEqual(m.ecrits, {});
    assert.match(sortie, /NTFY_TOPIC/);
    assert.equal(sortie.includes('court-secret'), false);
  }
});

test('ntfy répond 500 : code 1, état non écrit, canal absent du journal', async () => {
  const m = monde({ statutNtfy: 500 });
  const { code, sortie } = await lancer(m, { argv: ['--passage=18h', '--envoyer'], env: { NTFY_TOPIC: TOPIC }, forcer: 1 });
  assert.equal(code, 1);
  assert.equal(m.posts.length, 1);
  assert.deepEqual(m.ecrits, {});
  assert.match(sortie, /HTTP 500/);
  assert.equal(sortie.includes(TOPIC), false);
});

test('ntfy injoignable : code 1, état non écrit, rien du canal dans le journal', async () => {
  const m = monde();
  const base = m.fetchFn;
  m.fetchFn = async (url, opts) => { if (url === URL_NTFY) throw new TypeError(`fetch failed ${TOPIC}`); return base(url, opts); };
  const { code, sortie } = await lancer(m, { argv: ['--passage=18h', '--envoyer'], env: { NTFY_TOPIC: TOPIC }, forcer: 1 });
  assert.equal(code, 1);
  assert.deepEqual(m.ecrits, {});
  assert.equal(sortie.includes(TOPIC), false);
});

test('--envoyer sans changement : pas de POST, l\'état est écrit', async () => {
  const m = monde();
  const { code } = await lancer(m, { argv: ['--passage=18h', '--envoyer'], env: { NTFY_TOPIC: TOPIC } });
  assert.equal(code, 0);
  assert.equal(m.posts.length, 0);
  assert.ok(m.ecrits[ETAT]);
});

test('état illisible : code 1, rien n\'est écrasé', async () => {
  const m = monde({ fichiers: { [ETAT]: '{ pas du json' } });
  const { code } = await lancer(m, { argv: ['--passage=18h', '--envoyer'], env: { NTFY_TOPIC: TOPIC }, forcer: 1 });
  assert.equal(code, 1);
  assert.equal(m.posts.length, 0);
  assert.deepEqual(m.ecrits, {});
});

test('mauvais usage : code 2, aucun appel', async () => {
  const m = monde();
  const { code, sortie } = await lancer(m, { argv: ['--passage=midi'] });
  assert.equal(code, 2);
  assert.equal(m.appels.length, 0);
  assert.match(sortie, /--passage/);
  assert.equal((await lancer(m, { argv: ['--nimporte'] })).code, 2);
});

test('--maintenant surcharge l\'horloge : 17 h UTC un jour d\'hiver = 18h', async () => {
  const m = monde();
  const { sortie } = await lancer(m, { argv: [`--maintenant=${new Date(MAINTENANT + 8 * 3600000).toISOString()}`] });
  assert.match(sortie, /Passage 18h/);
});

test('enSilence : 21 h – 9 h à Paris (été compris), réglage absent = jamais', () => {
  const p = { fuseau: 'Europe/Paris', alertes: { silence_debut_h: 21, silence_fin_h: 9 } };
  assert.equal(enSilence(Date.parse('2026-12-05T22:55:00Z'), heureLocale, p), true); // 23 h 55
  assert.equal(enSilence(Date.parse('2026-12-06T07:59:00Z'), heureLocale, p), true); // 8 h 59
  assert.equal(enSilence(Date.parse('2026-12-06T08:00:00Z'), heureLocale, p), false); // 9 h
  assert.equal(enSilence(Date.parse('2026-12-05T19:59:00Z'), heureLocale, p), false); // 20 h 59
  assert.equal(enSilence(Date.parse('2026-07-05T19:00:00Z'), heureLocale, p), true); // 21 h en été
  assert.equal(enSilence(Date.parse('2026-12-05T22:55:00Z'), heureLocale, { fuseau: 'Europe/Paris' }), false);
});

test('passage planifié en retard (23 h 55) : heures de silence, ni envoi ni écriture ; --passage passe outre', async () => {
  const tard = MAINTENANT + 14 * 3600000; // 10 h + 14 h = minuit à Paris
  const m = monde();
  const { code, sortie } = await lancer(m, { argv: ['--envoyer'], env: { NTFY_TOPIC: TOPIC }, forcer: 1, maintenant: tard });
  assert.equal(code, 0);
  assert.match(sortie, /Heures de silence/);
  assert.equal(m.posts.length, 0);
  assert.equal(ETAT in m.ecrits, false);
  const m2 = monde();
  const manuel = await lancer(m2, { argv: ['--passage=18h', '--envoyer'], env: { NTFY_TOPIC: TOPIC }, forcer: 1, maintenant: tard });
  assert.equal(manuel.code, 0);
  assert.equal(m2.posts.length, 1);
});
