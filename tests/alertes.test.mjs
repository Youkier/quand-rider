// Tests de alertes.js : texte court de la notification d'un passage (jours seulement, un statut par jour).
import test from 'node:test';
import assert from 'node:assert/strict';
import { messageAlerte, PIED } from '../site/src/alertes.js';
import { ts, profil, lacs } from './aide.mjs';

const AUJ = '2099-06-10';
const J1 = '2099-06-11';
const J3 = '2099-06-13';
const J4 = '2099-06-14';
const URL_PAGE = 'https://exemple.test/quand-rider/';
const maintenant = ts(AUJ, 7);

/** Case de bilan minimale : créneau de 13 h à 17 h (ou aucun). */
function cas(lac, jour, statut, { modele = 'arome_hd', sansCreneau = false } = {}) {
  const creneau = sansCreneau ? null : { debut: ts(jour, 13), fin: ts(jour, 17), duree: 4, heures: [] };
  return { lac, jour, statut, modele, creneau, raisons: [], baisse: null, tendance: null, parModele: [] };
}
const item = (c, avant = 'aucun') => ({ lac: c.lac, jour: c.jour, statut: c.statut, avant, case: c });
const fait = (aNotifier) => messageAlerte({ aNotifier, passage: '7h30', urlPage: URL_PAGE, profil, lacs, maintenant });

test('aucun changement : pas de notification', () => {
  assert.equal(fait([]), null);
  assert.equal(fait([{ lac: 'aydat', jour: AUJ, statut: 'aucun', avant: 'go', case: cas('aydat', AUJ, 'aucun') }]), null);
});

test('un seul créneau : titre « Go : aujourd\'hui », message = pied, lien vers son détail', () => {
  const n = fait([item(cas('aydat', AUJ, 'go'), 'possible')]);
  assert.equal(n.titre, "Go : aujourd'hui");
  assert.equal(n.message, `${PIED} Prévision : AROME HD`);
  assert.equal(n.priorite, 4);
  assert.equal(n.clic, `${URL_PAGE}?lac=aydat&jour=${AUJ}`);
});

test('jours : aujourd\'hui, demain avec le jour de la semaine, puis « sam. 13 », triés', () => {
  const n = fait([item(cas('aydat', J3, 'possible')), item(cas('bort', AUJ, 'possible')), item(cas('aydat', J1, 'possible'))]);
  assert.equal(n.titre, "Possible : aujourd'hui, demain jeu., sam. 13");
  assert.equal(n.priorite, 3);
  assert.equal(n.clic, URL_PAGE);
});

test('un statut par jour : le meilleur des lacs ; une ligne par statut, du meilleur au moins bon', () => {
  const ids = lacs.map((l) => l.id);
  const n = fait([
    item(cas(ids[0], J3, 'possible')),
    item(cas(ids[1], J1, 'probable')),
    item(cas(ids[2], J1, 'doute'), 'probable'),
    item(cas(ids[3], J1, 'go', { modele: 'arpege' })),
    item(cas(ids[4], J4, 'annule', { sansCreneau: true }), 'possible'),
    item(cas(ids[5], AUJ, 'doute'), 'go'),
    item(cas(ids[0], J3, 'annule', { sansCreneau: true }), 'possible'),
  ]);
  assert.equal(n.titre, 'Go : demain jeu.');
  assert.equal(n.message, [
    'Possible : sam. 13',
    "Doute : aujourd'hui",
    'Annulé : dim. 14',
    `${PIED} Prévision : AROME HD, ARPEGE`,
  ].join('\n'));
  assert.equal(n.priorite, 4);
  assert.equal(n.clic, URL_PAGE);
});

test('sans créneau positif : pas de modèle, le titre est le Doute ou l\'Annulé', () => {
  const n = fait([item(cas('aydat', J3, 'annule', { sansCreneau: true }), 'probable'), item(cas('bort', J1, 'doute'), 'go')]);
  assert.equal(n.titre, 'Doute : demain jeu.');
  assert.equal(n.message, `Annulé : sam. 13\n${PIED}`);
});

test('modèle inconnu : « modèle indisponible », jamais inventé', () => {
  assert.match(fait([item({ ...cas('aydat', AUJ, 'go'), modele: null })]).message, /Prévision : modèle indisponible/);
});

test('court même avec 30 changements', () => {
  const longs = Array.from({ length: 30 }, (_, i) => ({ id: `perso-${i}`, nom: `Spot ${i}` }));
  const jours = ['2099-06-10', '2099-06-11', '2099-06-12', '2099-06-13', '2099-06-14', '2099-06-15'];
  const liste = longs.map((l, i) => item(cas(l.id, jours[i % 6], 'probable')));
  const n = messageAlerte({ aNotifier: liste, passage: '18h', urlPage: URL_PAGE, profil, lacs: longs, maintenant });
  assert.equal(n.titre.split(', ').length, 6);
  assert.equal(n.message, `${PIED} Prévision : AROME HD`);
});

test("bilan complet : un lac encore en Go masque l'Annulé d'un autre lac le même jour", () => {
  const bilan = { lacs: [
    { id: 'aydat', cases: [cas('aydat', J1, 'annule', { sansCreneau: true })] },
    { id: 'naussac', cases: [cas('naussac', J1, 'go', { modele: 'arpege' }), cas('naussac', J3, 'aucun')] },
  ] };
  const n = messageAlerte({ aNotifier: [item(cas('aydat', J1, 'annule', { sansCreneau: true }), 'go')], passage: '18h', urlPage: URL_PAGE, profil, lacs, maintenant, bilan });
  assert.equal(n.titre, 'Go : demain jeu.');
  assert.equal(n.message, `${PIED} Prévision : ARPEGE`);
  // Sans autre lac positif, l'Annulé reste.
  const seul = messageAlerte({ aNotifier: [item(cas('aydat', J1, 'annule', { sansCreneau: true }), 'go')], passage: '18h', urlPage: URL_PAGE, profil, lacs, maintenant,
    bilan: { lacs: [{ id: 'aydat', cases: [cas('aydat', J1, 'annule', { sansCreneau: true })] }] } });
  assert.equal(seul.titre, 'Annulé : demain jeu.');
});
