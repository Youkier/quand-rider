// Tests de reglages.js : écarts en localStorage, validation, import et export.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLE_REGLAGES, VERSION_REGLAGES, ecartsVides, sansEcart, validerEcarts, construireProfil, configurationEffective, lacsVisibles,
  ecartsDepuisSaisie, lireReglages, ecrireReglages, exporterReglages, importerReglages,
  validerSpotPerso, validerSpots, nouvelIdPerso, definirActif, definirActifTous, enregistrerSpot, supprimerSpot,
  NOM_SPOT_MAX, SPOTS_MAX,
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
  assert.deepEqual(lacsVisibles(construireLacs(lacs, ecarts)).map((l) => l.id).sort(), ['aydat', 'bort', 'mallet', 'vichy']);
});

test('validation : valeurs absurdes et champs inconnus refusés', () => {
  const faute = (brut) => validerEcarts(brut, profil, lacs).erreurs.length > 0;
  assert.ok(faute(null));
  assert.ok(faute([]));
  assert.ok(faute({}));
  assert.ok(faute({ version: 5 }));
  assert.ok(faute({ version: 4, lacs_masques: ['bort'] }), 'v4 : plus de lacs masqués');
  assert.ok(faute({ version: 4, secteurs: { aydat: [1] } }), 'v4 : plus de secteurs à part');
  assert.ok(faute({ version: 2, truc: 1 }));
  assert.ok(faute({ version: 2, ailes: { '9m': { vent_min_nd: 5, vent_max_nd: 10 } } }));
  assert.ok(faute({ version: 2, ailes: { '5m': { vent_min_nd: 20, vent_max_nd: 20 } } }));
  assert.ok(faute({ version: 2, ailes: { '5m': { vent_min_nd: '5', vent_max_nd: 10 } } }));
  assert.ok(faute({ version: 2, direction: { tolerance_deg: 120 } }));
  assert.ok(faute({ version: 2, creneau: { duree_min_h: 1.5 } }));
  assert.ok(faute({ version: 2, creneau: { duree_min_h: 0 } }));
  assert.ok(faute({ version: 2, lacs_masques: ['inconnu'] }));
  assert.ok(!faute({ version: 2, lacs_masques: lacs.map((l) => l.id) }), 'tout décocher est permis');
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
    spots: [{ id: 'pareloup', actif: false }],
  });
  assert.equal(VERSION_REGLAGES, 4);
  // Une v1 même invalide sur les champs jetés ne bloque pas ; une faute sur un champ gardé reste refusée.
  assert.deepEqual(validerEcarts({ version: 1, eau: 'n\'importe quoi' }, profil, lacs).erreurs, []);
  assert.ok(validerEcarts({ version: 1, direction: { tolerance_deg: 500 } }, profil, lacs).erreurs.length);
  // Lecture du stockage : la v1 est lue, rendue en v4 et réécrite en v4.
  const s = faux({ [CLE_REGLAGES]: JSON.stringify(v1) });
  const lu = lireReglages(s, profil, lacs);
  assert.deepEqual(lu.erreurs, []);
  assert.equal(lu.ecarts.version, 4);
  assert.equal(JSON.parse(s.m.get(CLE_REGLAGES)).version, 4);
  assert.equal('eau' in JSON.parse(s.m.get(CLE_REGLAGES)), false);
  // Import d'un fichier v1.
  const imp = importerReglages(JSON.stringify(v1), profil, lacs);
  assert.deepEqual(imp.erreurs, []);
  assert.equal(imp.ecarts.version, 4);
});

test('ecartsDepuisSaisie : seules les différences sont gardées ; la liste de spots est reprise telle quelle', () => {
  const saisie = {
    ailes: Object.fromEntries(profil.ailes.map((a) => [a.id, { min: a.vent_min_nd, max: a.vent_max_nd }])),
    tolerance: profil.direction.tolerance_deg, duree: profil.creneau.duree_min_h,
  };
  assert.deepEqual(ecartsDepuisSaisie(saisie, profil), ecartsVides());
  saisie.ailes['5m'].max = 28;
  saisie.duree = 3;
  saisie.spots = [{ id: 'bort', actif: false }];
  const r = ecartsDepuisSaisie(saisie, profil);
  assert.deepEqual(r.ailes, { '5m': { vent_min_nd: 18, vent_max_nd: 28 } });
  assert.deepEqual(r.creneau, { duree_min_h: 3 });
  assert.deepEqual(r.spots, [{ id: 'bort', actif: false }]);
});

