# Refonte de la page – cahier des charges

Proposition de l'ergonome du 2026-12-03, validée par Mathieu : grille de pastilles d'abord (courbes plus tard), tableau 6 × 10 replié, le reste tel quel. Objectif de Mathieu : « une vraie expérience simple, qui permet d'identifier facilement où aller et quand, et en cliquant permet d'avoir plus d'infos et de montrer pourquoi on croit en la prévision (modèles concordants, AROME irréfutable...) de manière hyper visuelle et sympa. »

Contraintes inchangées : HTML/CSS/JS natifs, SVG inline possible, jamais `innerHTML`, mobile d'abord (412 px), thèmes clair et sombre, statut jamais porté par la seule couleur, cibles ≥ 44 px, texte ≥ 12 px, contrastes 4,5:1 (texte) et 3:1 (composants, WCAG 1.4.11), à calculer pour chaque nouvelle couleur.

## 1. Accueil : où et quand en 3 secondes

Ordre : en-tête compact (48 px : « Quand Rider » + bouton ⚙ Réglages 44 × 44 avec libellé accessible, plus de sous-titre) → « Meilleur créneau » (carte héros ~150 px, entièrement cliquable) → « Les prochains bons plans » (3 à 5 lignes, un jour par ligne : la meilleure option du jour) → « Les 10 jours, lac par lac » (tableau replié dans un `<details>`) → pied (date des données, modèles, crédit Open-Meteo CC BY 4.0).

Supprimer de l'accueil : lignes Eau, Route, Ressenti (le détail montre la température de l'air), bouton « Voir le détail heure par heure » (la carte est le lien), phrase d'aide au-dessus du tableau, cartes lourdes « Autres options ». Une phrase par carte, 12 mots au plus (« AROME confirme : 7 m, vent régulier »).

```
+------------------------------------------+
| Quand Rider                      [ ⚙ ]   |  48 px
+------------------------------------------+
| MEILLEUR CRÉNEAU                         |
| +--------------------------------------+ |
| | ● GO  Aujourd'hui                    | |
| | AYDAT                                | |   fond teinté du statut,
| | 10 h – 18 h   ·  aile 7 m            | |   bord latéral 8 px
| | 14–17 nd ↗ SO   5 °C air             | |
| | AROME confirme                   >   | |
| +--------------------------------------+ |
| LES PROCHAINS BONS PLANS                 |
| Jeu. 3   ◆ PROBABLE  Aydat   7 m  ↗      |  56 px chacune, toute la ligne cliquable
| Ven. 4   ◇ POSSIBLE  Mallet  5 m  →      |
| Sam. 5   ▲ DOUTE     Naussac 7 m  ↘      |
| [ v  Les 10 jours, lac par lac ]         |  <details> replié
| Données du 3 déc. à 7 h 30 · modèles     |
| ⚠ Vérifiez balise et règles du plan d'eau|  barre fine sticky en bas
+------------------------------------------+
```

Carte héros : lac en 1,75 rem ; icône d'aile (SVG 20 px) devant « 7 m » (préférence). Un seul lien `<a>` avec nom accessible complet (« Aydat, mercredi 2 décembre, Go, 10 h à 18 h »).

## 2. Le badge de statut (même composant partout, 3 tailles)

