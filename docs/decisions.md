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
- **2026-12-02** – Règles de calcul validées par Mathieu (revue tech-lead avant l'étape 3) :
  - Durée d'un créneau = nombre d'heures navigables consécutives (≥ `duree_min_h`) ; points 13 h et 14 h → « 13 h–15 h ».
  - Bornes incluses (12 ≤ vent moyen ≤ 25), aile = plus petite aile dont la plage contient le vent (18 nd → 5 m), comparaison sur valeurs non arrondies.
  - Seuls vent, direction et indicateur d'orage rendent une heure indisponible ; un champ non fourni par le modèle (`weather_code` AROME) est ignoré ; une heure indisponible coupe le créneau.
  - Annulé calculé sans historique : l'échelon précédent (ensemble ≥ seuil ou ARPEGE) donnait un créneau, le modèle le plus précis n'en donne plus. `state.json` sert seulement à l'anti-spam.
  - Go : la balise ne compte que si sa mesure tombe dans le créneau, sinon Go = confirmation AROME.
  - Modèle par échéance selon la couverture : J AROME ; J+1/J+2 AROME s'il couvre toutes les heures de jour, sinon ARPEGE ; J+3 à J+9 ensembles.
  - Probabilité : membres ECMWF et GFS à voix égale sur les membres valides (minimum 50 %), détail par modèle, orage par CAPE de chaque membre, rafales non demandées ; au-delà de GFS, ECMWF seul.
  - Recommandation : statut (Go > Probable > Possible) puis note ; replis sur un autre lac ou un autre jour.
  - Références de la note dans `profile.json` : durée pleine 4 h, écart rafales nul à 10 nd, direction 45°, sec < 0,2 mm, route max 180 min.
- **2026-12-02** – Horodatages Open-Meteo en `timeformat=unixtime`, heure de Paris calculée par `Intl` dans `core.js` : avec `timezone=Europe/Paris`, Open-Meteo applique un seul décalage à toute la réponse (mesuré par le tech-lead : coucher du 20/10 donné à 17:53 au lieu de 18:53).
- **2026-12-02** – Temps de route déplacés de `lakes.json` vers `profile.json` (ils dépendent du point de départ, v2). `package.json` minimal à la racine (`"type":"module"`, aucune dépendance).
- **2026-12-02** – Étape 3 réalisée. Choix d'implémentation : `previsions.deterministe_jusqu_a_j` (2) ajouté au profil ; direction « stable » = écart circulaire maximal à la direction moyenne du créneau ; composante inconnue (rafales `null`) retirée de la note et des poids ; `annule` notifié seulement si un statut annoncé existait ; repli sur les ensembles si ni AROME ni ARPEGE ne couvrent le jour.
- **2026-12-02** – Jour J : l'heure en cours compte (`t + 1 h > maintenant`), validé par Mathieu ; sans cela une mesure de balise (toujours passée) ne tombait jamais dans le créneau et le Go reposait sur AROME seul (relevé par le testeur-relecteur).
- **2026-12-02** – Revue tech-lead avant la page, validée : coût Open-Meteo mesuré (~158 appels par chargement complet, en-tête `X-RateLimit-Cost`) → cache applicatif obligatoire (1 h déterministe, 3 h ensembles, Cache API), ensembles sans rafales ; pas de service worker ni PWA en v1 ; lien profond `?lac=<id>&jour=AAAA-MM-JJ` construit par `site/src/texte.js` (partagé page + alertes) ; mode exemple `?exemple=1` sur 127.0.0.1 pour les captures ; crédit Open-Meteo à côté des données ; CSP en `<meta>`, jamais `innerHTML`.
- **2026-12-02** – Conseil de combinaison et phrase de tendance reportés (choix de Mathieu) : la v1 affiche température ressentie et eau « estimation », recommandation factuelle.
- **2026-12-02** – Réglages de la page = écarts en localStorage (`quand-rider.reglages`, version 1) : ailes, tolérance, durée minimale, seuil de probabilité, relevé de l'eau, lacs masqués. Les alertes utilisent les réglages par défaut du dépôt ; la page le signale (validé par Mathieu).
