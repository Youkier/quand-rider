// Tests de texte.js : lien profond, libellés, formats d'heure et de modèle.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lienProfond, lireLienProfond, jourValide, libelleStatut, LIBELLES_STATUT, definitionStatut, formatModele,
  formatModeleCourt, formatModeleResolution, resolutionModele, descriptionModele, libelleTendance, symboleTendance, precisionStatut, formatMarge,
  formatNombre, formatValeur, formatIntervalle, formatDuree, formatHeure, formatHeureMinute,
  formatPlage, distanceJour, jourCourt, jourMoyen, jourLong, jourRelatif, formatDateHeure, formatDirection,
} from '../site/src/texte.js';
import { FUSEAU, ts } from './aide.mjs';

test('lienProfond : format stable, requête et ancre existantes retirées', () => {
  assert.equal(lienProfond('https://youkier.github.io/quand-rider/', 'bort', '2026-12-13'),
    'https://youkier.github.io/quand-rider/?lac=bort&jour=2026-12-13');
  assert.equal(lienProfond('./', 'vichy', '2026-12-13'), './?lac=vichy&jour=2026-12-13');
  assert.equal(lienProfond('https://x.test/a/?lac=aydat#haut', 'bort', '2026-12-13'),
    'https://x.test/a/?lac=bort&jour=2026-12-13');
});

test('lireLienProfond : relit ce que lienProfond écrit, refuse le reste', () => {
  const lien = lienProfond('./', 'mallet', '2026-03-29');
  assert.deepEqual(lireLienProfond(lien.slice(lien.indexOf('?'))), { lac: 'mallet', jour: '2026-03-29' });
  assert.deepEqual(lireLienProfond('?exemple=1&lac=aydat&jour=2026-12-02'), { lac: 'aydat', jour: '2026-12-02' });
  assert.equal(lireLienProfond(''), null);
  assert.equal(lireLienProfond('?lac=aydat'), null);
  assert.equal(lireLienProfond('?jour=2026-12-02'), null);
  assert.equal(lireLienProfond('?lac=aydat&jour=2026-13-02'), null);
  assert.equal(lireLienProfond('?lac=aydat&jour=2026-02-30'), null);
  assert.equal(lireLienProfond('?lac=<script>&jour=2026-12-02'), null);
  assert.equal(lireLienProfond('?lac=Aydat&jour=2026-12-02'), null);
  assert.ok(jourValide('2028-02-29'));
  assert.ok(!jourValide('2026-02-29'));
});

test('libellés de statut : tous définis (doute compris), inconnu = indisponible', () => {
  for (const st of ['go', 'probable', 'possible', 'doute', 'annule', 'aucun', 'indisponible']) {
    assert.ok(LIBELLES_STATUT[st]);
    assert.ok(definitionStatut(st).length > 5);
    assert.ok(precisionStatut(st).length > 5);
  }
  assert.equal(libelleStatut('doute'), 'Doute');
  assert.equal(libelleStatut('annule'), 'Annulé');
  assert.equal(libelleStatut('n_importe_quoi'), 'Indisponible');
  assert.equal(libelleStatut(undefined), 'Indisponible');
  assert.equal(precisionStatut('go'), 'AROME confirme');
  assert.equal(precisionStatut('doute'), 'Ça se dégrade');
});

test('tendance : libellés, flèches, jamais « haussière », inconnue = rien', () => {
  assert.equal(libelleTendance('hausse'), "s'améliore");
  assert.equal(libelleTendance('stable'), 'stable');
  assert.equal(libelleTendance('baisse'), 'se dégrade');
  assert.equal(libelleTendance(null), '');
  assert.equal(symboleTendance('hausse'), '\u2197');
  assert.equal(symboleTendance('stable'), '\u2192');
  assert.equal(symboleTendance('baisse'), '\u2198');
  assert.equal(symboleTendance(null), '');
  for (const sens of ['hausse', 'stable', 'baisse']) assert.doesNotMatch(libelleTendance(sens), /haussi/i);
});