test('stockage : écriture, lecture, retrait, et repli sur les défauts en cas de problème', () => {
  const s = faux();
  const ecarts = { version: 4, direction: { tolerance_deg: 30 } };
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
    version: 4, ailes: { '7m': { vent_min_nd: 11, vent_max_nd: 18 } }, creneau: { duree_min_h: 3 }, spots: [{ id: 'pareloup', actif: false }],
  };
  const r = importerReglages(exporterReglages(ecarts), profil, lacs);
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.ecarts, ecarts);
  assert.ok(importerReglages('pas du json', profil, lacs).erreurs.length);
  assert.ok(importerReglages('{"version":2,"direction":{"tolerance_deg":-4}}', profil, lacs).erreurs.length);
  assert.ok(importerReglages(null, profil, lacs).erreurs.length);
  assert.ok(importerReglages('x'.repeat(50000), profil, lacs).erreurs.length);
});

// ---------------------------------------------------------------- version 4 : liste de spots

import { indicesParDefaut, construireLacs } from '../site/src/reglages.js';
import { dansSecteurs, lacsEffectifs } from '../site/src/core.js';

const perso = (plus = {}) => ({
  id: 'perso-abc12345', nom: 'Lac des Essais', lat: 45.5, lon: 3.1, secteurs: [9, 10], balise: null, actif: true, ...plus,
});

test('migration v3 -> v4 sans perte : lacs masqués et secteurs deviennent des entrées de spots', () => {
  const v3 = {
    version: 3, ailes: { '7m': { vent_min_nd: 11, vent_max_nd: 18 } }, direction: { tolerance_deg: 10 },
    creneau: { duree_min_h: 3 }, lacs_masques: ['pareloup', 'aydat'], secteurs: { aydat: [9, 10], bort: [4] },
  };
  const r = validerEcarts(v3, profil, lacs);
  assert.deepEqual(r.erreurs, []);
  // ordre du dépôt : aydat, bort, ... pareloup
  assert.deepEqual(r.ecarts, {
    version: 4, ailes: v3.ailes, direction: v3.direction, creneau: v3.creneau,
    spots: [{ id: 'aydat', actif: false, secteurs: [9, 10] }, { id: 'bort', secteurs: [4] }, { id: 'pareloup', actif: false }],
  });
  const effectifs = construireLacs(lacs, r.ecarts);
  assert.deepEqual(lacsVisibles(effectifs).map((l) => l.id).sort(), ['bort', 'mallet', 'naussac', 'vichy']);
  assert.ok(dansSecteurs(225, effectifs.find((l) => l.id === 'aydat').secteurs, 0));
  // stockage : lue puis réécrite en v4
  const s = faux({ [CLE_REGLAGES]: JSON.stringify(v3) });
  const lu = lireReglages(s, profil, lacs);
  assert.deepEqual(lu, { ecarts: r.ecarts, erreurs: [] });
  assert.deepEqual(JSON.parse(s.m.get(CLE_REGLAGES)), r.ecarts);
  assert.deepEqual(importerReglages(JSON.stringify(v3), profil, lacs).ecarts, r.ecarts);
  // v3 sans spot : pas de liste
  assert.deepEqual(validerEcarts({ version: 3, direction: { tolerance_deg: 5 } }, profil, lacs).ecarts, { version: 4, direction: { tolerance_deg: 5 } });
  // une v2 ne contenait pas de secteurs
  assert.ok(validerEcarts({ version: 2, secteurs: { aydat: [1] } }, profil, lacs).erreurs.length);
});

