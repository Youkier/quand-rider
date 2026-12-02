# Prévisions wingfoil lacs — cadrage

Recopié le 2026-12-02 depuis le document de cadrage sur claude.ai (https://claude.ai/artifact/QpYo4SBXXwUpvWoxPbq3d3). Ce fichier fait désormais référence ; les corrections issues des vérifications y sont portées et signalées « (corrigé le …) ».

## Objectif

Un site statique (GitHub Pages) qui dit, jusqu'à 10 jours à l'avance, sur quel lac et à quelle heure naviguer en wingfoil autour de Châteaugay (63119), puis confirme la session à J-1 et le jour même. Des alertes push (ntfy) préviennent sans avoir à ouvrir le site.

- **v1 : usage personnel**, mais lacs, seuils et profil sont des paramètres, pas du code en dur.
- **v2 possible : site public**, chaque visiteur règle ses lacs et seuils, alertes par utilisateur. La v1 ne doit rien empêcher de cela.
- Lisible sur téléphone d'abord : un tableau de bilan des lacs + un descriptif de la situation avec une recommandation.
- Aide à la décision, pas une garantie : toujours rappeler de vérifier une balise en temps réel et les règles du plan d'eau.

## Profil et conditions

Toutes les plages de vent portent sur le **vent moyen, rafales exclues** : une rafale ne fait jamais entrer un créneau dans la plage.

**Profil v1 (paramètres par défaut)** : 90 kg, vole mais ne maîtrise pas encore les jibes ; planche gonflable 130 L, foil Gong X-Over XL v3, ailes 5 m et 7 m ; départ de Châteaugay (63119).

| Condition | Seuil | Effet |
|---|---|---|
| Vent moyen, aile 7 m | 12–18 nœuds | Navigable avec la 7 m |
| Vent moyen, aile 5 m | 18–25 nœuds | Navigable avec la 5 m |
| Vent moyen | < 12 ou > 25 nœuds | Non navigable |
| Écart rafales − moyen | > 10 nœuds | « Rafaleux », reco dégradée |
| Direction | Dans les vents favorables du lac (voir Lacs) | Sinon non navigable |
| Durée continue | ≥ 2 h | Sinon pas de créneau |
| Heures | Entre lever et coucher du soleil | Hors jour exclu |
| Pluie / orage | Pluie forte ou risque d'orage | Alerte, orage = non navigable |
| Température ressentie (air + vent) | Affichée | Sert à conseiller la combinaison |
| Température de l'eau | Estimée par saison, saisie manuelle possible | Conseil combinaison, pas un critère bloquant |

La température de l'eau n'a pas de prévision gratuite pour ces lacs : valeur saisonnière par défaut, remplaçable par un relevé saisi dans les réglages.

## Lacs

Six lacs en v1, stockés dans un fichier de configuration (`lakes.json`) et modifiables dans les réglages. Les coordonnées sont approximatives : à vérifier sur une carte au point de mise à l'eau.

| Lac | Route depuis Châteaugay | Coordonnées approx. (lat, lon) | Vents favorables | Notes |
|---|---|---|---|---|
| Aydat | ~40 min | 45.6667, 2.9822 (corrigé le 2026-12-02, à vérifier) | SO et NE (choix de Mathieu, corrigé le 2026-12-02) | Petit (~65 ha), boisé, rafaleux. École de voile sur place (wing). |
| Lac d'Allier, Vichy | ~40 min | 46.1277, 3.4154 (corrigé le 2026-12-02) | NNE et SSO (axe nord-sud) | ~300 m de large. Vent plutôt l'hiver, souvent en rafales. |
| Bort-les-Orgues | ~1 h 20 | 45.4197, 2.4850 (corrigé le 2026-12-02) | SSO et NNE | Gorge nord-sud. Navigation encadrée par arrêté préfectoral n° 2015-1040. |
| Mallet (Garabit-Grandval) | ~1 h 30–1 h 45 | 44.9229, 3.1122 (corrigé le 2026-12-02 : base nautique de Mallet, existe, voile et funboard) | S | Vent non vérifié par source ; règles wingfoil à demander à la base. |
| Naussac | ~2 h | 44.7354, 3.8343 | S et N (choix de Mathieu, corrigé le 2026-12-02) ; Let's Kite cite aussi SSO et NO | Éviter NE. N pur irrégulier sous 20 nœuds. Niveau d'eau en baisse de mi-été à l'automne. |
| Pareloup | ~2 h 30 | 44.2075, 2.7751 (corrigé le 2026-12-02 : cale des Vernhes, à vérifier) | SE et NO | Un blog local cite aussi le S/SSE ; règles kite/wing non confirmées (lac EDF). |

Chaque direction est stockée en secteur de degrés (ex. SO = 202,5°–247,5°) pour permettre une tolérance réglable de ±22,5°.

Sources : [Naussac, Let's kite](https://lets-kite.com/fr/spots/1180/kitesurf/naussac) · [Aydat, école de voile](https://www.clermontauvergnevolcans.com/fiches/ecole-de-voile-du-lac-daydat/) · [Vichy, Vaguéo](https://www.vagueo.com/liste-spots-surf/liste-spots-auvergne/) · [Bort, arrêté](https://auvergnerhonealpes-tourisme.com/en/fiches/lac-du-barrage-de-bort-les-orgues)

## Les 3 étapes et les données

Chaque échéance utilise le modèle le plus précis disponible ; le modèle utilisé est toujours affiché à côté du chiffre.

| Étape | Échéance | Modèle (via Open-Meteo) | Ce que la page affiche | Statut |
|---|---|---|---|---|
| Anticiper | J-10 à J-3 | Ensembles ECMWF et GFS (API Ensemble) | Probabilité d'un créneau navigable par lac et par jour, ex. « Sam · Bort · 65 % » | Possible |
| Confirmer | J-2 et J-1 | AROME France HD (Météo-France), ARPEGE en relais au-delà de sa portée | Créneau horaire précis, vent moyen, rafales, direction, aile conseillée | Probable |
| Décider | Jour J | Dernière sortie AROME (mise à jour toutes les 3 heures, données horaires) + balise temps réel la plus proche | Go / No-go, écart prévision ↔ mesure | Go / Annulé |

**Sources de données**

- [Open-Meteo](https://open-meteo.com/) : API gratuite, sans clé, appelable depuis le navigateur. Unité `wind_speed_unit=kn`, fuseau `Europe/Paris`. Variables : vent moyen et rafales à 10 m, direction, température, température ressentie, précipitations, risque d'orage (CAPE ou code météo), lever/coucher du soleil. Noms des modèles et portée : voir `docs/meteo-findings.md`.
- Balises temps réel : OpenWindMap / Pioupiou. Vérifier l'API, le CORS et les conditions d'utilisation avant de l'intégrer ; sinon, simple lien vers la balise.
- Usage non commercial gratuit chez Open-Meteo, avec quota quotidien : mettre les réponses en cache (une requête groupée par modèle pour les 6 lacs).

## Règles de calcul

Une heure est **navigable** si toutes les conditions de « Profil et conditions » sont vraies ; un **créneau** = au moins 2 heures navigables consécutives, et sa plage horaire = de la première à la dernière de ces heures.

1. Pour chaque lac et chaque heure de jour : vent moyen, rafales, direction, pluie, orage, température ressentie.
2. Heure navigable si : vent moyen dans 12–25 nœuds ET direction dans un secteur favorable du lac (± tolérance) ET pas d'orage. Aile conseillée : 7 m si 12–18, 5 m si 18–25.
3. Regrouper les heures navigables consécutives en créneaux ≥ 2 h ; garder le meilleur créneau par lac et par jour.
4. Note de qualité du créneau (0–100), à documenter dans le code : durée, vent moyen au centre de la plage, faible écart rafales, direction stable, temps sec, temps de route (à qualité proche, le lac le plus proche gagne).
5. Ensembles (J-10 à J-3) : probabilité = part des membres de l'ensemble qui donnent un créneau navigable ce jour-là sur ce lac.
6. Statut par jour et par lac :
   - **Possible** : probabilité d'ensemble ≥ 40 % (seuil réglable).
   - **Probable** : AROME (ou ARPEGE si hors portée) donne un créneau.
   - **Go** : jour J, dernière sortie AROME confirme le créneau et la balise, si disponible, mesure un vent moyen dans la plage à ±3 nœuds de la prévision.
   - **Annulé** : un créneau annoncé disparaît.
7. Recommandation : le créneau de meilleure note, plus deux replis (autre lac ou autre jour).

## Page web

Une page unique, pensée pour un téléphone, qui répond en premier à « où et quand je navigue ? ».

1. **Recommandation en tête** : 2–3 phrases sur la situation (« Flux de sud-ouest samedi, faiblit dimanche ») + le créneau conseillé (jour, heures, lac, aile, combinaison) + 2 replis + statut et modèle utilisé.
2. **Tableau de bilan** : une ligne par lac, une colonne par jour (J à J+9). Chaque case = couleur du statut (Possible / Probable / Go / rien) + plage horaire ou probabilité. Tap sur une case → détail.
3. **Détail d'un lac et d'un jour** : heure par heure vent moyen, rafales, flèche de direction (zone favorable surlignée), température ressentie, pluie ; plage horaire du créneau mise en évidence ; lien vers la balise et vers Windy.
4. **Réglages** : profil, ailes et plages de vent, lacs (ajout, suppression, vents favorables cochés sur une rose des vents), température de l'eau saisie, tolérance de direction, seuil de probabilité. Enregistrés en localStorage + export/import JSON.
5. **Pied de page** : date de mise à jour des données, modèles utilisés, avertissement « aide à la décision, vérifier la balise et les règles du plan d'eau ».

## Alertes

Un workflow GitHub Actions planifié lance un script (Node) qui réutilise la même logique de calcul que la page et envoie une notification [ntfy](https://ntfy.sh/) uniquement quand un statut change.

| Passage (heure de Paris) | Contenu | Exemple |
|---|---|---|
| Tous les jours 18 h | Nouveaux « Possible » de J+3 à J+10 | « Possible sam. 13 · Bort · 65 % » |
| Tous les jours 18 h | Confirmation J-1 (et J-2) | « Probable sam. 13 h–17 h · Bort · 14–17 nds NNE · raf 22 · 7 m · AROME » |
| Tous les jours 7 h 30 | Décision du jour | « Go 13 h–17 h Bort » ou « Annulé : vent tombé à 9 nds » |

- Chaque notification contient le lien vers la page (détail du lac et du jour).
- Pas de spam : un fichier `state.json` dans le dépôt garde les derniers statuts envoyés ; on n'écrit que les changements.
- Nom du canal ntfy = secret GitHub (`NTFY_TOPIC`), long et impossible à deviner.
- Les crons GitHub sont en UTC et peuvent partir avec quelques minutes de retard : convertir les heures (heure d'hiver / d'été) et l'accepter.
- Les deux tâches programmées Claude actuelles (« Alerte vent wingfoil » mercredi et vendredi) seront supprimées une fois ces alertes en place.

## Architecture

Tout est statique et gratuit : la logique de calcul vit dans un seul module JavaScript partagé par la page (navigateur) et par le script d'alertes (GitHub Actions). Arborescence retenue : voir `CLAUDE.md` (dossier publié `site/`, décision du 2026-12-02 dans `docs/decisions.md`).

**Paramétrage** : la page lit `config/*.json` puis applique par-dessus les réglages du visiteur (localStorage). Aucun lac ni seuil codé en dur.

**Vers la v2 publique** (à ne pas construire maintenant, mais à ne pas bloquer) :

- Réglages partageables par lien (config encodée).
- Alertes par utilisateur : Cloudflare Worker planifié + stockage des abonnements (KV), un canal ntfy par utilisateur.
- Base de lacs communautaire avec validation, avertissement de sécurité visible, respect du quota Open-Meteo (offre payante si usage commercial ou trafic important).

## Consignes

Pas de clé ni de secret dans le code ; afficher le modèle utilisé à côté de chaque prévision ; ne jamais inventer une donnée manquante (afficher « indisponible ») ; textes en français.

## Questions ouvertes

- Coordonnées exactes des mises à l'eau de Mallet et Pareloup.
- Wingfoil autorisé en pratique libre sur chaque lac (Bort : arrêté 2015-1040 ; Naussac et Villerest : demander à la base nautique).
- Balises temps réel disponibles près de chaque lac.