test('7 modèles : nom, résolution, absent = « modèle indisponible »', () => {
  const attendu = {
    arome_hd: ['AROME HD', '1,5 km'], arpege: ['ARPEGE', '11 km'], icon_eu: ['ICON-EU', '6,5 km'],
    icon_global: ['ICON', '13 km'], ecmwf_ifs: ['ECMWF', '9 km'], gfs: ['GFS', '13 km'], gem: ['GEM', '15 km'],
  };
  for (const [id, [nom, res]] of Object.entries(attendu)) {
    assert.equal(formatModele(id), nom);
    assert.equal(resolutionModele(id), res);
    assert.equal(formatModeleResolution(id), `${nom} ${res}`);
  }
  assert.equal(descriptionModele('ecmwf_ifs'), 'européen, 9 km');
  assert.equal(descriptionModele('gem'), 'canadien, 15 km');
  assert.equal(descriptionModele('x'), '');
  assert.equal(formatModele('ecmwf_ens'), 'modèle indisponible');
  assert.equal(formatModele(null), 'modèle indisponible');
  assert.equal(formatModeleResolution(null), 'modèle indisponible');
  assert.equal(formatModeleCourt('arome_hd'), 'AROME');
  assert.equal(formatModeleCourt('gem'), 'GEM');
  assert.equal(formatModeleCourt(null), '');
});

test('marge : signe, virgule, manquante = n/d', () => {
  assert.equal(formatMarge(3), '+3');
  assert.equal(formatMarge(-2.2), '\u22122,2');
  assert.equal(formatMarge(0), '0');
  assert.equal(formatMarge(0.04), '0');
  assert.equal(formatMarge(null), 'n/d');
});

test('nombres : virgule française, valeur manquante = « indisponible »', () => {
  assert.equal(formatNombre(22.5, 1), '22,5');
  assert.equal(formatNombre(14.04, 0), '14');
  assert.equal(formatNombre(null), 'indisponible');
  assert.equal(formatNombre(NaN), 'indisponible');
  assert.equal(formatValeur(14.4, 'nd'), '14 nd');
  assert.equal(formatValeur(undefined, 'nd'), 'indisponible');
  assert.equal(formatIntervalle(14.2, 17.4, 'nd'), '14–17 nd');
  assert.equal(formatIntervalle(14.2, 14.4, 'nd'), '14 nd');
  assert.equal(formatIntervalle(null, 14, 'nd'), 'indisponible');
  assert.equal(formatDuree(85), '1 h 25');
  assert.equal(formatDuree(60), '1 h');
  assert.equal(formatDuree(40), '40 min');
  assert.equal(formatDuree(135), '2 h 15');
});

test('heures : « 13 h–15 h », heure de Paris, jours de 23 h et de 25 h', () => {
  const t13 = ts('2026-12-13', 13);
  assert.equal(formatHeure(t13, FUSEAU), '13 h');
  assert.equal(formatPlage(t13, ts('2026-12-13', 15), FUSEAU), '13 h–15 h');
  assert.equal(formatPlage(ts('2026-07-04', 9), ts('2026-07-04', 11), FUSEAU), '9 h–11 h');
  assert.equal(formatHeure(ts('2026-10-25', 14), FUSEAU), '14 h');
  assert.equal(formatHeure(ts('2026-03-29', 14), FUSEAU), '14 h');
  assert.equal(formatHeureMinute(Date.parse('2026-12-13T06:52:00Z'), FUSEAU), '7 h 52');
  assert.equal(formatHeureMinute(Date.parse('2026-12-13T12:00:00Z'), FUSEAU), '13 h');
  assert.equal(formatHeureMinute(Date.parse('2026-07-13T12:05:00Z'), FUSEAU), '14 h 05');
  assert.equal(formatDateHeure(Date.parse('2026-12-13T13:05:00Z'), FUSEAU), 'dim. 13 déc. à 14 h 05');
});