test('migration v3 : les anciennes validations restent (secteurs invalides, lac inconnu)', () => {
  const faute = (secteurs) => validerEcarts({ version: 3, secteurs }, profil, lacs).erreurs.length > 0;
  for (const mauvais of [{ aydat: [] }, { aydat: [16] }, { aydat: [-1] }, { aydat: [1.5] }, { aydat: ['1'] }, { aydat: [3, 3] },
    { aydat: 'SO' }, { inconnu: [1] }, [1], 'x']) assert.ok(faute(mauvais), JSON.stringify(mauvais));
  assert.ok(!faute({ aydat: [10, 9, 11] }));
  assert.ok(!faute({}));
});

test('spots : lacs du dépôt (actif, secteurs), entrées sans effet retirées, secteurs par défaut ignorés', () => {
  const defaut = indicesParDefaut(lacs.find((l) => l.id === 'aydat'));
  const r = validerSpots([{ id: 'bort', actif: true }, { id: 'aydat', secteurs: [...defaut].reverse() }, { id: 'vichy', actif: false }], lacs);
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.spots, [{ id: 'vichy', actif: false }]);
  const faute = (liste) => validerSpots(liste, lacs).erreurs.length > 0;
  assert.ok(faute('x'));
  assert.ok(faute([{ id: 'inconnu' }]));
  assert.ok(faute([{ id: 'aydat', nom: 'Autre' }]), 'un lac du dépôt ne change ni de nom ni de point');
  assert.ok(faute([{ id: 'aydat', lat: 1 }]));
  assert.ok(faute([{ id: 'aydat', actif: 'non' }]));
  assert.ok(faute([{ id: 'aydat', secteurs: [] }]));
  assert.ok(faute([{ id: 'aydat' }, { id: 'aydat' }]));
  assert.ok(faute([null]));
});

test('spot personnel : validation stricte', () => {
  const ok = validerSpotPerso(perso({ secteurs: [10, 9], temps_route_min: 45, balise: 2011, balise_nom: 'Vernet', balise_km: 4.2 }));
  assert.deepEqual(ok.erreurs, []);
  assert.deepEqual(ok.spot, {
    id: 'perso-abc12345', nom: 'Lac des Essais', lat: 45.5, lon: 3.1, secteurs: [9, 10], balise: 2011, balise_nom: 'Vernet', balise_km: 4.2,
    actif: true, temps_route_min: 45,
  });
  assert.equal(validerSpotPerso(perso({ nom: '  Lac  ' })).spot.nom, 'Lac');
  assert.equal(validerSpotPerso({ ...perso(), actif: undefined }).spot.actif, true);
  assert.equal(validerSpotPerso(perso({ balise: undefined })).spot.balise, null);
  const faute = (plus) => validerSpotPerso(perso(plus)).erreurs.length > 0;
  assert.ok(!faute({ nom: 'x'.repeat(NOM_SPOT_MAX) }));
  assert.ok(faute({ nom: 'x'.repeat(NOM_SPOT_MAX + 1) }));
  assert.ok(faute({ nom: '   ' }));
  assert.ok(faute({ nom: 'a\nb' }));
  assert.ok(faute({ nom: 3 }));
  assert.ok(faute({ lat: 91 }));
  assert.ok(faute({ lat: -90.1 }));
  assert.ok(faute({ lon: 180.5 }));
  assert.ok(faute({ lat: '45' }));
  assert.ok(faute({ lat: NaN }));
  assert.ok(!faute({ lat: 90, lon: -180 }));
  assert.ok(faute({ secteurs: [] }), 'au moins un secteur');
  assert.ok(faute({ secteurs: [16] }));
  assert.ok(faute({ secteurs: [2, 2] }));
  assert.ok(faute({ balise: 'x' }));
  assert.ok(faute({ balise: -1 }));
  assert.ok(faute({ temps_route_min: -5 }));
  assert.ok(faute({ temps_route_min: 5000 }));
  assert.ok(faute({ temps_route_min: '30' }));
  assert.ok(!faute({ temps_route_min: null }));
  assert.ok(faute({ truc: 1 }));
  assert.ok(faute({ actif: 1 }));
  assert.ok(validerSpotPerso(null).erreurs.length);
});

