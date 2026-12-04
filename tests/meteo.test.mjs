// Tests de la météo visuelle (core.js) : ressenti, paliers de froid, ciel, météo d'un créneau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ressenti, palierFroid, cielHeure, meteoHeure, meteoCreneau } from '../site/src/core.js';
import { profil, ts, serie } from './aide.mjs';

const J = '2026-12-10';
const PL = profil.meteo.paliers_ressenti_c;
const proche = (a, b, e = 0.05) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);

test('ressenti : formule d\'Environnement Canada (valeurs de référence)', () => {
  // 0 °C, 20 km/h -> -5,2 °C (table officielle) ; V en nd = km/h / 1,852
  proche(ressenti(0, 20 / 1.852, profil), -5.2, 0.15);
  proche(ressenti(-10, 30 / 1.852, profil), -19.5, 0.2);
});

test('ressenti : hors de la formule, R = T ; données manquantes jamais estimées', () => {
  const m = profil.meteo.ressenti;
  assert.equal(ressenti(m.temp_max_c + 0.1, 20, profil), m.temp_max_c + 0.1);
  assert.notEqual(ressenti(m.temp_max_c, 20, profil), m.temp_max_c); // 10 °C : la formule s'applique
  assert.equal(ressenti(5, 4.7 / 1.852, profil), 5); // vent sous 4,8 km/h
  assert.notEqual(ressenti(5, 4.8 / 1.852, profil), 5); // 4,8 km/h : la formule s'applique
  assert.equal(ressenti(null, 10, profil), null);
  assert.equal(ressenti(undefined, 10, profil), null);
  assert.equal(ressenti(5, null, profil), null);
  assert.equal(ressenti(20, null, profil), 20); // chaud : le vent ne change rien
  assert.equal(ressenti(0, 0, profil), 0);
});

test('palierFroid : bornes 17 / 11 / 5 (ressenti arrondi), inconnu = null', () => {
  assert.equal(palierFroid(PL.doux, profil), 'doux');
  assert.equal(palierFroid(PL.doux - 0.4, profil), 'doux'); // 16,6 s'affiche 17
  assert.equal(palierFroid(PL.doux - 0.6, profil), 'frais');
  assert.equal(palierFroid(PL.frais, profil), 'frais');
  assert.equal(palierFroid(PL.frais - 0.6, profil), 'caille');
  assert.equal(palierFroid(PL.caille, profil), 'caille');
  assert.equal(palierFroid(PL.caille - 0.6, profil), 'gele');
  assert.equal(palierFroid(-12, profil), 'gele');
  assert.equal(palierFroid(null, profil), null);
  assert.equal(palierFroid(NaN, profil), null);
});

test('cielHeure : table des codes WMO', () => {
  const c = (code, pluie) => cielHeure({ code, pluie }, profil);
  for (const k of [0, 1]) assert.equal(c(k), 'clair');
  for (const k of [2, 3]) assert.equal(c(k), 'nuageux');
  for (const k of [45, 48]) assert.equal(c(k), 'brouillard');
  for (const k of [51, 53, 55, 56, 57]) assert.equal(c(k), 'bruine');
  for (const k of [61, 63, 65, 66, 67, 80, 81, 82]) assert.equal(c(k), 'pluie');
  for (const k of [71, 73, 75, 77, 85, 86]) assert.equal(c(k), 'neige');
  for (const k of profil.orage.codes_meteo_orage) assert.equal(c(k), 'orage');
  assert.equal(c(4), null); // code inconnu : pas inventé
  assert.equal(c(null), null);
  assert.equal(cielHeure({}, profil), null); // AROME : pas de code
  assert.equal(cielHeure(null, profil), null);
});

test('cielHeure : la pluie mesurée l\'emporte sur clair, nuageux, brouillard ; pas sur neige ni orage', () => {
  const { bruine, pluie } = profil.meteo.pluie_mm;
  assert.equal(cielHeure({ code: 0, pluie: bruine - 0.01 }, profil), 'clair');
  assert.equal(cielHeure({ code: 0, pluie: bruine }, profil), 'bruine');
  assert.equal(cielHeure({ code: 3, pluie: pluie - 0.01 }, profil), 'bruine');
  assert.equal(cielHeure({ code: 3, pluie }, profil), 'pluie');
  assert.equal(cielHeure({ code: 45, pluie }, profil), 'pluie');
  assert.equal(cielHeure({ code: 71, pluie: 3 }, profil), 'neige');
  assert.equal(cielHeure({ code: 95, pluie: 3 }, profil), 'orage');
  assert.equal(cielHeure({ code: 0, pluie: null }, profil), 'clair');
});

// Séries : AROME (sans code) et ARPEGE (avec code) sur 4 heures, 10 h à 13 h.
const T0 = ts(J, 10);
const heures = (f, avecCode) => [0, 1, 2, 3].map((i) => {
  const o = { t: T0 + i * 3600000, vent: 12, dir: 200, ...f(i) };
  if (avecCode === false) delete o.code;
  return o;
});
const arome = (f) => serie('x', 'arome_hd', heures(f, false));
const arpege = (f) => serie('x', 'arpege', heures(f));
const ctxM = { profil };
const FIN = T0 + 4 * 3600000;

test('meteoCreneau : températures, ressenti le plus bas, palier, cumul de pluie', () => {
  const s = [arome((i) => ({ temp: 2 + i, pluie: 0.05 * i }))];
  const m = meteoCreneau(s, 'arome_hd', T0, FIN, ctxM);
  assert.equal(m.tempMin, 2);
  assert.equal(m.tempMax, 5);
  assert.equal(m.ressentiMin, ressenti(2, 12, profil));
  assert.equal(m.palier, 'gele');
  proche(m.pluieCumul, 0.3, 1e-9);
  assert.equal(m.modele, 'arome_hd');
  assert.deepEqual(m.heuresInconnues, []);
});

