import test from 'node:test';
import assert from 'node:assert/strict';
import { validerConfig, appliquerReglages } from '../site/src/core.js';
import { profil, lacs } from './aide.mjs';

test('la configuration livrée est valide', () => {
  assert.deepEqual(validerConfig(profil, lacs), []);
});

test('ids de lacs uniques', () => {
  assert.equal(new Set(lacs.map((l) => l.id)).size, lacs.length);
});

test('coordonnées plausibles (Auvergne et alentours)', () => {
  for (const l of lacs) {
    assert.ok(l.coordonnees.lat > 43 && l.coordonnees.lat < 47, `${l.id} lat`);
    assert.ok(l.coordonnees.lon > 1 && l.coordonnees.lon < 5, `${l.id} lon`);
  }
});

test('secteurs : degrés dans [0, 360[ et début différent de fin', () => {
  for (const l of lacs) {
    assert.ok(l.secteurs.length > 0);
    for (const s of l.secteurs) {
      for (const d of [s.debut, s.fin]) assert.ok(d >= 0 && d < 360, `${l.id} ${s.nom}`);
      assert.notEqual(s.debut, s.fin);
    }
  }
});

test('un temps de route par lac, dans le profil', () => {
  for (const l of lacs) assert.ok(profil.temps_route_min[l.id] >= 0, l.id);
});

test('poids de la note strictement positifs', () => {
  for (const [k, v] of Object.entries(profil.note_qualite.poids)) assert.ok(v > 0, k);
});

test('validerConfig détecte les erreurs', () => {
  const mauvais = appliquerReglages(profil, { note_qualite: { poids: { duree: 0 } }, fuseau: 'Nulle/Part' });
  const e = validerConfig(mauvais, [
    { id: 'a', coordonnees: { lat: 95, lon: 3 }, secteurs: [{ nom: 'N', debut: 360, fin: 360 }] },
    { id: 'a', coordonnees: { lat: 45, lon: 3 }, secteurs: [{ nom: 'S', debut: 10, fin: 20 }] },
  ]);
  const pire = appliquerReglages(profil, {
    statuts: { modeles_min_probable: 0, chevauchement_min_h: 1.5 },
    tendance: { plafond_marge_nd: 0, seuil_nd_par_jour: -1, jours_compares: 4 },
    previsions: { portee_jours: 0, modele_go: 'inconnu' },
  });
  const e2 = validerConfig(pire, lacs);
  for (const attendu of ['statuts.modeles_min_probable', 'statuts.chevauchement_min_h', 'tendance.plafond_marge_nd',
    'tendance.seuil_nd_par_jour', 'tendance.jours_compares', 'previsions.portee_jours', 'previsions.modele_go']) {
    assert.ok(e2.some((m) => m.includes(attendu)), attendu);
  }
  const extremes = validerConfig(appliquerReglages(profil, { statuts: { rafales_au_dessus_plage_nd: -1, ressenti_min_c: null } }), lacs);
  assert.ok(extremes.some((m) => m.includes('statuts.rafales_au_dessus_plage_nd')));
  assert.ok(extremes.some((m) => m.includes('statuts.ressenti_min_c')));
  assert.equal(validerConfig(profil, lacs).length, 0);
  assert.ok(validerConfig(appliquerReglages(profil, { previsions: { modeles: ['a', 'a'], modele_go: 'a' } }), lacs)
    .some((m) => m.includes('previsions.modeles')));
  for (const attendu of ['fuseau invalide', 'note_qualite.poids.duree', 'latitude invalide', 'hors [0, 360[', 'largeur nulle', 'id en double', 'temps de route absent']) {
    assert.ok(e.some((m) => m.includes(attendu)), attendu);
  }
});

test('anciens champs retirés du profil', () => {
  assert.equal(profil.vent.moyen_min_nd, undefined);
  assert.equal(profil.ailes_note, undefined);
  assert.equal(profil.ailes_regle, 'plus_petite_couvrante');
});

test('refonte tendances : clés ajoutées, clés retirées', () => {
  assert.equal(profil.eau, undefined);
  assert.equal(profil.statuts.seuil_probabilite_possible_pct, undefined);
  assert.equal(profil.statuts.membres_valides_min_pct, undefined);
  assert.equal(profil.previsions.ensemble_portee_jours, undefined);
  assert.equal(profil.previsions.deterministe_jusqu_a_j, undefined);
  assert.equal(profil.previsions.probabilite_note, undefined);
  assert.equal(profil.previsions.portee_jours, 11); // J à J+10
  assert.equal(profil.previsions.modele_go, 'arome_hd');
  assert.equal(profil.previsions.modeles[0], 'arome_hd');
  assert.ok(profil.previsions.modeles.includes(profil.previsions.modele_go));
  assert.deepEqual(profil.tendance, { plafond_marge_nd: 4, seuil_nd_par_jour: 1, jours_compares: 2 });
  assert.equal(profil.statuts.modeles_min_probable, 2);
  assert.equal(profil.statuts.chevauchement_min_h, 2);
});

test("affichage : seuils d'affichage présents et contrôlés", () => {
  assert.deepEqual(profil.affichage, { proche_haut_aile_nd: 2, ecart_confortable_nd: 2, age_donnees_max_h: 12, convergence_ecart_nd: 1, ecart_isole_nd: 3 });
  for (const cle of ['proche_haut_aile_nd', 'ecart_confortable_nd', 'age_donnees_max_h', 'convergence_ecart_nd', 'ecart_isole_nd']) {
    const mauvais = structuredClone(profil);
    mauvais.affichage[cle] = 0;
    assert.ok(validerConfig(mauvais, lacs).some((m) => m.includes(`affichage.${cle}`)), cle);
    const absent = structuredClone(profil);
    delete absent.affichage;
    assert.ok(validerConfig(absent, lacs).some((m) => m.includes(`affichage.${cle}`)), `${cle} absent`);
  }
});

test('balise.rayon_max_km : présent (11 km) et contrôlé', () => {
  assert.equal(profil.balise.rayon_max_km, 11);
  for (const valeur of [0, -1, '11', null, NaN]) {
    const mauvais = structuredClone(profil);
    mauvais.balise.rayon_max_km = valeur;
    assert.ok(validerConfig(mauvais, lacs).some((m) => m.includes('balise.rayon_max_km')), String(valeur));
  }
  const absent = structuredClone(profil);
  delete absent.balise;
  assert.ok(validerConfig(absent, lacs).some((m) => m.includes('balise.rayon_max_km')));
});

test('validerConfig contrôle la section meteo', () => {
  const e = validerConfig(appliquerReglages(profil, {
    meteo: { paliers_ressenti_c: { doux: 5, frais: 11, caille: 17 }, pluie_mm: { bruine: 0.5, pluie: 0.1 }, ressenti: { vent_min_kmh: -1 } },
  }), lacs);
  for (const attendu of ['meteo.paliers_ressenti_c : seuils dans le désordre', 'meteo.pluie_mm : bruine >= pluie', 'meteo.ressenti.vent_min_kmh']) {
    assert.ok(e.some((m) => m.includes(attendu)), attendu);
  }
  const sans = { ...profil }; delete sans.meteo;
  assert.ok(validerConfig(sans, lacs).some((m) => m.includes('meteo.')));
});