test('jours : libellés courts, longs et relatifs', () => {
  assert.equal(jourCourt('2026-12-12'), 'sam. 12');
  assert.equal(jourMoyen('2026-12-12'), 'sam. 12 déc.');
  assert.equal(jourLong('2026-12-12'), 'samedi 12 décembre');
  assert.equal(jourLong('2026-03-01'), 'dimanche 1er mars');
  assert.equal(jourRelatif('2026-12-02', '2026-12-02'), "aujourd'hui");
  assert.equal(jourRelatif('2026-12-03', '2026-12-02'), 'demain');
  assert.equal(jourRelatif('2026-12-05', '2026-12-02'), 'sam. 5 déc.');
});

test('direction : 16 points, ouest = O, modulo 360, manquante = « indisponible »', () => {
  assert.equal(formatDirection(0), 'N');
  assert.equal(formatDirection(360), 'N');
  assert.equal(formatDirection(225), 'SO');
  assert.equal(formatDirection(270), 'O');
  assert.equal(formatDirection(-90), 'O');
  assert.equal(formatDirection(11.25), 'NNE');
  assert.equal(formatDirection(null), 'indisponible');
});

test("distanceJour : aujourd'hui, demain, dans N jours", () => {
  assert.equal(distanceJour('2026-12-04', '2026-12-04'), "aujourd'hui");
  assert.equal(distanceJour('2026-12-05', '2026-12-04'), 'demain');
  assert.equal(distanceJour('2026-12-12', '2026-12-04'), 'dans 8 jours');
  assert.equal(distanceJour('2026-12-03', '2026-12-04'), 'hier');
  assert.equal(distanceJour('2026-12-01', '2026-12-04'), 'il y a 3 jours');
});

import { lienCarte, formatKm, resumeSpot, mesureBalise } from '../site/src/texte.js';
import { lacs as lacsDepot } from './aide.mjs';
import { lacsEffectifs } from '../site/src/core.js';

test('lienCarte : OpenStreetMap avec marqueur, refuse les coordonnées invalides', () => {
  assert.equal(lienCarte(45.66652, 2.98591), 'https://www.openstreetmap.org/?mlat=45.66652&mlon=2.98591#map=14/45.66652/2.98591');
  assert.equal(lienCarte(91, 0), null);
  assert.equal(lienCarte(0, 181), null);
  assert.equal(lienCarte('45', 3), null);
  assert.equal(lienCarte(NaN, 3), null);
});

test('formatKm et mesureBalise', () => {
  assert.equal(formatKm(4.2), '4,2 km');
  assert.equal(formatKm(4), '4 km');
  assert.equal(formatKm(10.6), '11 km');
  assert.equal(formatKm(null), 'distance inconnue');
  const t = ts('2026-12-04', 10);
  assert.equal(mesureBalise(t, t + 5 * 60000, FUSEAU), 'mesure il y a 5 min');
  assert.equal(mesureBalise(t, t + 3 * 3600000, FUSEAU), 'mesure il y a 3 h');
  assert.match(mesureBalise(t, t + 3 * 86400000, FUSEAU), /^dernière mesure le /);
  assert.equal(mesureBalise(null, t, FUSEAU), 'aucune mesure connue');
});

test('resumeSpot : secteurs, balise, route (route inconnue dite)', () => {
  const eff = lacsEffectifs(lacsDepot, [
    { id: 'perso-a', nom: 'A', lat: 45, lon: 3, secteurs: [1], balise: null, actif: true },
    { id: 'perso-b', nom: 'B', lat: 45, lon: 3, secteurs: [1, 2, 3], balise: 2011, balise_km: 4.2, balise_nom: 'V', actif: true },
  ]);
  const a = eff.find((l) => l.id === 'perso-a');
  const b = eff.find((l) => l.id === 'perso-b');
  assert.equal(resumeSpot(a, undefined), '1 direction · pas de balise · route inconnue');
  assert.equal(resumeSpot(b, 45), '3 directions · balise à 4,2 km · 45 min');
  assert.match(resumeSpot(eff.find((l) => l.id === 'vichy'), 20), /balise à 4,2 km/);
  assert.match(resumeSpot(eff.find((l) => l.id === 'bort'), 20), /pas de balise/);
});
