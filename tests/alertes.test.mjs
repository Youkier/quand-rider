// Tests de alertes.js : texte de la notification d'un passage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { messageAlerte, PIED, OCTETS_MAX } from '../site/src/alertes.js';
import { ts, profil, lacs } from './aide.mjs';

const AUJ = '2099-06-10';
const J1 = '2099-06-11';
const J3 = '2099-06-13';
const URL_PAGE = 'https://exemple.test/quand-rider/';
const maintenant = ts(AUJ, 7);

/** Case de bilan : créneau de `debutH` à `finH` (vent `vent`, rafales `raf`, direction `dir`, aile `aile`). */
function cas(lac, jour, statut, { debutH = 13, finH = 17, vent = 15, raf = 19, dir = 225, aile = '7m', modele = 'arome_hd',
  baisse = null, raisons = [], sansCreneau = false, tendance = null, perdu = false } = {}) {
  const heures = [];
  for (let h = debutH; h < finH; h++) heures.push({ t: ts(jour, h), vent, rafales: raf, dir, aile });
  const creneau = sansCreneau ? null : { debut: ts(jour, debutH), fin: ts(jour, finH), duree: finH - debutH, heures };
  return { lac, jour, statut, modele, creneau, raisons, baisse, tendance: tendance && { sens: tendance }, parModele: [{ modele, perdu }] };
}
const item = (c, avant = 'aucun') => ({ lac: c.lac, jour: c.jour, statut: c.statut, avant, case: c });
const fait = (aNotifier) => messageAlerte({ aNotifier, passage: '7h30', urlPage: URL_PAGE, profil, lacs, maintenant });
const nomLac = (id) => lacs.find((l) => l.id === id).nom;

test('aucun changement : pas de notification', () => {
  assert.equal(fait([]), null);
  assert.equal(fait([{ lac: 'aydat', jour: AUJ, statut: 'aucun', avant: 'go', case: cas('aydat', AUJ, 'aucun') }]), null);
});

test('Go seul : le corps commence par le vent, sans répéter lac ni heures', () => {
  const n = fait([item(cas('aydat', AUJ, 'go', { vent: 17, raf: 22, aile: '5m' }), 'possible')]);
  assert.equal(n.titre, `Go aujourd'hui · ${nomLac('aydat')} 13 h–17 h`);
  assert.equal(n.priorite, 4);
  assert.equal(n.clic, `${URL_PAGE}?lac=aydat&jour=${AUJ}`);
  assert.match(n.message, /^17 nd SO, raf\. 22 · aile 5 m\n\n/);
  assert.doesNotMatch(n.message, /AROME HD ·/);
  assert.ok(n.message.endsWith(`${PIED} Prévision : AROME HD`));
});

test('jour : aujourd\'hui, demain avec le jour de la semaine, puis « sam. 13 »', () => {
  assert.match(fait([item(cas('aydat', J1, 'go'))]).titre, /^Go demain jeu\. · /);
  assert.match(fait([item(cas('aydat', J3, 'go'))]).titre, /^Go sam. 13 · /);
});

test('ressenti et palier : repris de core.meteoCreneau quand les séries sont fournies', () => {
  const heures = [];
  for (let h = 13; h < 17; h++) heures.push({ t: ts(AUJ, h), vent: 15, rafales: 19, dir: 225, temp: 1, pluie: 0, cape: 0 });
  const series = [{ lac: 'aydat', modele: 'arome_hd', membre: null, run: null, decalage: 0, heures }];
  const n = messageAlerte({ aNotifier: [item(cas('aydat', AUJ, 'go'))], passage: '7h30', urlPage: URL_PAGE, profil, lacs, maintenant, series });
  assert.match(n.message, /^15 nd SO, raf\. 19 · aile 7 m · ressenti [−-]?\d+ °C \((Gelé|Ça caille|Frais|Doux)\)\n/u);
  assert.doesNotMatch(fait([item(cas('aydat', AUJ, 'go'))]).message, /ressenti/);
});

test('Probable baissé par les rafales : « baissé (rafales fortes) », sans la valeur', () => {
  const c = cas('vichy', J1, 'probable', {
    raf: 33, vent: 22, aile: '5m', modele: 'arpege', baisse: { de: 'go', causes: [{ type: 'rafales', valeur: 33, seuil: 30 }] },
  });
  const n = fait([item(c)]);
  assert.equal(n.priorite, 3);
  assert.match(n.message, /^22 nd SO, raf\. 33 · aile 5 m · baissé \(rafales fortes\)\n/);
  assert.ok(n.message.endsWith('Prévision : ARPEGE'));
  const froid = fait([item(cas('vichy', J1, 'probable', { baisse: { de: 'go', causes: [{ type: 'froid', valeur: -3, seuil: 0 }] } }))]);
  assert.match(froid.message, /baissé \(froid\)/);
});

