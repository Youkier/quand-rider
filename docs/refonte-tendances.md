# Refonte « tendances par convergence des modèles » – plan technique

Plan du tech-lead du 2026-12-03, validé par Mathieu (voir `docs/decisions.md`). Il sert de cahier des charges aux lots 1 à 3.

## Mesures (2026-12-03, appels réels)

- API Previous Runs : `previous_dayN` = run le plus récent à l'instant T − N jours, N ≤ 7. **Si T − N jours est postérieur à l'arrivée du run courant, l'API ne renvoie pas `null` : elle recopie le run courant.** Pour un jour J+k, « il y a j jours » ⇔ décalage N = k + j ; un décalage N ≤ k ne doit jamais entrer dans la tendance.
- `gem_global` et `ecmwf_ifs` (HRES 9 km) ont `previous_day1..7`. Pas de rafales ni de CAPE d'archive pour `ecmwf_ifs` et `icon_global` : historique = vent + direction.
- CAPE de `gem_global` remplie seulement sur les 24–48 premières heures ; `weather_code` de GEM rempli partout.
- Pas de trou horaire : les pas de 3 h et 6 h sont livrés interpolés jusqu'à J+9.

| Identifiant Open-Meteo | Nom dans core.js | Fin constatée | Historique | Compte pour |
|---|---|---|---|---|
| `meteofrance_arome_france_hd` | `arome_hd` | ~J+2 | day1 | J à J+2 |
| `meteofrance_arpege_europe` | `arpege` | ~J+4 | day1–3 | J à J+4 |
| `icon_eu` | `icon_eu` | ~J+5 | day1–4 | J à J+5 |
| `icon_global` | `icon_global` | ~J+7 | day1–6 | J à J+7 |
| `gem_global` | `gem` | J+9 | day1–7 | J à J+9 |
| `ecmwf_ifs` | `ecmwf_ifs` | J+9 | day1–7 | J à J+9 |
| `gfs_seamless` | `gfs` | J+9 | day1–7 | J à J+9 |

## Requêtes (6 lacs, `wind_speed_unit=kn`, `timeformat=unixtime`, sans `timezone`)

- **R1** `api.open-meteo.com/v1/forecast` : 7 modèles ; `wind_speed_10m, wind_gusts_10m, wind_direction_10m, temperature_2m, precipitation, cape, weather_code` ; `daily=sunrise,sunset` ; `forecast_days=10`. Coût mesuré 37,8. Cache 3 h.
- **R2** `previous-runs-api.open-meteo.com/v1/forecast` : 6 modèles (sans AROME) ; `wind_speed_10m_previous_day1..7, wind_direction_10m_previous_day1..7` ; `forecast_days=7`. Coût 50,4. Cache 6 h.
- Balise OpenWindMap : cache 10 min. Ensembles : supprimés.
- Champ d'orage vide (`null` partout ou en partie, comme `cape` de GEM au-delà de 24–48 h, `code` d'AROME) : retiré de la série dans `openmeteo.js`, la règle de `core.js` ne change pas.
- Cache : une clé fixe par source (`quand-rider:courant`, `quand-rider:historique`, `quand-rider:balise:<id>`), l'URL rangée dans l'entrée (URL différente ⇒ périmée) ; purge au démarrage des anciennes clés `quand-rider:http…`.

## Contrat de données (entre openmeteo.js et core.js)

`Serie = { lac, modele, decalage, heures: [{ t, vent, dir, rafales?, temp?, pluie?, cape?, code? }] }`
`decalage` = 0 pour le run courant (R1), N pour `previous_dayN` (R2, vent et direction seulement), sémantique brute de l'API. `core.js` fait la traduction jour/décalage.

## core.js

- `distanceSignee(vent, ailes)` : max sur les ailes de `min(v − min, max − v)` ; positive dans une plage, négative dehors ; gère un trou entre ailes.
- `margeJour(serie, jour, ctx) -> { marge, debut, vent }` : meilleure fenêtre de `creneau.duree_min_h` heures consécutives de jour, toutes en secteur favorable ; marge = `distanceSignee` du vent moyen, bornée à ±`tendance.plafond_marge_nd`. Jour J : même fenêtre horaire pour tous les runs. Orage ignoré. Aucune fenêtre en secteur ⇒ −plafond. Jour non couvert ou vent/direction `null` ⇒ `null`.
- `penteModele(marges {0..3}, joursCompares)` = `(m0 − mj) / j`, j le plus ancien disponible ≤ `joursCompares` ; `null` sinon.
- `tendance(pentes, seuil) -> { pente, sens: 'hausse'|'stable'|'baisse'|null }` : moyenne des pentes non nulles ; hausse si ≥ +seuil, baisse si ≤ −seuil (bornes incluses).
- `analyserModeles(seriesLac, jour, ctx) -> [{ modele, couvert, analyse, marges, pente, perdu }]` ; `analyse` = `analyserJour` inchangé sur le décalage 0 ; `perdu` = marge d'hier ≥ 0 et marge du jour < 0.
- `statutJour(seriesLac, jour, ctx) -> { statut, modele, creneau, accord, tendance, parModele, raisons }` :
  - jour passé ou jour J terminé : `aucun` ; aucun modèle couvrant : `indisponible` ;
  - **go** : règle actuelle (AROME couvre et donne un créneau ; la balise compte si sa mesure tombe dans le créneau ; balise discordante ⇒ statut sans Go, raison indiquée) ;
  - aucun créneau : `annule` si un modèle avait une marge d'hier ≥ 0, sinon `aucun` ;
  - **accord** = plus longue suite d'heures où au moins `statuts.modeles_min_probable` modèles ont l'heure dans un de leurs créneaux ;
  - **probable** : accord ≥ `statuts.chevauchement_min_h` et sens hausse ou stable ;
  - **doute** : sens baisse, ou (pas Probable et un modèle `perdu`) ;
  - sinon **possible**. Un seul modèle ⇒ Possible au plus. Tendance `null` ⇒ ni Probable ni Doute par la flèche (J+7 à J+9 : Possible au plus).
  - créneau affiché : celui du modèle le plus précis parmi ceux d'accord (ordre `previsions.modeles`), réduit à l'accord pour Probable ; noté par `noterCreneau` inchangé.
