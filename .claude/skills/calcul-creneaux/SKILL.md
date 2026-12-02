---
name: calcul-creneaux
description: Règles de calcul de Quand Rider (heures navigables, aile conseillée, créneaux, note de qualité, probabilité d'ensemble, statuts Possible/Probable/Go/Annulé, recommandation). À lire avant de toucher à site/src/core.js, aux tests de calcul, ou d'afficher un résultat de calcul dans la page ou les alertes.
---

# Calcul des créneaux

Source de vérité : `site/src/core.js`, importé par la page **et** par `scripts/alerts.mjs`. Aucune règle n'est recopiée ailleurs. Tous les seuils viennent de `site/config/profile.json` (et des réglages du visiteur), jamais de constantes dans le code. En cas d'écart, les décisions de `docs/decisions.md` (2026-12-02, « Règles de calcul validées ») priment.

`core.js` est un module ES pur : sans import, sans fetch, sans DOM, **jamais `Date.now()`** (`maintenant` en paramètre, en ms). Les tests (`tests/`) fixent son comportement ; un résultat attendu ne change qu'avec l'accord de Mathieu.

## Entrées normalisées

- `Serie = { lac, modele:"arome_hd"|"arpege"|"ecmwf_ens"|"gfs_ens", membre:null|entier, run:ms|null, heures:[{ t:ms, vent, rafales, dir, pluie, cape, code, ressenti }] }`. Une valeur `null` = indisponible ; un champ **absent** = non fourni par ce modèle (AROME n'a pas de `code`) et il est ignoré.
- `Soleil = { lac, jours:{ "AAAA-MM-JJ":{ lever:ms, coucher:ms } } }` ; `Balise = { lac, t:ms, vent, dir } | null`.
- Horodatages en `unixtime` ; le jour et l'heure de Paris sont calculés par `jourLocal` et `heureLocale` (`Intl`), ce qui gère les jours de 23 h et de 25 h.

## Heure navigable

Une heure est navigable si **toutes** ces conditions sont vraies :

1. **Jour** : `lever ≤ t ≤ coucher` (bornes incluses). Sinon non navigable (« nuit »).
2. **Vent moyen** dans la plage d'**au moins une aile** du profil (bornes incluses, valeurs non arrondies) : avec les seuils par défaut, 12 ≤ moyen ≤ 25 nœuds (25 → oui, 25,1 → non). **Rafales exclues** : seule la moyenne compte.
3. **Direction** dans un secteur favorable du lac, élargi de la tolérance (bornes incluses, modulo 360, secteur pouvant passer par 0°).
4. **Pas d'orage** : `cape ≥ orage.cape_seuil_j_kg` ou `code` météo d'orage. `cape` = 0 est une valeur valide (jamais de test `if (!cape)`).

**Indisponible** : seuls le vent, la direction et l'indicateur d'orage `null` rendent l'heure indisponible (jamais navigable, et l'affichage le dit). Un orage avéré prime sur une valeur manquante. Des rafales `null` ne rendent pas l'heure indisponible (elle n'est alors ni rafaleuse ni pénalisée dans la note). Soleil inconnu = indisponible.

**Aile conseillée** : la plus petite aile dont la plage contient le vent, quel que soit l'ordre dans le profil (`ailes_regle: plus_petite_couvrante`). Avec les ailes par défaut, 18 nœuds → 5 m (à confirmer au rodage).

**Rafaleux** : rafales − moyen > `ecart_rafales_rafaleux_nd` → l'heure reste navigable, la note baisse. **Pluie forte** : signalée, bloquante seulement si `pluie.bloquante` ; seul l'orage bloque par défaut.

## Créneau

- Un créneau = au moins `duree_min_h` (2) heures navigables **consécutives** (`t` espacés de 3 600 000 ms). **La durée est le nombre d'heures** : une seule heure navigable ne fait pas de créneau.
- Une heure non navigable ou indisponible coupe le bloc.
- Plage affichée : du début de la première heure à la fin de la dernière (points 13 h et 14 h → « 13 h–15 h »). `core.js` expose `debut` et `fin` en ms.
- Jour J : l'heure en cours et les suivantes comptent (`t + 1 h > maintenant`) ; ainsi une mesure de balise récente tombe dans le créneau (décision du 2026-12-02).
- On garde le meilleur créneau (note, puis durée, puis heure) par lac et par jour.

