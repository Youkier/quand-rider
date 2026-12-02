# Journal des décisions

Une ligne ou deux par décision : date, décision, raison.

- **2026-12-02** – Organisation reprise de `recharge-ds3` : session principale = chef de projet ; agents `meteo-integrateur`, `dev-web`, `testeur-relecteur`, `ergonome`, `tech-lead`, `testeur-rider`. Pas de `tuya-integrateur` ni de `business-dev` (sans objet) ; `testeur-inconnu` remplacé par `testeur-rider` (demande de Mathieu).
- **2026-12-02** – Compte GitHub Youkier, auteur des commits avec l'adresse masquée GitHub, dépôt public prévu `quand-rider` (comme `recharge-ds3`).
- **2026-12-02** – Page, calcul et configuration sous `site/` (au lieu de la racine du cadrage) : seul `site/` est publié sur GitHub Pages, ce qui évite d'exposer `.claude/`, `scripts/` et `state.json`. `scripts/alerts.mjs` importe `site/src/core.js`.
- **2026-12-02** – Risque d'orage avec AROME HD calculé à partir de la CAPE : Open-Meteo ne fournit pas `weather_code` pour ce modèle (constaté par appel). Seuil à fixer à l'étape 1.
- **2026-12-02** – Cadrage corrigé : AROME HD est mis à jour toutes les 3 h (et non toutes les heures), données disponibles environ 5 h après le run (constaté, `docs/meteo-findings.md`).
- **2026-12-02** – Données Open-Meteo sous licence CC BY 4.0 : attribution à prévoir dans le pied de page (étape 4).
- **2026-12-02** – Orage AROME : heure non navigable si CAPE ≥ 1000 J/kg (choix de Mathieu, plutôt que 500 proposé, pour limiter les faux positifs en été). Seuil réglable dans `profile.json`, à recaler au rodage ; ARPEGE utilise en plus `weather_code`.
- **2026-12-02** – Balises : l'API `api.pioupiou.fr/v1` est dépréciée (en-tête `Deprecation`), utiliser `api.openwindmap.org/v1`. Seul Vichy a une balise à moins de 11 km ; les autres lacs restent sans balise (`null`).
- **2026-12-02** – Lacs validés par Mathieu : points de mise à l'eau des 6 lacs ; vents Aydat SO et NE, Naussac S et N (au lieu de S/SSO et NO), autres inchangés ; temps de route acceptés.
- **2026-12-02** – Temps de route donnés par Mathieu (Aydat 40 min, Vichy 1 h, Bort 1 h 25, Mallet 1 h 30, Naussac 2 h 15, Pareloup 3 h). Poids de la note validés (durée 25, vent centré 25, rafales 20, direction 10, sec 10, route 10).
- **2026-12-02** – Température de l'eau mise en attente (choix de Mathieu) : aucune source gratuite utilisable pour les 6 lacs (Hub'eau = rivières seulement, mesures en retard ; baignades et satellite inadaptés). v1 : moyenne mensuelle marquée « estimation » + relevé saisi à la main.
- **2026-12-02** – Lacs candidats (Fades, Chambon, Guéry, Saint-Rémy, Villerest, Vassivière, Cantalès, Sarrans) écartés par Mathieu : v1 reste à 6 lacs.