test('spots : nombre maximal, identifiants perso, hors liste refusés', () => {
  const trop = Array.from({ length: SPOTS_MAX - lacs.length + 1 }, (_, i) => perso({ id: `perso-n${i}` }));
  assert.ok(validerSpots(trop, lacs).erreurs.some((m) => m.includes(String(SPOTS_MAX))));
  assert.deepEqual(validerSpots(trop.slice(1), lacs).erreurs, []);
  assert.ok(validerSpots([perso({ id: 'perso-' })], lacs).erreurs.length);
  assert.ok(validerSpots([perso({ id: 'autre-abc' })], lacs).erreurs.length);
  let n = 0;
  const suite = () => [0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5][n++ % 16];
  const id = nouvelIdPerso(['perso-aaaaaaaa'], suite);
  assert.match(id, /^perso-[a-z0-9]{8}$/);
  assert.notEqual(id, 'perso-aaaaaaaa');
  assert.match(nouvelIdPerso(), /^perso-[a-z0-9]{8}$/);
});

test('modifier la liste : cocher, tout décocher, ajouter, modifier, supprimer (sans toucher l\'argument)', () => {
  const dep = ecartsVides();
  const a = definirActif(dep, lacs, 'aydat', false);
  assert.deepEqual(a.ecarts.spots, [{ id: 'aydat', actif: false }]);
  assert.deepEqual(dep, ecartsVides());
  assert.equal(definirActif(a.ecarts, lacs, 'aydat', true).ecarts.spots, undefined, 'recoché : plus aucun écart');
  assert.ok(definirActif(dep, lacs, 'inconnu', true).erreurs.length);

  const ajoute = enregistrerSpot(dep, lacs, perso());
  assert.deepEqual(ajoute.erreurs, []);
  assert.equal(ajoute.ecarts.spots.length, 1);
  const modifie = enregistrerSpot(ajoute.ecarts, lacs, perso({ nom: 'Nouveau nom', secteurs: [1] }));
  assert.equal(modifie.ecarts.spots.length, 1);
  assert.equal(modifie.ecarts.spots[0].nom, 'Nouveau nom');
  const refus = enregistrerSpot(dep, lacs, perso({ secteurs: [] }));
  assert.ok(refus.erreurs.length);
  assert.equal(refus.ecarts, dep);

  const tousOff = definirActifTous(modifie.ecarts, lacs, false).ecarts;
  assert.deepEqual(lacsVisibles(construireLacs(lacs, tousOff)), []);
  assert.equal(tousOff.spots.length, lacs.length + 1);
  const tousOn = definirActifTous(tousOff, lacs, true).ecarts;
  assert.equal(lacsVisibles(construireLacs(lacs, tousOn)).length, lacs.length + 1);
  assert.deepEqual(tousOn.spots.map((x) => x.id), ['perso-abc12345'], 'seul le spot personnel reste dans la liste');

  // lac du dépôt : seuls les secteurs changent
  const sect = enregistrerSpot(dep, lacs, { id: 'aydat', nom: 'Piraté', lat: 0, lon: 0, secteurs: [9, 10] });
  assert.deepEqual(sect.ecarts.spots, [{ id: 'aydat', secteurs: [9, 10] }]);
  const gardeActif = enregistrerSpot(a.ecarts, lacs, { id: 'aydat', secteurs: [4] });
  assert.deepEqual(gardeActif.ecarts.spots, [{ id: 'aydat', actif: false, secteurs: [4] }]);

  assert.ok(supprimerSpot(dep, lacs, 'aydat').erreurs.length, 'un lac du dépôt ne se supprime pas');
  const sans = supprimerSpot(modifie.ecarts, lacs, 'perso-abc12345');
  assert.deepEqual(sans.erreurs, []);
  assert.equal(sans.ecarts.spots, undefined);
});

