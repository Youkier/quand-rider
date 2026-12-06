# Plan de livraison – Quand Rider v1

Référence : `docs/cadrage.md`. Une étape se termine par ses critères d'acceptation, vérifiés, puis un point avec Mathieu.

## Étape 0 – Mise en place ✅ (2026-12-02)

- [x] Dossier, `CLAUDE.md`, agents, skills, réglages, contrôle avant commit, `.gitignore`.
- [x] Dépôt git local, auteur `Mathieu <41308450+Youkier@users.noreply.github.com>`.
- [x] Dépôt GitHub `Youkier/quand-rider` créé et premier push (2026-12-02).

## Étape 1 – Vérifier l'API Open-Meteo (`meteo-integrateur`)

- [x] Noms des modèles AROME HD, ARPEGE Europe, ensembles ECMWF et GFS (2026-12-02).
- [x] Portée AROME HD (~2,5 j) et ARPEGE (~4,5 j) constatée par appel (2026-12-02).
- [x] Portée et nombre de membres des ensembles ; poids d'une réponse pour 6 lacs (2026-12-02).
- [x] Indicateur d'orage pour AROME : aucun seuil net dans les sources ; seuil CAPE ≥ 1000 J/kg retenu par Mathieu (2026-12-02), réglable.
- [x] Fréquence des sorties AROME HD : toutes les 3 h (cadrage corrigé).
- [x] Quota Open-Meteo : chiffres et conditions officielles (formule de décompte multi-lieux non publiée).
- [x] Corriger `docs/cadrage.md` si besoin (ligne « Décider » : mise à jour toutes les 3 h).

**Critère** : chaque ligne de la skill `open-meteo` a une source dans `docs/meteo-findings.md`.

## Étape 2 – Configuration (`meteo-integrateur` + Mathieu)

- [x] `site/config/lakes.json` : 6 lacs, coordonnées, secteurs en degrés, temps de route, liens balise (écrit le 2026-12-02 ; balise trouvée seulement pour Vichy).
- [x] `site/config/profile.json` : ailes et plages, tolérance, durée minimale, seuil de probabilité, poids de la note (valeurs marquées « à valider » : pluie forte, eau, poids de la note).
- [ ] Coordonnées vérifiées sur une carte (Mallet et Pareloup en priorité) : liste à valider par Mathieu.

## Étape 3 – `site/src/core.js` et tests (`tech-lead` avant, puis chef de projet ou `dev-web`, puis `testeur-relecteur`)

- [x] Heures navigables, créneaux, aile, note, probabilité d'ensemble, statuts, recommandation (`site/src/core.js`, 2026-12-02).
- [x] Tous les cas de la skill `calcul-creneaux` en tests sur données construites (`tests/aide.mjs`).
- [x] Fixtures réelles Open-Meteo (`tools/enregistrer-fixtures.mjs`, 2 lacs, 3 jours, 5 membres, < 100 Ko, date et URL dans le fichier) ; à faire avec `openmeteo.js`.

**Critère** : `node --test "tests/**/*.test.mjs"` passe ; aucun seuil en dur.

## Étape 4 – La page (`dev-web`, puis `ergonome` + `testeur-rider`, puis `testeur-relecteur`)

- [x] `site/src/openmeteo.js` (`meteo-integrateur`, 2026-12-02) : `construireUrl`/`normaliser` purs + `charger(fetchFn, cache)` ; `timeformat=unixtime` (vérifier `daily` par appel) ; **omettre `code` pour AROME** (l'API renvoie `null`, qui rendrait toutes les heures indisponibles), test sur une sortie réelle ; fixtures enregistrées (`tools/enregistrer-fixtures.mjs`).
- [x] Refonte des tendances (2026-12-03) : 7 modèles déterministes jusqu'à J+10, historique Previous Runs, marge, tendance, statuts Possible/Probable/Doute/Go/Annulé (`docs/refonte-tendances.md`) ; ensembles abandonnés.
- [x] Page refondue (2026-12-03, `docs/refonte-page.md`) : meilleur créneau, bons plans, tableau replié, écran « pourquoi on y croit », réglages v2, pied de page (crédit Open-Meteo CC BY 4.0) ; revue ergonome + testeur-rider + testeur-relecteur.
- [x] Lien profond `?lac=<id>&jour=AAAA-MM-JJ` (`site/src/texte.js`).
- [x] Captures clair/sombre.
- [x] Détail simplifié après l'essai de Mathieu (2026-12-04) : en-tête jour, heure par heure regroupée avec choix du modèle, graphique de convergence, accueil avec rangée de jours.
- [ ] Petites dettes relevées le 2026-12-04 : classement d'une heure écrit deux fois (`resume.js` / `vue-detail.js`), verdict « se rejoignent » recalculé dans la vue, résumé « Aucun » qui ignore une heure navigable isolée.
- [ ] Commentaire d'analyse automatique (pression) : seuils à valider par Mathieu (`docs/meteo-findings.md`, 2026-12-04).
- [ ] Essai par Mathieu sur le Pixel (défilement du tableau, pastilles de la grille, lien Windy, export/import, confirmation des réglages).
- [ ] Mettre à jour les skills `calcul-creneaux` et `open-meteo` (`.claude/`, protégé) : paragraphes devenus faux listés par les agents le 2026-12-03.

## Étape 5 – Publication GitHub Pages (accord de Mathieu)

- [x] Réglage Pages → Source : GitHub Actions, fait par Mathieu (2026-12-03).
- [x] `pages.yml` (tests puis publication de `site/`), créé avec l'accord de Mathieu (2026-12-03).
- [x] Push et page en ligne à https://youkier.github.io/quand-rider/ (2026-12-03, workflow vert).

## Étape 6 – Alertes (`tech-lead` avant, `meteo-integrateur`, `testeur-rider` sur les textes, `testeur-relecteur`)

- [x] Tranché (2026-12-05, `docs/etape6.md`) : plafond annoncé par (lac, jour), une notification par passage, historique maison et fichier préparé après le rodage.
- [x] `scripts/alerts.mjs` (à blanc par défaut), `site/src/alertes.js`, `changements` avec plafond, `alerts.yml` (crons `timezone: Europe/Paris`, passage déduit de l'heure de Paris), `state.json` sur la branche `donnees` (2026-12-05).
- [x] Doute → Possible renotifié : confirmé par Mathieu (2026-12-05).
- [x] Secret `NTFY_TOPIC` saisi par Mathieu ; abonnement sur son téléphone ; notification de test reçue (2026-12-05).
- [x] Notification courte (jours seulement, un statut par jour) et option « test » du lancement à la main (2026-12-05).
- [x] Heures de silence 21 h – 9 h, passages 9 h et 18 h 05 avec deux tentatives de secours (2026-12-06, après un passage lancé par GitHub avec 6 h de retard).
- [ ] Rodage : orage annoncé hors créneau dans l'alerte (donnée à exposer par `core`) ; pause GitHub après 60 jours sans activité (à surveiller).

## Étape 7 – Rodage (une semaine)

- [ ] Vérifier chaque jour l'heure réelle des passages planifiés ; si les retards persistent, déclencheur externe (cron-job.org).

- [ ] Comparer prévisions, alertes et conditions réelles ; ajuster seuils et note.

## Étape 8 – Nettoyage

- [ ] Supprimer les deux tâches programmées Claude « Alerte vent wingfoil » (mercredi et vendredi).
