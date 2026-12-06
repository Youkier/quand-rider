# WGF — Quand Rider        MAJ : 2026-12-06

**Objectif** : dire jusqu'à J+10 sur quel lac et à quelle heure naviguer en wingfoil autour de Châteaugay, confirmer à J-1, décider le jour J ; alertes ntfy. v1 perso, tout paramétrable (v2 publique possible).
**En ligne** : https://youkier.github.io/quand-rider/ · dépôt Youkier/quand-rider
**Phase** : étape 7 (rodage) — alertes en service depuis le 05/12. Détail : `PLAN.md`.

## ✅ Acquis
- Étapes 0, 1 (API Open-Meteo vérifiée), 3 (`core.js` + tests) et 5 (publication GitHub Pages) terminées
- Page refondue : tendances sur 7 modèles déterministes jusqu'à J+10, statuts Possible / Probable / Doute / Go / Annulé, lien profond, détail simplifié après essai (04/12)
- Alertes en service (05/12) : notification courte (jours seulement), crons 9 h et 18 h 05 × 3 tentatives, silence 21 h – 9 h, mémoire sur la branche `donnees`, option « test » au lancement à la main

## 🚧 En cours
- Rodage : vérifier que les passages planifiés partent à l'heure (GitHub a eu 6 h de retard le 05/12) ; orage hors créneau dans l'alerte ; pause GitHub après 60 j (à surveiller)
- Petites dettes de l'étape 4 (classement d'une heure écrit deux fois, verdict recalculé dans la vue, résumé « Aucun »)

## ➡️ 3 prochaines actions
1. Contrôler les passages planifiés des prochains jours (heure réelle de lancement)
2. Si les retards persistent : déclencheur externe (cron-job.org)
3. Mettre à jour les skills `calcul-creneaux` et `open-meteo` (paragraphes devenus faux le 03/12), puis les dettes de l'étape 4

## 🙋 Ce qui attend Mathieu
- Signaler toute notification à tort, manquante ou tardive
- Valider les coordonnées de Mallet et Pareloup sur une carte
- Essai sur le Pixel : défilement du tableau, pastilles, lien Windy, export/import, réglages
- Valider les seuils du commentaire d'analyse (pression)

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
- WGF-D10 — Silence 21 h – 9 h, passages 9 h et 18 h 05 avec 2 tentatives de secours (06/12)

## ❓ Questions ouvertes
- Balises temps réel : une seule trouvée (Vichy)
- Wingfoil autorisé en pratique libre sur chaque lac