test('liste effective et stockage : export puis import identiques, défauts du dépôt intacts', () => {
  const ecarts = {
    version: 4, spots: [{ id: 'aydat', actif: false, secteurs: [9, 10] }, perso({ temps_route_min: 50, balise: 2011, balise_nom: 'Vernet', balise_km: 4.2 })],
  };
  const s = faux();
  assert.ok(ecrireReglages(s, ecarts));
  assert.deepEqual(lireReglages(s, profil, lacs), { ecarts, erreurs: [] });
  assert.deepEqual(importerReglages(exporterReglages(ecarts), profil, lacs), { ecarts, erreurs: [] });
  const avant = structuredClone(lacs);
  const effectifs = construireLacs(lacs, ecarts);
  assert.deepEqual(lacs, avant);
  assert.equal(effectifs.length, lacs.length + 1);
  assert.equal(effectifs.find((l) => l.id === 'aydat').actif, false);
  assert.equal(effectifs.find((l) => l.id === 'perso-abc12345').perso, true);
  assert.deepEqual(construireLacs(lacs, ecartsVides()).map((l) => ({ ...l, actif: undefined })), lacs.map((l) => ({ ...l, actif: undefined })));
  assert.equal(lacsEffectifs(lacs, ecartsVides().spots).every((l) => l.actif), true);
  // une liste abîmée dans le stockage : valeurs par défaut
  const abime = faux({ [CLE_REGLAGES]: JSON.stringify({ version: 4, spots: [perso({ lat: 200 })] }) });
  const r = lireReglages(abime, profil, lacs);
  assert.deepEqual(r.ecarts, ecartsVides());
  assert.ok(r.erreurs.length);
});

// ---------------------------------------------------------------- groupes de spots

import {
  validerGroupes, selectionActuelle, groupeCorrespondant, appliquerGroupe, enregistrerGroupe, renommerGroupe, supprimerGroupe,
  NOM_GROUPE_MAX, GROUPES_MAX,
} from '../site/src/reglages.js';

const grp = (plus = {}) => ({ id: 'groupe-abc', nom: 'Vacances', spots: ['aydat', 'perso-abc12345'], ...plus });

test('groupes : validation (ids existants, doublons, nom, nombre), champ facultatif en v4', () => {
  const ids = new Set(['aydat', 'bort', 'perso-abc12345']);
  assert.deepEqual(validerGroupes([grp({ nom: '  Vacances ' })], ids).groupes, [grp()]);
  const faute = (liste) => validerGroupes(liste, ids).erreurs.length > 0;
  assert.ok(faute('x'));
  assert.ok(faute([grp({ spots: ['inconnu'] })]));
  assert.ok(faute([grp({ spots: ['aydat', 'aydat'] })]));
  assert.ok(faute([grp({ nom: '' })]));
  assert.ok(faute([grp({ nom: 'x'.repeat(NOM_GROUPE_MAX + 1) })]));
  assert.ok(!faute([grp({ nom: 'x'.repeat(NOM_GROUPE_MAX) })]));
  assert.ok(faute([grp(), grp({ nom: 'Autre' })]), 'identifiant en double');
  assert.ok(faute([grp({ id: 'mauvais' })]));
  assert.ok(faute([{ ...grp(), truc: 1 }]));
  assert.ok(!faute([grp({ spots: [] })]));
  const dix = Array.from({ length: GROUPES_MAX + 1 }, (_, i) => grp({ id: `groupe-g${i}`, spots: [] }));
  assert.ok(faute(dix));
  assert.ok(!faute(dix.slice(1)));
  assert.deepEqual(validerEcarts({ version: 4 }, profil, lacs).erreurs, []);
  assert.deepEqual(validerEcarts({ version: 4, groupes: [] }, profil, lacs).ecarts, { version: 4 });
  assert.ok(validerEcarts({ version: 3, groupes: [] }, profil, lacs).erreurs.length, 'pas de groupes avant la v4');
});

test('groupes : un groupe ne peut citer que des spots de la liste (perso compris)', () => {
  const base = { version: 4, spots: [perso()] };
  assert.deepEqual(validerEcarts({ ...base, groupes: [grp({ spots: ['aydat', 'perso-abc12345'] })] }, profil, lacs).erreurs, []);
  assert.ok(validerEcarts({ ...base, groupes: [grp({ spots: ['perso-zzz'] })] }, profil, lacs).erreurs.length);
});