test('Doute : raison courte', () => {
  const a = fait([item(cas('bort', J1, 'doute', { tendance: 'baisse' }), 'probable')]);
  assert.equal(a.titre, `Doute demain jeu. · ${nomLac('bort')} 13 h–17 h`);
  assert.match(a.message, /^ça se dégrade\n/);
  const b = fait([item(cas('bort', J1, 'doute', { tendance: 'stable', perdu: true }), 'probable')]);
  assert.match(b.message, /^un modèle a perdu le créneau\n/);
  assert.doesNotMatch(a.message, /Prévision/);
});

test('Annulé : « plus de créneau »', () => {
  const n = fait([item(cas('naussac', J3, 'annule', { sansCreneau: true }), 'probable')]);
  assert.equal(n.titre, `Annulé sam. 13 · ${nomLac('naussac')}`);
  assert.match(n.message, /^plus de créneau\n\n/);
  assert.equal(n.priorite, 3);
});

function regroupe() {
  const ids = lacs.map((l) => l.id);
  return [
    item(cas(ids[0], J3, 'possible', { vent: 14 })),
    item(cas(ids[1], J1, 'probable', { vent: 16 })),
    item(cas(ids[2], J1, 'doute', { tendance: 'baisse' }), 'probable'),
    item(cas(ids[3], AUJ, 'probable', { vent: 19, aile: '5m' })),
    item(cas(ids[4], J3, 'annule', { sansCreneau: true }), 'possible'),
    item(cas(ids[5], J1, 'go', { vent: 18, raf: 23, aile: '5m' })),
    item(cas(ids[0], J1, 'possible', { vent: 13 })),
    item(cas(ids[1], J3, 'possible', { vent: 15, modele: 'arpege' })),
  ];
}

test('regroupé : le meilleur créneau en titre avec le décompte, l\'annulé et le doute en tête du corps', () => {
  const ids = lacs.map((l) => l.id);
  const n = fait(regroupe());
  assert.equal(n.titre, `Go demain jeu. · ${nomLac(ids[5])} 13 h–17 h (+7, dont 1 annulé, 1 en doute)`);
  assert.equal(n.priorite, 4);
  assert.equal(n.clic, `${URL_PAGE}?lac=${ids[5]}&jour=${J1}`);
  const [corps, pied] = n.message.split('\n\n');
  const lignes = corps.split('\n');
  assert.equal(lignes.length, 7);
  assert.ok(lignes[0].startsWith('Annulé '));
  assert.ok(lignes[1].startsWith('Doute '));
  assert.ok(lignes[2].startsWith('Go demain jeu.'));
  assert.equal(lignes[6], 'et 2 autres');
  assert.equal(pied, `${PIED} Prévision : AROME HD`);
});

test('titre sans créneau positif : l\'Annulé ou le Doute le plus proche', () => {
  const n = fait([item(cas('aydat', J3, 'annule', { sansCreneau: true }), 'probable'), item(cas('bort', J1, 'doute', { tendance: 'baisse' }), 'go')]);
  assert.match(n.titre, /^Doute demain jeu\. · .* \(\+1, dont 1 annulé\)$/);
});

test('à importance égale, le jour le plus proche passe devant', () => {
  const n = fait([item(cas('aydat', J3, 'probable')), item(cas('bort', J1, 'probable'))]);
  assert.equal(n.clic, `${URL_PAGE}?lac=bort&jour=${J1}`);
});

test('moins de 4 096 octets avec 30 changements, même avec des noms de spots longs', () => {
  const longs = Array.from({ length: 30 }, (_, i) => ({ id: `perso-${i}`, nom: 'Un spot personnel au nom très long '.repeat(2) + i }));
  const liste = longs.map((l, i) => item(cas(l.id, J1, 'probable', { baisse: { de: 'go', causes: [{ type: 'froid', valeur: -3, seuil: 0 }] }, debutH: 8 + (i % 3) })));
  const n = messageAlerte({ aNotifier: liste, passage: '18h', urlPage: URL_PAGE, profil, lacs: longs, maintenant });
  assert.ok(new TextEncoder().encode(n.message).length < OCTETS_MAX);
  assert.match(n.message, /et 24 autres/);
  assert.ok(n.message.includes(PIED));
});

test('donnée manquante : « indisponible », jamais inventée', () => {
  const c = cas('aydat', AUJ, 'go');
  c.creneau.heures = c.creneau.heures.map((h) => ({ ...h, rafales: null, dir: null }));
  const n = fait([item(c)]);
  assert.match(n.message, /direction indisponible/);
  assert.match(n.message, /raf\. indisponibles/);
  assert.match(fait([item({ ...cas('aydat', AUJ, 'go'), modele: null })]).message, /Prévision : modèle indisponible/);
});