## Note de qualité (0–100)

Moyenne pondérée des composantes (poids de `note_qualite.poids`), normalisée par la somme des poids des composantes calculables ; références dans `note_qualite.references`. Composantes : durée (pleine à `duree_pleine_h`) ; vent au centre de la plage de l'aile ; faible écart rafales (nul à `ecart_rafales_nul_nd`) ; direction stable (écart circulaire maximal à la direction moyenne, nul à `ecart_direction_max_deg`) ; temps sec (part des heures sous `pluie_seche_mm`) ; temps de route (`temps_route_min` du profil, nul à `route_max_min`) : à qualité proche, le lac le plus proche gagne.

## Probabilité d'ensemble

Part des membres **valides** (jour de lumière entièrement évaluable) des ensembles ECMWF et GFS, à voix égale membre par membre, qui donnent un créneau navigable ce jour-là sur ce lac. Orage par la CAPE de chaque membre ; rafales non demandées (donc ignorées). Si les membres valides représentent moins de `membres_valides_min_pct` % du total, la probabilité est **indisponible** (`pct: null`). Au-delà de la portée de GFS, ses membres sont invalides et ECMWF compte seul. Le détail par modèle est renvoyé.

## Modèle par échéance

Selon la couverture des heures de jour : jour J (et jusqu'à `previsions.deterministe_jusqu_a_j`) → AROME s'il couvre toutes les heures de jour restantes, sinon ARPEGE ; au-delà → ensembles. Sans modèle déterministe couvrant, repli sur les ensembles. Le modèle utilisé est toujours renvoyé (`arome_hd`, `arpege`, `ensemble`).

## Statuts par jour et par lac

| Statut | Condition |
|---|---|
| Possible | probabilité d'ensemble ≥ `seuil_probabilite_possible_pct` (40 par défaut) |
| Probable | le modèle déterministe retenu (AROME, sinon ARPEGE) donne un créneau |
| Go | jour J, AROME donne un créneau ; la balise ne compte que si sa mesure tombe **dans le créneau** (alors vent dans la plage d'une aile et à ± `balise_tolerance_go_nd` de la prévision) ; sinon Go = confirmation AROME seule. Balise dans le créneau mais discordante → Probable |
| Annulé | calculé **sans historique** : l'échelon précédent (ensemble ≥ seuil, ou ARPEGE si AROME est le modèle précis) donnait un créneau, le modèle le plus précis n'en donne plus |
| Aucun | rien de navigable (ou journée terminée) |
| Indisponible | aucune donnée exploitable |

`state.json` ne sert qu'à l'anti-spam : `changements(etat, bilan)` notifie un passage vers Go, Probable, Possible, ou Annulé si quelque chose avait été annoncé ; « indisponible » ne change rien ; relancé avec le nouvel état, il ne renvoie rien.

## Recommandation

Statut (Go > Probable > Possible), puis note du créneau, puis probabilité, puis route la plus courte, puis jour le plus proche. Principal + 2 replis sur d'autres couples (lac, jour).

## Cas de test obligatoires

- Vent moyen sous la plage (10 nd, rafales 18) → non navigable ; 12 → navigable (7 m) ; 25 → navigable (5 m) ; 25,1 → non ; 18 → 5 m.
- Direction hors secteur au-delà de la tolérance → non navigable ; limite exacte → navigable. Secteur à cheval sur 0° : 350° et 10° dedans.
- Une seule heure navigable → pas de créneau ; 13 h et 14 h → « 13 h–15 h ».
- Orage au milieu d'un bloc de 3 h → deux blocs d'une heure, pas de créneau.
- Heure avant le lever → exclue. `null` de vent, direction ou orage → indisponible, coupe le créneau. `cape` 0 et `cape` au seuil. AROME sans `code`. Rafales `null` → navigable.
- Jour de 25 h (25-10-2026) et de 23 h (29-03-2026). Jour J avec `maintenant` à 15 h.
- Membres valides sous le minimum → indisponible. Annulé. Go avec et sans balise dans le créneau. Ordre des ailes inversé → même résultat. `changements()` deux fois → rien la seconde fois. Recommandation et replis distincts.
