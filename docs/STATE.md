# WGF — Quand Rider        MAJ : 2026-12-06

**Objectif** : dire jusqu'à J+10 sur quel lac et à quelle heure naviguer en wingfoil autour de Châteaugay, confirmer à J-1, décider le jour J ; alertes ntfy. v1 perso, tout paramétrable (v2 publique possible).
**En ligne** : https://youkier.github.io/quand-rider/ · dépôt Youkier/quand-rider
**Phase** : étape 7 (rodage) — alertes en service depuis le 05/12. Détail : `PLAN.md`.

## ✅ Acquis
- Étapes 0, 1, 3, 5 et 6 terminées ; page refondue (7 modèles, statuts, spots perso et groupes, météo visuelle, statut baissé par rafales ou froid)
- Alertes en service : notification courte (jours seulement), passages 9 h et 18 h 05 avec 2 tentatives de secours, silence 21 h – 9 h, mémoire sur la branche `donnees`, option « test »
- Suivi de projet : `docs/STATE.md`, hook de démarrage, `/reprise` et `/journal`

## 🚧 En cours
- Rodage : vérifier que GitHub lance les passages planifiés à l'heure (6 h de retard le 05/12, passage de 7 h 30 sauté le 06/12)
- Petites dettes de l'étape 4 (classement d'une heure écrit deux fois, verdict recalculé dans la vue, résumé « Aucun »)

## ➡️ 3 prochaines actions
1. Contrôler l'heure réelle des passages du 06/12 au soir et des jours suivants
2. Si les retards persistent : déclencheur externe (cron-job.org + jeton GitHub)
3. Orage hors créneau dans l'alerte ; mettre à jour les skills `calcul-creneaux`, `open-meteo`, `deploiement`

## 🙋 Ce qui attend Mathieu
- Signaler toute notification à tort, manquante ou tardive, et les sessions annoncées non navigables
- Essai sur le Pixel : spots, groupes, météo visuelle, réglages
- Valider les coordonnées de Mallet et Pareloup ; valider les seuils du commentaire d'analyse (pression)
- Texte du détail quand un statut est baissé (« 7 modèles sur 7 » sous un Possible) : à juger

## ⏭️ Ensuite
- Étape 7 : une semaine de rodage sur l'eau (prévisions ↔ alertes ↔ réel), ajuster seuils et note
- Étape 8 : supprimer les tâches programmées Claude « Alerte vent wingfoil » (mercredi et vendredi)

## ⚖️ Décisions actives (référence : `docs/decisions.md`)
- WGF-D01 — Tout statique et gratuit ; un seul module de calcul (`site/src/core.js`) partagé par la page et les alertes
- WGF-D02 — Plages sur le vent moyen, rafales exclues ; créneau = au moins 2 h navigables consécutives
- WGF-D03 — Alerte seulement quand un statut change ; canal ntfy en secret GitHub
- WGF-D04 — v1 perso mais aucun lac ni seuil en dur (voie v2 ouverte)
- WGF-D05 — Jamais de donnée inventée : « indisponible »
- WGF-D06 — Site publié depuis `site/` et non la racine (n'expose ni `.claude/` ni `scripts/`)
- WGF-D07 — Orage AROME : seuil CAPE ≥ 1000 J/kg, réglable (02/12)
- WGF-D08 — Ensembles abandonnés : tendances sur 7 modèles déterministes + historique Previous Runs (03/12)
- WGF-D09 — Alertes : plafond par (lac, jour), une notification courte par passage (jours seulement) ; Doute → Possible renotifié (05/12)
- WGF-D10 — Silence 21 h – 9 h ; passages 9 h et 18 h 05 + 2 tentatives de secours (06/12)

## ❓ Questions ouvertes
- Balises temps réel : une seule trouvée (Vichy)
- Wingfoil autorisé en pratique libre sur chaque lac
