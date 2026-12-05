# Météo visuelle : température, froid, ciel, pluie

Proposition de l'ergonome du 2026-12-04, option A complétée par le bonhomme du détail, validée par Mathieu. Paliers « plus frileux » ; ciel AROME n/d sur l'accueil, emprunté et nommé dans le détail.

Demande de Mathieu : « voir visuellement la température et si ça caille ou pas, et s'il fait beau ou il pleut ; un truc fun avec des pictos ou une image ».

## Données (aucune nouvelle requête)

- Les données horaires utilisées sont `temp`, `pluie`, `vent` (vent moyen, jamais les rafales) et `code` WMO. `cloud_cover` n'est pas ajouté.
- AROME n'a pas de `code`.
  - Sur l'accueil, on n'affiche rien pour le ciel. Au départ on affichait « ciel n/d », mais cette mention a été retirée après la revue de l'ergonome du 2026-12-04 : elle encombrait les lignes. La température et la pluie viennent d'AROME.
  - Une heure dont la CAPE dépasse le seuil d'orage a le ciel « orage », même sans `code`, comme la règle de navigabilité.
  - Dans le détail, le ciel est pris chez le modèle suivant qui a un `code` pour la même heure (ordre `previsions.modeles`), et on l'écrit : « ciel : ARPEGE ».

## Règles (core.js, seuils dans profile.json section `meteo`)

- **Ressenti de l'air.** On utilise la formule de refroidissement éolien d'Environnement Canada : R = 13,12 + 0,6215·T − 11,37·V^0,16 + 0,3965·T·V^0,16, avec V en km/h (nd × 1,852) et le vent moyen.
  - Elle ne s'applique que si T ≤ 10 °C et V ≥ 4,8 km/h. Sinon, R = T.
  - L'eau n'est pas prise en compte, et la page le dit dans le détail.
- **Paliers de froid**, selon le ressenti le plus bas du créneau. Ces seuils sont réglables, à recaler au rodage.

  | Palier | Ressenti | Message |
  |---|---|---|
  | Doux | ≥ 17 °C | combi légère |
  | Frais | 11 à < 17 °C | combi 4/3 |
  | Ça caille | 5 à < 11 °C | gants et cagoule |
  | Gelé | < 5 °C | tout l'équipement |

- **Ciel du créneau** : on retient le pire des heures du créneau (pas du jour), dans cet ordre : orage > neige > pluie > bruine > brouillard > nuageux > clair. Seule exception, le choix entre clair et nuageux se fait à la majorité des heures.
- **Pluie** : une heure à ≥ 0,5 mm compte comme pluie, de 0,1 à < 0,5 mm comme bruine, sous 0,1 mm comme rien. Le cumul du créneau est affiché. Si une ou deux heures seulement sont pluvieuses, on écrit « averse vers 14 h ». Ces seuils sont réglables et restent à valider par Mathieu.
- **Heure inconnue** : une heure n/d est ignorée et signalée dans le détail. Si toutes les heures sont n/d, on affiche « n/d ».
- **Orage** : il reste signalé par le bandeau rouge existant. Le picto éclair le répète, sans le remplacer.

## Affichage

- **Carte « Meilleur créneau »** : une ligne météo remplace « 4–8 °C air ». Elle contient le picto du ciel et son mot, le picto du froid, la température, le ressenti et le palier, par exemple : « Dégagé · 4 °C, ressenti 1 °C : Gelé, tout l'équipement ».
- **Lignes des bons plans** : un groupe compact avec le picto du ciel et la température suivie du palier en abrégé. À 380 px, il passe sous le nom du lac.
- **Détail** :
  - un bonhomme illustré (SVG) dont la tenue change selon le palier : t-shirt, combi, combi avec bonnet, combi avec bonnet, gants et flocons ;
  - le nom du palier et son message ;
  - dans l'heure par heure, une rangée par heure : ciel, température, ressenti, pluie ;
  - les mentions « Météo : <modèle> » et « ciel : <modèle> » s'il est emprunté.
- **Pictos** : SVG inline 24 × 24 pour soleil, nuage, pluie, bruine, neige, brouillard, orage (en rouge) et ciel n/d (nuage en pointillé). Le froid a ses propres pictos (choix de Mathieu, 2026-12-05) : soleil pour Doux, demi-soleil sur l'horizon pour Frais, un flocon pour Ça caille, deux flocons pour Gelé. Le grand bonhomme du détail reste. Chaque picto est `aria-hidden`, toujours accompagné d'un mot.
- **Teintes des paliers** (fond / texte), proposées par l'ergonome. Les contrastes sont à recalculer.

  | Palier | Clair | Sombre |
  |---|---|---|
  | Doux | #d9efd9 / #14401a | #1c3a22 / #c8efc8 |
  | Frais | #d6e8f7 / #0f3556 | #173049 / #cfe6fb |
  | Ça caille | #c5d9f2 / #0a2a52 | #1b3558 / #dbe8fb |
  | Gelé | #1d3557 / #fff | #e6f0ff / #0d2340 |

## Conditions extrêmes (décision de Mathieu, 2026-12-05)

Le statut baisse d'un cran (Go -> Probable, Probable -> Possible ; Possible, Doute, Annulé, Aucun inchangés), une seule fois même si les deux causes se cumulent, si sur le créneau affiché : (a) la rafale maximale de la série du modèle de référence dépasse de plus de `statuts.rafales_au_dessus_plage_nd` (5 nd) le haut de la plage totale des ailes (25 nd, donc rafale > 30 nd), ou (b) le ressenti le plus bas est sous `statuts.ressenti_min_c` (9 °C). Une donnée inconnue ne baisse rien. Les heures restent navigables (règle n° 5). Le champ `baisse` de `statutJour` donne le statut d'origine et les causes ; la page écrit « Statut baissé : rafales jusqu'à 31 nd » (carte « Meilleur créneau » et détail).