test('groupes : appliquer coche exactement ses spots ; le groupe correspondant est reconnu', () => {
  const dep = { version: 4, spots: [perso()], groupes: [grp(), grp({ id: 'groupe-b', nom: 'Local', spots: ['bort'] })] };
  const r = appliquerGroupe(dep, lacs, 'groupe-abc');
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(selectionActuelle(r.ecarts, lacs), ['aydat', 'perso-abc12345']);
  assert.equal(groupeCorrespondant(r.ecarts, lacs), 'groupe-abc');
  const r2 = appliquerGroupe(r.ecarts, lacs, 'groupe-b');
  assert.deepEqual(selectionActuelle(r2.ecarts, lacs), ['bort']);
  assert.equal(groupeCorrespondant(r2.ecarts, lacs), 'groupe-b');
  assert.equal(groupeCorrespondant(definirActif(r2.ecarts, lacs, 'aydat', true).ecarts, lacs), null);
  assert.ok(appliquerGroupe(dep, lacs, 'inconnu').erreurs.length);
  assert.deepEqual(dep.spots, [perso()], 'argument non modifié');
});

test('groupes : enregistrer la sélection, renommer, mettre à jour, supprimer', () => {
  let ec = { version: 4 };
  ec = definirActifTous(ec, lacs, false).ecarts;
  ec = definirActif(ec, lacs, 'vichy', true).ecarts;
  const cree = enregistrerGroupe(ec, lacs, { nom: 'Vichy seul' });
  assert.deepEqual(cree.erreurs, []);
  const g = cree.ecarts.groupes[0];
  assert.match(g.id, /^groupe-[a-z0-9]{8}$/);
  assert.deepEqual(g.spots, ['vichy']);
  assert.ok(enregistrerGroupe(ec, lacs, { nom: '' }).erreurs.length);
  const ren = renommerGroupe(cree.ecarts, lacs, g.id, 'Vichy');
  assert.equal(ren.ecarts.groupes[0].nom, 'Vichy');
  assert.deepEqual(ren.ecarts.groupes[0].spots, ['vichy']);
  const maj = enregistrerGroupe(definirActif(ren.ecarts, lacs, 'bort', true).ecarts, lacs, { id: g.id });
  assert.deepEqual(maj.ecarts.groupes[0].spots, ['vichy', 'bort']);
  assert.equal(maj.ecarts.groupes[0].nom, 'Vichy');
  assert.equal(maj.ecarts.groupes.length, 1);
  assert.ok(enregistrerGroupe(ec, lacs, { id: 'groupe-nul' }).erreurs.length);
  assert.equal(supprimerGroupe(maj.ecarts, lacs, g.id).ecarts.groupes, undefined);
  assert.ok(sansEcart({ version: 4 }));
});

test('groupes : supprimer un spot perso le retire des groupes ; export et import identiques', () => {
  const ec = { version: 4, spots: [perso()], groupes: [grp()] };
  const sans = supprimerSpot(ec, lacs, 'perso-abc12345');
  assert.deepEqual(sans.ecarts.groupes[0].spots, ['aydat']);
  assert.equal(sans.ecarts.spots, undefined);
  assert.deepEqual(importerReglages(exporterReglages(ec), profil, lacs), { ecarts: ec, erreurs: [] });
  const s = faux();
  assert.ok(ecrireReglages(s, ec));
  assert.deepEqual(lireReglages(s, profil, lacs), { ecarts: ec, erreurs: [] });
  const tout = ecartsDepuisSaisie({ ailes: {}, tolerance: profil.direction.tolerance_deg, duree: profil.creneau.duree_min_h, spots: ec.spots, groupes: ec.groupes }, profil);
  assert.deepEqual(tout.groupes, ec.groupes);
});

test('configurationEffective : sans écart, le dépôt tel quel ; avec écart, le profil et les spots effectifs', () => {
  const r = configurationEffective(profil, lacs, ecartsVides());
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.lacs.map((l) => l.id), lacs.map((l) => l.id));
  assert.equal(r.profil.ailes.length, profil.ailes.length);
  const e = { ...ecartsVides(), direction: { tolerance_deg: profil.direction.tolerance_deg + 5 } };
  assert.equal(configurationEffective(profil, lacs, e).profil.direction.tolerance_deg, profil.direction.tolerance_deg + 5);
});