test('meteoCreneau : emprunt nommé du ciel au modèle suivant qui a un code, jamais sans', () => {
  const s = [arome(() => ({ temp: 14, pluie: 0 })), arpege(() => ({ temp: 20, code: 3 }))];
  const emprunte = meteoCreneau(s, 'arome_hd', T0, FIN, ctxM);
  assert.equal(emprunte.ciel, 'nuageux');
  assert.equal(emprunte.cielModele, 'arpege');
  assert.equal(emprunte.cielEmprunte, true);
  assert.equal(emprunte.tempMax, 14, 'la température reste celle du modèle de référence');
  const accueil = meteoCreneau(s, 'arome_hd', T0, FIN, { profil, emprunterCiel: false });
  assert.equal(accueil.ciel, null);
  assert.equal(accueil.cielModele, null);
  assert.equal(accueil.cielEmprunte, false);
  const propre = meteoCreneau(s, 'arpege', T0, FIN, ctxM);
  assert.equal(propre.cielEmprunte, false);
  assert.equal(propre.cielModele, 'arpege');
  // aucun modèle n'a de code : ciel inconnu
  assert.equal(meteoCreneau([arome(() => ({ temp: 14 }))], 'arome_hd', T0, FIN, ctxM).ciel, null);
});

test('meteoCreneau : pire des heures, sauf clair / nuageux à la majorité', () => {
  const codes = (liste) => [arpege((i) => ({ temp: 14, code: liste[i] }))];
  const ciel = (liste) => meteoCreneau(codes(liste), 'arpege', T0, FIN, ctxM).ciel;
  assert.equal(ciel([0, 0, 0, 61]), 'pluie');
  assert.equal(ciel([0, 3, 51, 3]), 'bruine');
  assert.equal(ciel([0, 45, 3, 3]), 'brouillard');
  assert.equal(ciel([0, 71, 61, 3]), 'neige');
  assert.equal(ciel([0, 0, 3, 3]), 'nuageux'); // égalité : nuageux
  assert.equal(ciel([0, 1, 1, 3]), 'clair');
  assert.equal(ciel([3, 3, 2, 0]), 'nuageux');
  assert.equal(ciel([95, 0, 0, 0]), 'orage');
});

test('meteoCreneau : averse (1 ou 2 heures de pluie), pas pour toute la plage', () => {
  const m = (p) => meteoCreneau([arome((i) => ({ temp: 10, pluie: p[i] }))], 'arome_hd', T0, FIN, ctxM);
  const forte = profil.meteo.pluie_mm.pluie;
  assert.equal(m([0, 0, forte, 0]).averseVers, T0 + 2 * 3600000);
  assert.deepEqual(m([0, 0, forte, 0]).heuresPluie, [T0 + 2 * 3600000]);
  assert.equal(m([forte, forte, 0, 0]).averseVers, T0);
  assert.equal(m([forte, forte, forte, 0]).averseVers, null);
  assert.equal(m([0.2, 0.2, 0.2, 0.2]).averseVers, null); // bruine : pas une averse
  assert.deepEqual(m([0.2, 0, 0, 0]).heuresPluie, []);
  assert.equal(meteoCreneau([arome((i) => ({ temp: 10, pluie: forte }))], 'arome_hd', T0, T0 + 2 * 3600000, ctxM).averseVers, null);
});

test('meteoCreneau : heures inconnues ignorées et signalées, tout inconnu = null', () => {
  const s = [arome((i) => (i === 1 ? { temp: null, pluie: null } : { temp: 6 + i, pluie: 0 }))];
  const m = meteoCreneau(s, 'arome_hd', T0, FIN, ctxM);
  assert.deepEqual(m.heuresInconnues, [T0 + 3600000]);
  assert.equal(m.tempMin, 6);
  assert.equal(m.tempMax, 9);
  const vide = meteoCreneau([arome(() => ({ temp: null, pluie: null }))], 'arome_hd', T0, FIN, ctxM);
  assert.equal(vide.tempMin, null);
  assert.equal(vide.ressentiMin, null);
  assert.equal(vide.palier, null);
  assert.equal(vide.pluieCumul, null);
  assert.equal(vide.ciel, null);
  assert.equal(vide.heuresInconnues.length, 4);
  // modèle absent : tout inconnu, rien d'inventé
  const absent = meteoCreneau([], 'arome_hd', T0, FIN, ctxM);
  assert.equal(absent.tempMin, null);
  assert.equal(absent.heuresInconnues.length, 4);
});

test('meteoHeure : ne lit que le run courant', () => {
  const ancien = { ...arome(() => ({ temp: 99 })), decalage: 1 };
  assert.equal(meteoHeure([ancien], 'arome_hd', T0, ctxM).temp, null);
});

test('cielHeure et meteoHeure : CAPE au-dessus du seuil = orage, même sans code (AROME)', () => {
  const seuil = profil.orage.cape_seuil_j_kg;
  assert.equal(cielHeure({ cape: seuil, pluie: 0 }, profil), 'orage');
  assert.equal(cielHeure({ cape: seuil - 1, pluie: 0 }, profil), null);
  assert.equal(cielHeure({ code: 2, cape: seuil + 500, pluie: 0 }, profil), 'orage');
  const t = ts(J, 14);
  const s = serie('aydat', 'arome_hd', [{ t, vent: 15, dir: 225, temp: 8, pluie: 0, cape: seuil + 200 }]);
  const m = meteoHeure([s], 'arome_hd', t, { profil });
  assert.equal(m.ciel, 'orage');
  assert.equal(m.cielEmprunte, false);
});