- `recommander` : rang go 4 > probable 3 > possible 2 > doute 1 ; puis note, pente, nombre de modèles d'accord, route, jour.
- `changements` (anti-spam) : rang d'annonce aucun/annule 0, possible et doute 1, probable 2, go 3 ; notifier quand le rang monte ; `doute` seulement après go ou probable ; `annule` seulement après un rang ≥ 1 ; Possible ↔ Doute silencieux ; `indisponible` ne change rien.
- Supprimé : `probabilite`, `DETERMINISTES`, champs `membre` et `run`, l'Annulé sans historique, `case.probabilite`.

## profile.json

- Ajout : `"tendance": { "plafond_marge_nd": 4, "seuil_nd_par_jour": 1, "jours_compares": 2 }` ; dans `statuts` : `"modeles_min_probable": 2, "chevauchement_min_h": 2` (garder `balise_tolerance_go_nd`) ; `"previsions": { "portee_jours": 10, "modeles": ["arome_hd","arpege","icon_eu","icon_global","ecmwf_ifs","gfs","gem"], "modele_go": "arome_hd" }` (ordre = précision).
- Retrait : `eau`, `statuts.seuil_probabilite_possible_pct`, `statuts.membres_valides_min_pct`, `previsions.ensemble_portee_jours`, `previsions.deterministe_jusqu_a_j`, `previsions.probabilite_note`. Mettre à jour `validerConfig` et `tests/config.test.mjs`.
- Seuils de tendance non exposés dans les réglages de la page en v1.

## Réglages de la page

Version 2 de `quand-rider.reglages` : lecture de la v1 en jetant `eau` et `statuts.seuil_probabilite_possible_pct`, écriture en v2. Retirer eau et seuil de `vue-reglages.js`.

## Tests

- Caducs dans `tests/core.test.mjs` : probabilité, ensembles, Possible au seuil, Annulé sans historique, Probable par AROME seul, `ensemble_portee_jours`, départage par probabilité, règle de l'annulé. `tests/aide.mjs` : `serie(lac, modele, heures, decalage = 0)`.
- Nouveaux : `distanceSignee` (10 → −2, 12 → 0, 18,5 → +6,5 borné à +4, trou entre ailes) ; `margeJour` (aucune fenêtre en secteur → −4, non couvert → null, jour de 25 h, jour J à 15 h) ; **exemples de Mathieu** : modèle 1 10 → 12 nd et modèle 2 14 → 16 nd (marges −2 → 0, +2 → +4) ⇒ ↗ ; 10 → 8 et 14 → 11 (−2 → −4, +2 → −1) ⇒ ↘ — préciser dans le test si l'écart couvre 1 ou 2 jours ; décalage N ≤ k ignoré (série recopiée) ; J+7 sans historique ⇒ flèche null, Possible au plus ; un seul modèle ⇒ Possible ; accord 2 h ⇒ Probable, 1 h ⇒ Possible ; Doute par ↘, Doute par modèle perdu ; Annulé ; Go avec et sans balise ; `recommander` (Doute en dernier) ; `changements` (Possible ↔ Doute silencieux, Probable → Doute notifié, Annulé seulement après rang ≥ 1, deux passages identiques : rien) ; champ CAPE de GEM retiré ; migration réglages v1 → v2.
- Fixtures : `openmeteo-courant.json` et `openmeteo-historique.json` (2 lacs, R2 avec `forecast_days=4` pour rester < 100 Ko) ; jour de 25 h avec `start_date=2026-10-24` ; supprimer `openmeteo-ensemble*.json` et leurs copies dans `site/exemple/` ; scénario fictif de `site/src/exemple.js` montrant Probable, Doute, Possible, Annulé.

## Lots

| Lot | Qui | Contenu | Critère de fin |
|---|---|---|---|
| 1 | dev-web | `core.js`, `profile.json`, `validerConfig`, `tests/aide.mjs`, `tests/core.test.mjs`, `tests/config.test.mjs` (séries synthétiques) | Tests verts hors openmeteo/page/exemple ; plus de `membre`, `probabilite`, `seuil_probabilite` dans `core.js` |
| 2 | meteo-integrateur (en parallèle, contrat `Serie`) | `openmeteo.js` (R1, R2, `decalage`, cache par source + purge, champ d'orage vide retiré), fixtures, `tests/openmeteo.test.mjs` | Tests verts ; fixtures → `core.bilan` sans erreur ; coût réel noté ; plus d'`ensemble-api` |
| 3 | dev-web | Page refondue (`docs/refonte-page.md`), réglages v2, `texte.js`, `exemple.js` | Tests verts ; captures `?exemple=1` et `?exemple=2` |
| 4 | ergonome + testeur-rider, puis corrections, puis testeur-relecteur | Revue | Remarques traitées, commit |
