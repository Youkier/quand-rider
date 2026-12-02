---
name: calcul-creneaux
description: Règles de décision de Quand Rider (heure navigable, créneau, aile conseillée, note de qualité, statuts Possible / Probable / Go / Annulé, probabilité d'ensemble). À lire avant de toucher à site/src/core.js, à ses tests, ou à tout affichage d'un résultat de calcul.
---

# Calcul des créneaux

Source de vérité : `site/src/core.js`, importé par la page **et** par `scripts/alerts.mjs`. Aucune règle n'est recopiée ailleurs. Tous les seuils viennent de `site/config/profile.json` (et des réglages du visiteur), jamais de constantes dans le code.

## Entrées

Pour un lac, un jour et un modèle : séries horaires (heure locale Europe/Paris) de vent moyen à 10 m (nœuds), rafales (nœuds), direction (degrés, d'où vient le vent), précipitations, indicateur d'orage, température ressentie ; heures de lever et de coucher du soleil.

Toute valeur `null` rend l'heure **indisponible** : elle n'est jamais navigable par défaut, et l'affichage le dit.

## Heure navigable

Une heure est navigable si **toutes** ces conditions sont vraies (seuils par défaut) :

1. **Jour** : l'heure est entre le lever et le coucher du soleil.
2. **Vent moyen** dans la plage d'une aile du profil : 12 ≤ moyen ≤ 25 nœuds. **Rafales exclues** : seule la moyenne compte pour entrer dans la plage.
3. **Direction** dans un secteur favorable du lac, élargi de la tolérance (± 22,5° par défaut). Les secteurs sont stockés en degrés `[début, fin]` dans le sens horaire ; un secteur peut passer par 0° (ex. N = 337,5°–22,5°).
4. **Pas d'orage**.

**Aile conseillée** : 7 m si 12 ≤ moyen < 18 ; 5 m si 18 ≤ moyen ≤ 25. Frontières : 18 nœuds tout juste → 5 m (à confirmer avec Mathieu au rodage).

**Rafaleux** : rafales − moyen > 10 nœuds → l'heure reste navigable mais la note baisse et l'affichage dit « rafaleux ».

**Pluie forte** : alerte affichée, pas bloquante (seul l'orage bloque).

## Créneau

- Un créneau = au moins 2 heures navigables **consécutives** (durée minimale réglable).
- Sa plage horaire va de la première à la dernière de ces heures.
- On garde le **meilleur créneau par lac et par jour**.

## Note de qualité (0–100)

Documentée dans le code, poids réglables. Composantes : durée ; vent moyen au centre de la plage d'aile ; faible écart rafales ; direction stable ; temps sec ; temps de route (à qualité proche, le lac le plus proche gagne).

## Probabilité d'ensemble (J-10 à J-3)

Probabilité = part des membres de l'ensemble (ECMWF et GFS) qui donnent un créneau navigable ce jour-là sur ce lac. Les rafales par membre sont fournies par Open-Meteo (vérifié le 2026-12-02).

## Statuts par jour et par lac

| Statut | Condition |
|---|---|
| Possible | probabilité d'ensemble ≥ 40 % (seuil réglable) |
| Probable | AROME (ou ARPEGE au-delà de la portée d'AROME) donne un créneau |
| Go | jour J : dernière sortie AROME confirme le créneau et, si une balise est disponible, elle mesure un vent moyen dans la plage, à ± 3 nœuds de la prévision |
| Annulé | un créneau annoncé disparaît |

## Recommandation

Le créneau de meilleure note, plus deux replis (autre lac ou autre jour).

## Cas de test obligatoires

- 10 nœuds de moyen, rafales 18 → non navigable.
- 15 nœuds dans la bonne direction, 1 h 30 seulement → pas de créneau.
- 15 nœuds, direction hors secteur (au-delà de la tolérance) → non navigable ; juste dans la tolérance → navigable.
- Secteur passant par 0° (N) : 350° et 10° → dans le secteur.
- 26 nœuds de moyen → non navigable ; 25 → navigable avec la 5 m.
- Orage sur une heure au milieu d'un bloc de 4 h → deux blocs de 1 h 30 ou moins → pas de créneau si aucun bloc n'atteint 2 h.
- Heure avant le lever du soleil → exclue.
- Valeur `null` → heure indisponible, pas navigable.