Forme + mot + couleur, SVG inline 16 px `aria-hidden`, mot toujours écrit :
- Go : ● pastille pleine vert foncé (#17692f / sombre #3fb468)
- Probable : ◆ losange plein vert clair, bord vert 2 px
- Possible : ◇ losange évidé, bord tireté ambre
- Doute : ▲ triangle orange (fond #ffd9a8, texte #5a2e00 en clair ; fond #5c3a0e, texte #ffe0b8 en sombre)
- Annulé : ✕ rouge (fond #f6c9c9, texte barré)
- Indisponible : hachuré gris, « n/d »

Tendance : ↗ s'améliore, → stable, ↘ se dégrade (flèche 16 px + `aria-label` « tendance : se dégrade »). Pas de flèche quand la tendance est indisponible (J+7 à J+9). Jamais « tendance haussière ».

Case du tableau 64 × 56 px, deux lignes : forme + flèche, puis aile. Heures et modèle seulement dans le détail. Colonne des lacs fixe 84 px, jours 64 px (5 jours visibles à 412 px), dégradé + ombre à droite pour signaler la suite, entêtes « sam. 5 ».

Ligne « bons plans » : [badge 88 px] [jour + lac en gras] [aile] [flèche], 56 px.

## 3. Écran « pourquoi on y croit » (détail lac + jour, lien profond `?lac=&jour=`)

Ordre : titre (lac, jour, badge, verdict ≤ 10 mots, ex. « Probable : 3 modèles sur 4 sont d'accord ») → preuve (bandeau AROME, frise, grille des modèles, jauge) → créneau heure par heure en barres → détails et liens (balise, Windy, lever/coucher) → avertissement.

**Bandeau AROME** (56 px), trois états avec icône et texte : ✔ vert « AROME HD confirme · 1,5 km, le plus fiable » ; ⏳ gris « AROME confirmera à J-2 » ; ✕ rouge « AROME ne confirme pas ».

**Frise des échéances** (72 px) : cercles 28 px reliés par un trait, pleins = acquis, vides = pas encore ; sous chaque cercle (≥ 12 px) l'échéance et le modèle principal (Repérage J-10…J-3 : ECMWF/GFS/GEM ; J-2 et Veille : AROME ; Jour J : balise). Pas de balise ⇒ dernier cercle omis, légende « pas de balise ici ».
```
 Repérage    J-2       Veille     Jour J
 3 modèles   AROME     AROME      Balise
    ●----------●----------●----------○
```

**Grille des modèles** (v1 ; les courbes viendront plus tard) : une ligne par modèle couvrant le jour, une colonne par run (il y a 3 j, 2 j, hier, aujourd'hui ; « n/d » hors archive), marge en nœuds et pastille, flèche en fin de ligne. ● marge confortable (≥ 2 nd), ◐ marge faible (0 à < 2 nd), ○ hors plage ou indisponible. Colonnes 64 px, lignes 44 px. Tap sur une pastille ⇒ petit encart (pas d'infobulle au survol) : « ECMWF 9 km : 15 nd, marge +3 ». Liste `<ul>`/`<li>` avec texte caché pour les lecteurs d'écran.
```
        il y a 3 j  2 j    hier   auj.
 ECMWF  ● +3   ● +2   ● +4   ● +4   ↗
 GFS    ● +1   ◐ +2   ◐ +2   ◐ +1   →
 GEM    ○ n/d  ● +1   ● +1   ● +2   →
 AROME  ─      ─      ● +2   ● +2   →
```

**Jauge de concordance** (40 px) : une case par modèle disponible, pleine (vert) s'il voit le créneau, hachurée sinon ; texte « 3 modèles sur 4 d'accord ».

**Créneau heure par heure en barres** (~180 px) : une colonne de 36 px par heure de jour (défilement horizontal si besoin) ; barre du vent moyen (couleur du statut) ; rafale = trait fin + point ; lignes repères de la plage de l'aile ; bande verte translucide sur le créneau retenu ; flèche de direction (SVG tourné) verte si secteur favorable, grisée + « hors secteur » sinon ; température de l'air et pluie (mm) en dessous ; orage = ⚡ rouge 24 px au-dessus de la colonne + bandeau rouge plein en tête d'écran (#a40e0e, texte blanc, « ORAGE prévu : créneau non navigable »). Le modèle de référence est nommé. Table complète des chiffres dans un `<details>` « Voir les chiffres ».
```
 nd
 18 |━━━━━━━━━━━━━━━━━━━  plage de l'aile 7 m
    |   ▓▓  ▓▓  ▓▓  ▓▓    vent moyen
 12 |━━ ▓▓  ▓▓  ▓▓  ▓▓ ━━
    | · ┬   ┬   ┬   ┬     rafale
    | 10  11  12  13  h
    | ↗   ↗   ↗   ↗       direction
    | 5°  5°  6°  6°      air
    | 0   0   0   0       pluie mm
```

Graphes SVG : `role="img"` + `<title>`/`<desc>` avec les valeurs. `prefers-reduced-motion` respecté.

## 4. Vocabulaire

Statuts : Go, Probable, Possible, Doute, Annulé, n/d. En détail seulement, une précision : Go « AROME confirme », Probable « Les modèles concordent », Possible « Un modèle voit un créneau », Doute « Ça se dégrade », Annulé « Plus aucun créneau ». « nd » partout (jamais « kt »). Titres : « Meilleur créneau », « Les prochains bons plans », « Les 10 jours, lac par lac ».

## 5. Avertissement, orage, fraîcheur

- Avertissement retiré de l'en-tête : barre fine sticky de 36 px en bas (« ⚠ Aide à la décision : vérifiez une balise et les règles du plan d'eau »), sans couvrir le contenu (padding du `main`) ; répété en pied du détail.
- Orage : bandeau rouge en haut, plus visible que l'avertissement.
- Date des données visible sur l'accueil (« Données du 3 déc., 7 h 30 »), en rouge avec ⚠ si plus de 12 h. Tableau des modèles « À propos des données » replié.
- Historique indisponible : bandeau « Tendances indisponibles ».

## 6. Réglages

« Mes ailes » (deux cartes compactes, min et max côte à côte, 44 px) ; « Lacs » (cases à cocher) ; « Réglages avancés » replié (tolérance de direction, durée minimale) ; « Sauvegarde » repliée (export/import). Supprimer eau et seuil de probabilité. Bouton « Enregistrer » sticky en bas, « Valeurs par défaut » secondaire. Intro en une ligne : « Ces réglages restent sur ce téléphone ; les alertes utilisent ceux du dépôt. » Champs à 100 % de la largeur du groupe sur mobile.

## 7. Couleurs des modèles (pour les courbes, plus tard)

Bleu #1f6fb2 / #7cc4f0, violet #7a3fb0 / #c9a0f0, orange #b35c00 / #ffb454, AROME #14202b / #e8edf1 (contrastes à calculer) ; marqueurs de forme obligatoires.
