# WGF — Quand Rider        MAJ : 2026-12-06

**Objectif** : dire jusqu'à J+10 sur quel lac et à quelle heure naviguer en wingfoil autour de Châteaugay, confirmer à J-1, décider le jour J ; alertes ntfy. v1 perso, tout paramétrable (v2 publique possible).
**En ligne** : https://youkier.github.io/quand-rider/ · dépôt Youkier/quand-rider
**Phase** : étape 7 (rodage). Détail : `PLAN.md`.

## ✅ Acquis
- Étapes 0, 1, 3, 5 et 6 terminées ; alertes ntfy courtes (jours seulement), silence 21 h – 9 h, mémoire sur la branche `donnees`, option « test »
- Refonte de l'accueil : meilleur créneau allégé + tableau 11 jours spot par spot ; « spot » au lieu de « lac » ; titre = retour à l'accueil, picto wingfoil
- Style « Bord de lac » (Lexend auto-hébergée, cartes arrondies, vent en grand) validé par Mathieu ; tableau jugé « nickel »
- Récap : rafales en chiffre à côté du vent moyen, orange « Rafales fortes » au-dessus de l'aile ; manche à air retirée
- Recommandation : tout créneau à rafales au-dessus du seuil passe derrière

## 🚧 En cours
- **Le planificateur GitHub ne lance pas les alertes** : 18 h 05 du 05/12 parti à 23 h 55 ; 7 h 30, 18 h 05, 18 h 25 et 18 h 45 du 06/12 jamais lancés. Aucune alerte reçue le 06/12.
- Petites dettes de l'étape 4 (classement d'une heure écrit deux fois, verdict recalculé dans la vue, résumé « Aucun »)

## ➡️ 3 prochaines actions
1. Déclencheur externe cron-job.org : modifier le workflow (un lancement externe = passage planifié : envoi, mémoire, silence), jeton GitHub limité au dépôt (Actions lecture/écriture), deux tâches 9 h et 18 h 05
2. Orage hors créneau dans l'alerte
3. Mettre à jour les skills `calcul-creneaux`, `open-meteo`, `deploiement`

## 🙋 Ce qui attend Mathieu
- Feu vert pour cron-job.org, puis créer le jeton GitHub et le compte cron-job.org (pas à pas guidé)
- Essai sur le Pixel : rafales du récap, bons plans à garder ou non, lisibilité à 380 px et texte agrandi
- Confirmer le vouvoiement des textes (« votre »)
- Valider les coordonnées de Mallet et Pareloup ; seuils du commentaire d'analyse (pression)

## ⏭️ Ensuite
- Étape 7 : une semaine de rodage sur l'eau (prévisions ↔ alertes ↔ réel), ajuster seuils et note ; étape 8 : supprimer les tâches programmées Claude « Alerte vent wingfoil » (mercredi et vendredi)

## ⚖️ Décisions actives (référence : `docs/decisions.md`)
- WGF-D01 — Tout statique et gratuit ; un seul module de calcul (`site/src/core.js`) partagé par la page et les alertes
- WGF-D02 — Plages sur le vent moyen, rafales exclues ; créneau = au moins 2 h navigables consécutives
- WGF-D03 — Alerte seulement quand un statut change ; canal ntfy en secret GitHub
- WGF-D04 — v1 perso mais aucun lac ni seuil en dur (voie v2 ouverte)
- WGF-D05 — Jamais de donnée inventée : « indisponible » ; WGF-D06 — site publié depuis `site/`, pas la racine
- WGF-D07 — Orage AROME : CAPE ≥ 1000 J/kg, réglable ; WGF-D08 — tendances sur 7 modèles déterministes + Previous Runs
- WGF-D09 — Alertes : plafond par (lac, jour), notification courte (jours seulement) ; Doute → Possible renotifié
- WGF-D10 — Silence 21 h – 9 h ; passages 9 h et 18 h 05 + 2 tentatives de secours
- WGF-D11 — Meilleur créneau : rafales au-delà du seuil (haut des ailes + 5 nd) = derrière ; rafales fortes en orange
- WGF-D12 — Accueil = meilleur créneau + tableau 11 jours ; style « Bord de lac » ; rafales dans le récap

## ❓ Questions ouvertes
- Balises temps réel : une seule trouvée (Vichy) ; wingfoil autorisé en pratique libre sur chaque lac ?
