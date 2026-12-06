# Constats vérifiés sur les API

Chaque constat : date, source (URL ou commande), résultat. Ce qui n'est pas ici n'est pas vérifié.

## 2026-12-02 – Open-Meteo, modèles Météo-France

Commande (lac d'Aydat, appel vers 21 h, heure de Paris) :

```
curl -s "https://api.open-meteo.com/v1/meteofrance?latitude=45.664&longitude=2.985&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,apparent_temperature,precipitation,cape,weather_code&models=meteofrance_arome_france_hd,meteofrance_arpege_europe&wind_speed_unit=kn&timezone=Europe%2FParis&forecast_days=5"
```

Résultat :
- Les deux noms de modèles sont acceptés. Avec plusieurs modèles, chaque série est suffixée (`wind_speed_10m_meteofrance_arome_france_hd`).
- `meteofrance_arome_france_hd` : dernière valeur non nulle le 2026-12-04 à 19 h, soit environ 2,5 jours de portée. **`weather_code` toujours `null`** ; `cape` fourni.
- `meteofrance_arpege_europe` : dernière valeur non nulle le 2026-12-06 à 19 h, soit environ 4,5 jours ; toutes les variables, y compris `weather_code`.

## 2026-12-02 – Open-Meteo, ensembles

Commande :

```
curl -s "https://ensemble-api.open-meteo.com/v1/ensemble?latitude=45.664&longitude=2.985&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m&models=ecmwf_ifs025,gfs025&wind_speed_unit=kn&timezone=Europe%2FParis&forecast_days=10"
```

Résultat :
- 247 clés dans `hourly` pour 3 variables et 2 modèles.
- `ecmwf_ifs025` renvoie des séries suffixées `_ecmwf_ifs025_ensemble` ; `gfs025` renvoie `_ncep_gefs025`.
- Série de contrôle sans suffixe `memberNN`, puis `member01`, `member10`… (nombre exact de membres par modèle à compter).
- `wind_gusts_10m` est fourni **par membre** (82 séries de rafales au total).

## 2026-12-02 – Open-Meteo, plusieurs lieux et soleil

Commande :

```
curl -s "https://api.open-meteo.com/v1/forecast?latitude=45.664,46.120&longitude=2.985,3.418&daily=sunrise,sunset&timezone=Europe%2FParis&forecast_days=2"
```

Résultat : la réponse est un tableau, un élément par lieu, dans l'ordre demandé. Coordonnées ramenées au point de grille (Aydat : 45.659, 2.993, altitude 837 m). Lever le 2026-12-02 à 08:09, coucher à 17:05 à Aydat.

## 2026-12-02 – Ensembles : portée, membres, poids (6 lacs)

Coordonnées approchées utilisées (à valider à l'étape 2) : Aydat 45.664/2.985 ; Vichy 46.120/3.418 ; Bort-les-Orgues 45.430/2.480 ; Mallet 44.980/3.030 ; Naussac 44.800/3.800 ; Pareloup 44.200/2.750.

Commande (appel à 21 h 24, heure de Paris ; `-H "Accept-Encoding: identity"` pour la taille brute, `--compressed` pour la taille transférée) :

```
curl -s -o ens6.json -w "%{size_download}" "https://ensemble-api.open-meteo.com/v1/ensemble?latitude=45.664,46.120,45.430,44.980,44.800,44.200&longitude=2.985,3.418,2.480,3.030,3.800,2.750&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m&models=ecmwf_ifs025,gfs025&wind_speed_unit=kn&timezone=Europe%2FParis&forecast_days=16"
```

Résultat :
- **Membres** (comptés dans la réponse) : `ecmwf_ifs025` = 51 séries par variable (contrôle sans `memberNN` + `member01`…`member50`) ; `gfs025` = 31 (contrôle + `member01`…`member30`). 246 séries horaires = (51+31) × 3 variables. Concorde avec https://open-meteo.com/en/docs/ensemble-api (51 et 31 membres).
- **Portée** (dernière valeur non nulle, `forecast_days=16`) : ECMWF jusqu'au 2026-12-17 à 03 h (~14,3 jours) ; GFS jusqu'au 2026-12-12 à 15 h (~9,8 jours). Doc : 15 jours et 10 jours. Avec `forecast_days=10`, les deux séries de contrôle vont jusqu'au 2026-12-11 à 23 h (240 heures).
- **Pas de temps** : la doc annonce « 3-hourly » pour les deux modèles ; l'API renvoie pourtant une ligne par heure (384 lignes pour 16 jours). Les valeurs intermédiaires sont probablement interpolées par Open-Meteo : non vérifié.
- **Grille 0,25°** : les points sont ramenés à la grille, Aydat → 45.75/3.0, Vichy → 46.0/3.5, Bort → 45.5/2.5, Mallet → 45.0/3.0, Naussac → 44.75/3.75, Pareloup → 44.25/2.75. Les 6 points restent distincts, mais la maille (~25 km) est grossière pour des lacs de relief : les ensembles disent une tendance, pas un créneau.
- **Poids de la réponse, 6 lacs, 3 variables, 2 modèles** : `forecast_days=16` = 2 550 953 octets bruts (506 944 en gzip) ; `forecast_days=10` = 1 575 398 octets bruts (364 369 en gzip). Le navigateur et Node décompressent seuls (gzip) : compter ~0,4 Mo transférés.

## 2026-12-02 – Déterministe : poids (6 lacs)

Commande : mêmes 6 coordonnées, `https://api.open-meteo.com/v1/meteofrance`, `hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,apparent_temperature,precipitation,cape,weather_code`, `daily=sunrise,sunset`, `models=meteofrance_arome_france_hd,meteofrance_arpege_europe`, `forecast_days=5`.

Résultat : 79 220 octets bruts (10 818 en gzip) ; avec `forecast_days=3` : 51 817 octets bruts. Réponse = tableau de 6 éléments, 16 séries horaires par lieu + `time`. Sur Aydat : `weather_code` AROME 0 valeur non nulle, `cape` AROME 68 valeurs non nulles (portée 2026-12-04 19 h confirmée) ; ARPEGE 116 valeurs pour `weather_code` et `cape`.

## 2026-12-02 – Fréquence des sorties AROME HD et ARPEGE

Sources :
- https://open-meteo.com/en/docs/meteofrance-api, tableau des modèles : AROME France HD, 0,01° (~1,5 km), 2 jours, **mise à jour toutes les 3 heures** ; AROME France 0,025°, 2 jours, toutes les 3 heures ; ARPEGE Europe 0,1° (~11 km), 4 jours, toutes les 6 heures. Résolution temporelle horaire. `cape` listé en J/kg ; la page dit que Météo-France ne publie pas de symbole météo WMO et qu'Open-Meteo dérive le `weather_code` (dont CAPE).
- Point de métadonnées (non documenté sur cette page, trouvé par appel) : `curl -s https://api.open-meteo.com/data/meteofrance_arome_france_hd/static/meta.json` → `"update_interval_seconds":10800`, `"temporal_resolution_seconds":3600`, `last_run_initialisation_time":1796223600` (2026-12-02 15:00 UTC), `last_run_availability_time":1796242836` (2026-12-02 20:20 UTC), `data_end_time":1796410800` (2026-12-04 19:00 UTC). Pour `meteofrance_arpege_europe` : `update_interval_seconds":21600`, run 12:00 UTC disponible vers 16:10 UTC, fin 2026-12-06 19:00 UTC.
- Constat : le run AROME de 15 h UTC n'était disponible qu'à ~20 h 20 UTC (~5 h 20 après l'initialisation) ; ARPEGE ~4 h après. Les données sont donc « horaires » mais renouvelées toutes les 3 h avec plusieurs heures de délai. **Le cadrage disait « mise à jour horaire » : corrigé.**

## 2026-12-02 – Quota et conditions Open-Meteo

Sources : https://open-meteo.com/en/pricing et https://open-meteo.com/en/terms.
- Gratuit : moins de 10 000 appels par jour, 5 000 par heure, 600 par minute (la page tarifs ajoute 300 000 par mois). Limites appliquées par adresse IP et par application.
- Usage gratuit **non commercial seulement** (« You may only use the free API services for non-commercial purposes ») ; sont cités comme non commerciaux : sites ou applications privés ou sans but lucratif, sans abonnement ni publicité. Pas de garantie de disponibilité (page tarifs). Données sous licence CC BY 4.0 : mentionner Open-Meteo dans le pied de page.
- Décompte : un appel = une requête HTTP, mais une requête lourde compte pour plusieurs (page tarifs : plus de 10 variables, ou plus de 2 semaines pour un lieu → décompte fractionnaire, ex. « 2 weeks with 15 weather variables » = 1,5). La doc des ensembles dit que son exemple « is equivalent to 4.0 calls because of factors like long time intervals, the number of locations, variables, or models involved ». **La formule exacte n'est pas publiée** : plusieurs lieux et plusieurs modèles comptent bien davantage qu'un appel, mais de combien n'est pas vérifié. Ordre de grandeur pour la v1 : 2 à 3 requêtes groupées par rafraîchissement, quelques rafraîchissements par jour et par usage personnel, très en dessous de 10 000 même si chaque requête comptait 10 appels. La v2 publique devra mesurer et mettre en cache côté serveur ou passer à l'offre payante.

## 2026-12-02 – Seuil de CAPE pour « risque d'orage » (AROME)

Sources :
- NWS Lincoln (Illinois), https://www.weather.gov/ilx/swop-severetopics-CAPE : moins de 1000 J/kg = instabilité faible, 1000–2500 modérée, 2500–4000 forte, plus de 4000 extrême ; « échelle glissante » selon le lieu et la saison ; la CAPE seule ne détermine pas la formation d'orages.
- Keraunos (association française d'étude des orages), https://www.keraunos.org/climatologie/les-orages-en-france-instabilite.html : en France « la CAPE dépasse rarement 500 J/kg durant les mois d'hiver » ; plus de 2000 J/kg est courant au cœur de la saison orageuse (mi-mai à mi-septembre) ; maximum observé ~5000 J/kg. (Les classes de leur tableau sont dans une image, non lues.)
- Recherche d'un seuil officiel Météo-France : aucune page trouvée. Les grilles varient selon les sources (Keraunos via moteur de recherche : faible < 200, modérée 200–1000, forte 1000–2000 ; Infoclimat : 1000–2500 modérément instable).

Conclusion : **aucune source ne donne un seuil net « orage oui/non »** ; la CAPE mesure un potentiel et dépend de la saison. Les seuils publiés sont « 1000 J/kg = début d'instabilité modérée » (NWS) et « 500 J/kg est rare en hiver » (Keraunos). Règle prudente proposée, **choix à valider par Mathieu, pas un fait** : heure non navigable pour orage si `cape` AROME ≥ 500 J/kg (seuil réglable dans `profile.json`) ; si `cape` est `null`, heure indisponible. Pour ARPEGE : utiliser `weather_code` (orage) en plus du même seuil. À recaler au rodage (faux positifs en été, où 500 J/kg est fréquent sans orage). Une prévision AROME de CAPE est de plus très sensible au profil d'humidité (source secondaire, weatheronline) : pas de précision à l'heure. **Décision de Mathieu (2026-12-02) : seuil fixé à 1000 J/kg**, préféré à 500 pour limiter les faux positifs l'été.

## 2026-12-02 – ntfy : en-têtes de publication

Source : https://docs.ntfy.sh/publish/ (lu le 2026-12-02).
- Titre : `X-Title` (alias `Title`, `ti`, `t`). Priorité : `X-Priority` (alias `Priority`, `prio`, `p`), valeurs 1/`min`, 2/`low`, 3/`default`, 4/`high`, 5/`max`/`urgent`. Lien au clic : `X-Click` (alias `Click`). Étiquettes : `X-Tags`. Markdown : `X-Markdown` ou `Content-Type: text/markdown`.
- Un message de plus de 4096 octets est transformé en pièce jointe.
- Les en-têtes acceptent l'UTF-8, mais certaines bibliothèques non ; en cas de `?` à la place des accents, encoder en RFC 2047 (base64 ou quoted-printable). `fetch` de Node 24 : non testé (aucun envoi fait).
- Non lus : limites de débit de ntfy.sh (la fin de la page n'a pas été lue).

## 2026-12-02 – GitHub Actions : crons

Source : https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows (lu le 2026-12-02).
- « The `schedule` event can be delayed during periods of high loads of GitHub Actions workflow runs » (surtout en début d'heure). Intervalle minimal : 5 minutes. Exécution sur la branche par défaut seulement. UTC par défaut.
- « In a public repository, scheduled workflows are automatically disabled when no repository activity has occurred in 60 days. » Un commit modifiant le `cron` par un utilisateur avec droit d'écriture réactive le workflow. Les commits de `state.json` faits par le workflow comptent-ils comme activité ? **Non vérifié** (à tester, ou prévoir un rappel).
- **Nouveau** : la page documente une clé `timezone` (nom IANA) à côté de `cron` (`timezone: "America/New_York"`). Avec `timezone: "Europe/Paris"`, plus besoin de convertir hiver/été ni de double cron. Cas des heures sautées au passage à l'heure d'été documenté (avance à l'heure valide suivante) ; passage à l'heure d'hiver non décrit. Aucun essai réel fait : à tester avant de s'y fier.

## 2026-12-02 – Étape 2 : coordonnées des lacs (mises à l'eau)

Méthode : Nominatim (`https://nominatim.openstreetmap.org/search?format=jsonv2&q=...`) et Overpass (`https://overpass-api.de/api/interpreter`, objets `leisure=slipway|marina|sports_centre`, `natural=beach`, `sport=sailing…` autour du lieu), lecture seule, User-Agent générique. Détail par lac dans `site/config/lakes.json`.
- Aydat : seul résultat = arrêt de bus « Aydat − Base Nautique » 45.6667, 2.9822 (aucune base cartographiée). Cadrage 45.664, 2.985 à ~400 m. Non vérifié.
- Vichy : cale 46.1277, 3.4154, Club Nautique de Vichy 46.1295, 3.4157. Le cadrage (46.120, 3.418) était vers la plage des Célestins (~900 m au sud).
- Bort-les-Orgues : cale 45.4197, 2.4850 à la plage des Aubazines ; plage de la Siauve 45.4286, 2.5009 ; fiche Cirkwi du lac 45.4169, 2.4834. Le cadrage (45.442, 2.506) était ~3,5 km plus au nord-est.
- **Mallet existe** : base de loisirs Garabit-Mallet (presqu'île du Cheylet, 15320 Val d'Arcomie), https://www.basedeloisirs-garabit-mallet.com/ : école de voile (catamaran, funboard, dériveur), paddle, kayak ; ouverte au public 1er juillet–30 août 2026, samedis de voile 2 mai–17 octobre. OSM : base nautique 44.9229, 3.1122, plage de Mallet 44.9109, 3.1162. Le cadrage (44.95, 3.07) était à ~4 km. Le site ne donne aucune règle pour kite ou wingfoil ; aucune source sur les vents de Mallet.
- Naussac : base nautique 44.7354, 3.8343 (OSM, tags sailing, windsurf, kitesurf, canoë), accord avec le cadrage. Let's Kite (https://lets-kite.com/fr/spots/1180/kitesurf/naussac) donne le spot à 44.7425, 3.8094 et : « Le spot marche par vent de S, SSO, NO » ; N à ESE (dont SE) non praticable ; NE très irrégulier ; niveau d'eau en baisse de mi-été à l'automne.
- Pareloup : lac étendu avec nombreux accès (cales OSM de part et d'autre). Retenu : cale des Vernhes 44.2075, 2.7751. Blog local https://vvanat.fr/blog/lac-de-pareloup-kitesurf/ : spot kite = plage du Caussanel (entre Pont-de-Salars et Salles-Curan, sans coordonnées), vent de sud / sud-sud-est favorable, NO accélère, clapot au-delà de 25 nœuds, lac propriété d'EDF, réglementation « pas encore renseignée » (avis divergents). Base nautique d'Arvieu 44.2077, 2.7109.
- Châteaugay : centre de la commune 45.8502, 3.0851 (Nominatim).

## 2026-12-02 – Balises OpenWindMap / Pioupiou (résolu en partie)

Sources : `curl http://api.pioupiou.fr/v1/live/all` ; https://doc-v1.openwindmap.org/ ; `curl https://api.openwindmap.org/v1/live/2011`.
- `/v1/live/all` renvoie 744 stations (champs `location.latitude/longitude`, `measurements.date`, `wind_speed_avg`, `wind_speed_max`, `wind_heading`, `status.state`). **En-tête `Access-Control-Allow-Origin: *`** : appelable depuis le navigateur. Une station : `/v1/live/<id>`.
- **L'API v1 d'api.pioupiou.fr est dépréciée** (en-têtes `Deprecation: @1794700800` = 2026-11-14 UTC, `Link: <https://api.openwindmap.org/v1/live/all>; rel="successor-version"`). `https://api.openwindmap.org/v1/live/<id>` répond 200, CORS `*`. À utiliser. Unité du vent : voir « Étape 4a » ci-dessous (km/h).
- Licence : https://doc-v1.openwindmap.org/data-licensing (page non lue), attribution demandée dans la réponse : « (c) contributors of the OpenWindMap wind network <https://www.openwindmap.org> ». Limites d'appel : non trouvées.
- Station par lac (distance à la mise à l'eau retenue, 2026-12-02) : Vichy → « VERNET VICHYPARAPENTE » (id 2011) 4,2 km, active, site de parapente (représentativité inconnue) ; Aydat → Puy-de-Dôme Sud (2209) 11,8 km, au sommet, non représentative ; Bort → Niermont 31 km ; Mallet → Brezons 25 km ; Naussac → Tanargue 23 km ; Pareloup → Déco Brunas 32 km : trop loin, `balise: null`. Autres réseaux (Windy, Météo-France, Winds-up…) non explorés.
- Lien public d'une station : https://www.openwindmap.org/PP<id> redirige vers https://www.openwindmap.org/windbird-<id> (200).

## 2026-12-02 – Valeurs du profil proposées (à valider)

- Pluie forte : 10 mm/h (Techniques de l'Ingénieur : faible < 2,5, forte > 10 ; extrait de recherche, page non lue). Une échelle espagnole donne 15 mm/h. Open-Meteo : `precipitation` = cumul de l'heure précédente en mm (https://open-meteo.com/en/docs/meteofrance-api).
- Codes météo d'orage : 95, 96, 97, 99 (tableau WMO de la même page, lu via un résumé automatique ; 96 et 99 seulement pour les modèles avec grêle, AROME/ARPEGE donnent 95 ou 97).
- Température de l'eau par mois : colonne « Avg » du lac d'Aydat sur https://seatemperature.net/lakes/water-temp-in-lac-daydat (modèle propriétaire, origine non précisée) : 6, 5, 8, 10, 12, 17, 19, 19, 15, 12, 7, 6 °C de janvier à décembre. Estimation, non officielle, appliquée à tous les lacs.
- Poids de la note (durée 25, vent au centre 25, écart rafales 20, direction stable 10, temps sec 10, temps de route 10) : proposition sans source, à recaler au rodage.

## 2026-12-02 – Température de l'eau (recherche courte, sujet en attente)

Résultat : **aucune source gratuite exploitable trouvée** pour la température de l'eau des six lacs. La colonne « Avg » de seatemperature.net (estimation mensuelle) reste la seule valeur disponible.

**1. Hub'eau « Température des cours d'eau »** (https://hubeau.eaufrance.fr/page/api-temperature-continu, lue ; appels `.../api/v1/temperature/station?latitude=…&longitude=…&distance=40` et `.../temperature/chronique?code_station=…&sort=desc&size=1`, 2026-12-02)
- Cours d'eau uniquement (la page ne cite aucun plan d'eau). 873 stations au total, 53,7 millions de mesures. CORS : `Access-Control-Allow-Origin: *`. Mesure : capteurs automatiques, pas de temps variable (de la minute à quelques heures). Délai de mise à jour : la page se contredit (« trimestriel » et « synchronisé en temps réel depuis 2022 »), non tranché. CGU et licence : non lues (la page renvoie vers les CGU sans les reproduire). Limite : 20 000 enregistrements par requête, URL ≤ 2 083 caractères.
- Stations les plus proches de la mise à l'eau (distance à vol d'oiseau) et date de leur dernière mesure :
  - Aydat : Couze Chambon à Chambon-sur-Lac 14,4 km (2025-08-05) ; Couze Pavin 15,1 km (2014) ; Sioule à Mazaye 16,2 km (2025-08-05).
  - Vichy : Jolan à Cusset 5,9 km (2017-12-21) ; Besbre 20,1 km (2020) ; Bouble 20,9 km (2016). Aucune station sur l'Allier dans 40 km autour de Vichy : le Jolan est un petit affluent, non représentatif.
  - Bort : Sumène 20,0 km (2026-02-03) ; Tarentaine 21,2 km (2025-08-05) ; Rhue 24,9 km (2018).
  - Mallet : ruisseau de la Roche 10,4 km (2020) ; Épie 15,3 km (2021) ; Alagnon 25,5 km (2017).
  - Naussac : Chapeauroux à Pierrefiche 8,2 km (2026-09-16) ; Liauron 9,3 km (2026-05-04) ; Loire à Goudet 18,7 km (2026-07-23). Rivières de montagne, pas la retenue.
  - Pareloup : Viaur à Ségur 11,1 km (2025-06-25) ; Tarn 19,5 km (2025-10-30) ; Aveyron 19,9 km (2025-06-25).
- Aucune station n'est dans un lac, aucune n'a de mesure datant de moins de deux mois (la plus récente : 2026-09-16, soit 2,5 mois). Une rivière (courant, ombre, altitude, débit) ne représente pas un lac ou une retenue en surface. Inutilisable.

**2. Eaux de baignade** : aucune API Hub'eau de ce type trouvée (la liste Hub'eau cite « Surveillance des eaux littorales », contenu non lu). Le jeu data.gouv.fr « Qualité des eaux de baignade » (https://www.data.gouv.fr/datasets/qualit-des-eaux-de-baignade/) est archivé, ne contient qu'un PDF de 246 octets, sans mention de température, licence non précisée. Le site baignades.sante.gouv.fr n'a pas été consulté. Saison de contrôle, publication éventuelle de la température et fréquence : non vérifiées (aucune source lue), donc aucune source utilisable.

**3. Copernicus** : produit « Lake Surface Water Temperature 2016-présent, 1 km, tous les 10 jours, quasi temps réel » du service Global Land (https://land.copernicus.eu/api/en/products/temperature-and-reflectance/lake-surface-water-temperature-near-real-time-v1-0-1km). Couverture : ~1 000 lacs mondiaux, liste non consultée donc présence des six lacs non vérifiée (de petits lacs comme Aydat ou une gorge étroite comme Bort sont improbables à 1 km). Inscription et délai : non vérifiés. Une valeur par décade, trop lente et trop grossière pour une aide à la décision quotidienne. Le jeu du Climate Data Store a environ 6 mois de retard. Non retenu.

## 2026-12-02 – Étape 4a : `daily` et `timeformat=unixtime`, unité de la balise, poids réels

Appels en lecture (api.open-meteo.com/v1/meteofrance, ensemble-api.open-meteo.com/v1/ensemble, api.openwindmap.org), Aydat 45.6667/2.9822 et Vichy 46.1277/3.4154, vers 21 h 40 heure de Paris.

**`daily` avec `timeformat=unixtime`**
- `daily=sunrise,sunset&timeformat=unixtime` renvoie de vrais instants UTC en secondes (`daily_units` : `"unixtime"`), par exemple lever 1796195364 (2026-12-02 07:09:24 UTC = 08:09 Paris) et coucher 1796227524 (16:05:24 UTC = 17:05 Paris), valeurs **identiques avec ou sans** `timezone=Europe/Paris`.
- Sans `timezone` : `timezone":"GMT"`, `utc_offset_seconds":0`, `daily.time` = minuit UTC (1796169600). Avec `timezone=Europe/Paris` : `utc_offset_seconds":3600`, `daily.time` = minuit Paris, et `hourly.time` aussi décalé d'un seul décalage (cause du défaut d'heure d'été constaté par le tech-lead). **Choix : ne pas envoyer `timezone`** ; `openmeteo.js` classe lever et coucher par jour de Paris avec `jourLocal(lever)`.
- Avec plusieurs modèles, les clés `daily` sont suffixées par modèle (`sunrise_meteofrance_arome_france_hd`, `sunrise_ecmwf_ifs025_ensemble`, `sunrise_ncep_gefs025`) ; valeurs du même ordre (à quelques secondes près entre modèles). L'API d'ensemble fournit aussi `daily=sunrise,sunset` (grille 0,25° : décalage de quelques secondes). Le soleil des ensembles couvre les jours au-delà du déterministe.
- Un seul lieu demandé : la réponse est un objet, pas un tableau (gérer les deux).
- Sans `wind_speed_unit=kn`, l'API répond en km/h (`hourly_units` : `"km/h"`) : `openmeteo.js` refuse toute réponse dont l'unité du vent n'est pas `kn`.

**Dates passées (`start_date`/`end_date`)**
- `/v1/meteofrance` accepte des dates passées dans une fenêtre glissante (message d'erreur : « start_date is out of allowed range from 2026-08-31 to 2026-12-17 » ; la date du 2026-03-28 est refusée) : le changement d'heure de **mars 2026 n'est pas enregistrable**, celui du 25 octobre 2026 (journée de 25 h) l'est ; AROME et ARPEGE y donnent des valeurs non nulles. Fixture `tests/fixtures/openmeteo-deterministe-dst.json`. À renouveler avant la sortie de la fenêtre (fin février 2027) : le changement d'heure de mars 2027 sera rejouable en direct.
- `/v1/ensemble` accepte la même date passée mais renvoie `null` partout pour le 24–26 octobre 2026 (fixture `openmeteo-ensemble-dst.json`, utile comme cas « tout indisponible »).
- Une requête d'ensemble avec **un seul modèle** renvoie des clés **sans suffixe de modèle** (`wind_speed_10m_member01`) ; `openmeteo.js` demande toujours les deux modèles.

**Balise OpenWindMap, unité**
- Doc https://doc-v1.openwindmap.org/api/live/ (lue le 2026-12-02) : vitesses en **km/h** (« divide by 1.852 for converting to knots »), moyenne sur les 4 minutes avant `measurements.date` ; `wind_heading` en degrés, « 0° means the wind is blowing from North » (donc direction d'où vient le vent, même convention que Open-Meteo) ; dates ISO 8601 UTC ; `status.state` : `on`, `off` (arrêtée) ou `null`.
- Appel `https://api.openwindmap.org/v1/live/2011` (21:42 UTC) : `wind_speed_avg` 3, `wind_speed_max` 4.25, `wind_speed_min` 2.25, `wind_heading` 180, date 2026-12-02T21:40:50.000Z, `state` « on ». Conversion : 3 km/h = 1,62 nd. Fixture `tests/fixtures/openwindmap-balise.json`. Le fichier contient `attribution` (« (c) contributors of the OpenWindMap wind network ») à reprendre dans le pied de page.

**Poids réels (6 lacs, valeurs de `lakes.json`, requêtes de `construireUrls`, sans compression)**
- Déterministe, 4 jours, 8 variables + soleil : 59 925 octets.
- Ensemble, 11 jours (`ensemble_portee_jours` + 1), `wind_speed_10m,wind_direction_10m,cape` + soleil : 1 691 750 octets (environ 0,4 Mo en gzip d'après les mesures précédentes). Dépasse le tiers du quota de `localStorage` (~5 Mo) : cache à surveiller (voir rapport).
- `forecast_days` : un jour de plus que nécessaire, la réponse étant en UTC (un appel juste après minuit à Paris commence encore la veille).
- Fixtures : 2 lacs, 3 jours, ensembles tronqués à 5 membres par modèle (contrôle + member01..04) ; 751 à 30 278 octets par fichier.

## 2026-12-03 – Tendances multi-modèles : portée des déterministes, Previous Runs, coût

Appels réels (point Aydat 45.6667/2.9822 de `lakes.json`, `wind_speed_unit=kn`, `timeformat=unixtime`, `forecast_days=16`, vers 7 h UTC le 2026-12-03 ; script de mesure dans le dossier temporaire, rien dans le dépôt). Portée = dernière valeur non nulle de `wind_speed_10m`, comptée depuis l'appel. Docs : pages par fournisseur de https://open-meteo.com/en/docs (dwd-api, ecmwf-api, gfs-api, gem-api, ukmo-api, meteofrance-api, previous-runs-api), lues le 2026-12-03. Attention : le tableau de la page générale `/en/docs` ne donne que des fourchettes par fournisseur, inutilisables ; utiliser les pages par fournisseur.

| `models=` | Résolution (doc) | Portée constatée (appel) | Doc | Previous Runs (appel) |
|---|---|---|---|---|
| `meteofrance_arome_france_hd` | 0,01° (~1,5 km) | jusqu'au 2026-12-05 18 h UTC, ~1,9 j (`meta.json` : fin 19 h UTC) | 2 j | day1 seulement (day2 vide) |
| `icon_d2` | 2,1 km | ~1,9 j | 48 h | non testé |
| `meteofrance_arpege_europe` | 0,1° (~11 km) | ~3,9 j (2026-12-07 18 h UTC) | 4 j | day1 à day3 (day4+ vide) |
| `meteofrance_arpege_world` | 0,25° (~25 km) | ~3,9 j, mêmes valeurs de fin | 4 j | non testé |
| `icon_eu` | 6,5 km, horaire puis 3 h après 78 h | ~4,7 j (12-08 12 h UTC) | 5 j | day1 à day4 (day5+ vide) |
| `icon_global` | 13 km, horaire puis 3 h après 78 h | ~7,2 j (12-11 00 h UTC) | 7,5 j | day1 à day6 (day7 vide) |
| `ukmo_global_deterministic_10km` | 0,09° (~10 km) | ~6,7 j (12-10 12 h UTC) | 7 j | non testé |
| `gem_global` | 0,15° (~15 km), 3 h interpolé en 1 h | ~9,7 j (12-13 12 h UTC) | 10 j | non testé |
| `ecmwf_ifs025` | 0,25°, 3 h puis 6 h après 144 h | ~14,3 j | 15 j | day1 à day7 |
| `ecmwf_ifs` (HRES 9 km) | 9 km (O1280), horaire 90 h, 3 h, 6 h après 144 h | ~14,7 j | 15 j | non testé |
| `ecmwf_aifs025_single` | 0,25°, 6 h | ~14,9 j | 15 j | non testé |
| `gfs_seamless` / `gfs013` | 0,11° (~13 km), horaire puis 3 h après 120 h | ~15,1 j | 16 j | `gfs_seamless` : day1 à day7 |

- **Question clé : déterministes à J+9 ou plus** : `gem_global` (~9,7 j), `ecmwf_ifs025`, `ecmwf_ifs` (HRES 9 km), `ecmwf_aifs025_single`, `gfs_seamless` (~15 j). Aucun modèle européen régional (AROME, ARPEGE, ICON-EU) n'y arrive ; ICON global et UKMO s'arrêtent à ~7 j. Les `*_seamless` de KNMI, DMI et MET Norway renvoient la même fin que ECMWF (~14,7 j) : ce sont des raccordements, pas des modèles propres (non vérifié pour chacun). `gfs025` répond sans erreur mais **que des `null`** pour le vent (c'est le jeu de variables de pression) : utiliser `gfs_seamless` ou `gfs013`. Il n'existe pas de `meteofrance_arpege_world` dans `/data/.../meta.json` (404) alors que le nom est accepté par l'API.
- **Les ensembles déjà utilisés restent distincts** : ECMWF et GFS déterministes ci-dessus sont les « contrôles » à grille grossière, sans dispersion.
- **« WRF 9 km »** : `models=wrf` et `models=wrf9km` sont refusés (« Cannot initialize MultiDomains from invalid String value »), et aucun WRF n'est dans la liste de modèles de la page Previous Runs. WRF est un modèle diffusé sous forme de cartes par Meteociel (WRF-NMM Europe 0,1° ~10 km, WRF-ARW 0,08°, générés par le site lui-même, https://www.meteociel.fr/modeles/wrfarw.php?map=10) ; la recherche web n'a trouvé **aucune API documentée**, seulement un jeu data.gouv.fr d'Infoclimat (WRF-NMM 5 km France, licence « non spécifiée », https://data.gouv.fr/en/datasets/modelisation-numerique-pour-la-prevision-meteorologique-wrf-nmm). Conclusion : rien de légal et documenté à intégrer ; ne pas scraper. Non vérifié : conditions d'usage de Meteociel et d'Infoclimat.
- **Résolution AROME HD** : doc Open-Meteo « 0.01° (~1.5 km) », 2 jours, mise à jour toutes les 3 h (https://open-meteo.com/en/docs/meteofrance-api). Le « 1,3 km » vient de Météo-France (non vérifié ici, la doc Open-Meteo ne le dit pas). Portée réelle de ce matin : fin au 2026-12-05 18 h UTC (les anciens constats donnaient ~2,5 j le soir : la portée varie avec le run).

**Previous Runs API** (https://previous-runs-api.open-meteo.com/v1/forecast, doc https://open-meteo.com/en/docs/previous-runs-api)
- Doc : « supports the same models as the Weather Forecast API » ; variables avec décalages `_previous_day1` à `_previous_day7` (day0 = run courant) ; « Most models are archived from January 2024 » ; pour les modèles à court horizon seuls les décalages dans l'horizon sont remplis. La page ne cite pas rafales ni CAPE.
- Constaté (appels) : `wind_speed_10m`, `wind_gusts_10m`, `wind_direction_10m` et `cape` sont fournis en `_previous_dayN` pour AROME HD et ARPEGE Europe ; `weather_code_previous_day1` AROME = vide (comme `weather_code` AROME). Rafales `previous_day1` ECMWF IFS 0,25° = vides, CAPE `previous_day1` ECMWF = vide (les rafales du run courant existent) : **pas de rafales d'archive pour ECMWF**.
- Sens de `_previous_dayN` : la prévision faite N jours avant l'heure visée. **Maximum 7 jours d'avance** : on ne peut pas retrouver ce que disaient les modèles à J-10, ni J-9 ou J-8. Seuls ECMWF IFS 0,25° et GFS atteignent day7 (ICON global jusqu'à day6, ICON-EU day4, ARPEGE day3, AROME day1).
- Profondeur dans le passé (appel d'un seul jour, `start_date`) : ICON-EU et ICON global rempli au 2024-02-01 ; GFS au 2024-02-01 ; ECMWF IFS 0,25° vide au 2024-02-01 mais rempli au 2025-02-01 ; **AROME HD et ARPEGE Europe rempli seulement depuis août 2026** (2026-07-01 : vent vide, CAPE rempli ; 2026-08-15 : tout rempli) → environ 4 mois d'archive, cohérent avec la fenêtre du constat du 2026-12-02. `past_days=92` et `past_days=400` acceptés (200).
- **Plusieurs lacs et plusieurs modèles dans un appel : oui** (6 lacs, 4 modèles, réponse en tableau de 6 éléments, séries suffixées `_previous_day1_<modele>`). Le suffixe vient après le décalage.
- Conséquence : l'API peut remplacer le stockage de l'historique de nos propres prévisions pour des échéances jusqu'à 7 jours, à condition d'utiliser ECMWF et GFS (ou ICON) ; l'historique AROME à J-2 n'existe pas (day1 seul), donc l'évolution à J-2 d'AROME doit être stockée par nous si on la veut.

**Coût (en-tête `X-RateLimit-Cost`, présent ; appels de 7 h UTC, 6 lacs de `lakes.json`, 3 variables vent/rafales/direction)**
- 4 modèles (AROME HD, ARPEGE Europe, ICON-EU, ECMWF IFS 0,25°), `forecast_days=10`, **sans** previous : coût 7,2 (99 Ko bruts), identique sur `api.open-meteo.com` et `previous-runs-api`.
- Même requête avec `previous_day1..5` (18 variables) : **43,2** (534 Ko) ; avec en plus `past_days=7` : **52,5** (860 Ko). Vent seul (`wind_speed_10m` + 5 décalages) : 14,4 (189 Ko).
- Références : 1 lac, 1 modèle, 10 j, 1 variable = 1,0 ; 6 lacs, 1 modèle, 3 variables = 6,0. Le coût croît avec lieux × variables × modèles, mais pas strictement (7,2 pour 4 modèles contre 6,0 pour 1). `past_days=400` pour 1 lac, 1 variable : 2,86 ; `past_days=92` : 1,0.
- Ordre de grandeur : ~43 par rafraîchissement complet, soit 230 rafraîchissements avant 10 000 par jour ; aucun problème pour un usage personnel, à surveiller en v2. Limite par minute (600) visible dans `X-RateLimit-Limit`/`-Window` (600 sur 60 s).

## 2026-12-03 – Refonte tendances (lot 2) : coût réel de R1 et R2, recopie de previous_dayN

Appels réels vers 20 h UTC, 6 lacs de `lakes.json`, `wind_speed_unit=kn`, `timeformat=unixtime`, sans `timezone`, URL construites par `construireUrls` (`site/src/openmeteo.js`), en-tête `X-RateLimit-Cost` (`curl -D`).
- **R1** `https://api.open-meteo.com/v1/forecast`, 7 modèles (`meteofrance_arome_france_hd, meteofrance_arpege_europe, icon_eu, icon_global, ecmwf_ifs, gfs_seamless, gem_global`), `hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,precipitation,cape,weather_code`, `daily=sunrise,sunset`, `forecast_days=10` : **coût 37,8**, 352 519 octets (curl sans compression demandée), 240 heures par série. Clés `<variable>_<identifiant>` (`wind_speed_10m_icon_eu`) et `sunrise_<identifiant>` dans `daily`, 10 jours pour chacun des 7 modèles.
- **R2** `https://previous-runs-api.open-meteo.com/v1/forecast`, 6 modèles (sans AROME), `hourly=wind_speed_10m_previous_day1..7,wind_direction_10m_previous_day1..7`, `forecast_days=7` : **coût 50,4**, 408 171 octets, 168 heures. Clés `wind_speed_10m_previous_day<N>_<identifiant>` (le décalage vient avant le modèle). Pas de `daily` demandé.
- Total d'un rafraîchissement complet : 88,2 appels décomptés (limite de 600 par minute : au plus 6 rafraîchissements complets par minute et par IP) ; sur 10 000 par jour, environ 113 rafraîchissements complets possibles. Avec les caches de 3 h (R1) et 6 h (R2) : au plus 8 R1 et 4 R2 par jour et par navigateur, soit ~500 appels décomptés par jour et par navigateur. Le script d'alertes (2 passages par jour) : ~176.
- **`previous_dayN` recopie le run courant quand l'instant T − N jours est futur.** Comparaison de R1 et R2 (Aydat, mêmes heures) : pour chaque modèle et chaque N, les valeurs de `previous_dayN` redeviennent identiques au run courant à partir d'une heure fixe, et le restent jusqu'à la fin de la période (dernière heure différente : 2026-12-04 11 h UTC pour N = 1, 2026-12-05 11 h pour N = 2, etc., soit +24 h par décalage ; le run courant était celui de 12 h UTC). Ex. ECMWF IFS : N = 1, 136 valeurs identiques sur 168 ; N = 7, 4 sur 168. L'API ne renvoie pas `null` pour ces heures : un décalage N ≤ k (jour J+k) ne doit jamais entrer dans la tendance (règle côté `core.js`).
- Portée des décalages (valeurs non nulles, appel du jour) : ARPEGE Europe N = 1 à 3 (N ≥ 4 vide) ; ICON-EU N = 1 à 4 ; ICON global N = 1 à 6 ; ECMWF IFS, GFS seamless et GEM N = 1 à 7. `openmeteo.js` n'émet pas de série pour un décalage entièrement vide.
- Trous des champs d'orage dans R1 (valeurs nulles là où le vent existe) : `weather_code` d'AROME nul sur 67 heures sur 67 ; `cape` de GEM nul sur 213 heures sur 240 (rempli seulement sur ~27 h, soit 24–48 h selon l'heure d'appel) ; `weather_code` de GEM rempli partout ; aucun autre trou pour `cape`, `weather_code`, rafales, température, précipitation chez les 6 autres séries. Règle de retrait dans `openmeteo.js` (sécurité orage, décision du chef de projet 2026-12-03) : un champ d'orage n'est retiré que s'il est vide sur une fin de série continue (de la première heure vide à la dernière heure où le vent est connu) ou entièrement ; un trou isolé au milieu garde le champ (heure « indéterminée » dans `core.js`). Champ absent = non fourni, ignoré par `core.js`.
- Pas de trou horaire : chaque série livre une valeur toutes les heures (240 en R1, 168 en R2), les pas de 3 h ou 6 h sont interpolés par Open-Meteo (déjà noté le 2026-12-03 ci-dessus) ; le test de `tests/openmeteo.test.mjs` vérifie le pas de 3 600 s.
- Fixtures enregistrées (`node tools/enregistrer-fixtures.mjs`, 2 lacs) : `openmeteo-courant.json` (6 jours, 62,9 Ko), `openmeteo-historique.json` (`forecast_days=4`, 83,8 Ko), `openmeteo-courant-dst.json` (`start_date=2026-10-24`, `end_date=2026-10-26`, journée de 25 h, 36,6 Ko : `/v1/forecast` accepte la date passée pour les 7 modèles, ce qui n'était constaté qu'avec `/v1/meteofrance`).

**R1 à 11 jours** (`forecast_days` = `previsions.portee_jours` = 11, J à J+10 inclus ; appel du 2026-12-03 ~20 h UTC, 6 lacs) : coût **37,8** (inchangé par rapport à 10 jours), 387 626 octets, 264 heures. Heures de jour de J+10 (2026-12-13, 9 h de jour), vent et direction connus, Aydat : ECMWF IFS 9/9, GFS seamless 9/9, **GEM 5/9** (dernière valeur 12-13 12 h UTC), ICON global 0/9 (fin 12-11), ICON-EU 0/9 (12-08), ARPEGE 0/9 (12-07), AROME 0/9 (12-05). Seuls ECMWF IFS et GFS couvrent J+10 entièrement ; la fin de GEM varie avec l'heure de l'appel.

## 2026-12-04 – Commentaire d'analyse : pression au niveau de la mer, disponibilité, coût, règles proposées

Appels réels du 2026-12-04 (matin, Aydat 45.6667/2.9822, altitude du modèle 864 m, `timeformat=unixtime`, `wind_speed_unit=kn`) ; coûts par `X-RateLimit-Cost` avec les 6 lacs de `lakes.json`. Doc : https://open-meteo.com/en/docs/meteofrance-api (lue le 2026-12-04) : `pressure_msl` / `surface_pressure` = « Atmospheric air pressure reduced to mean sea level (msl) or pressure at surface », hPa, instantané ; `cloud_cover` = « Total cloud cover as an area fraction », %. Elle ne dit pas quels modèles Météo-France les fournissent.

### Disponibilité de `pressure_msl` (R1, 7 modèles, 11 jours, dernière valeur non nulle)

| Modèle | `pressure_msl`, `surface_pressure`, `cloud_cover` | Fin constatée | Previous Runs `pressure_msl_previous_dayN` |
|---|---|---|---|
| `meteofrance_arome_france_hd` | **absents (0 valeur sur 264)**, aussi en appel isolé et sur `/v1/meteofrance` ; la température du même appel est remplie | – | vide (day1 à day7) |
| `meteofrance_arpege_europe` | oui | 12-08 06 h UTC (~+3,9 j) | day1 à day3 |
| `icon_eu` | oui | 12-09 00 h UTC (~+4,6 j) | day1 à day4 |
| `icon_global` | oui | 12-11 12 h UTC (~+7,1 j) | day1 à day6 |
| `gem_global` | oui | 12-14 00 h UTC (~+9,6 j) | day1 à day7 |
| `ecmwf_ifs` | oui | 12-14 23 h UTC (fin de la demande, 11 j) | day1 à day7 |
| `gfs_seamless` | oui | 12-14 23 h UTC (fin de la demande, 11 j) | day1 à day7 |

- Les trois variables ont exactement la même couverture pour chaque modèle. **Aucune pression ni nébulosité pour AROME HD** ; `meteofrance_arome_france` (non HD) les fournit (48 valeurs sur 48 en appel de 2 jours), mais ce modèle n'est pas utilisé dans le projet. Pour J à J+3, la pression vient donc d'ARPEGE (puis ICON-EU, etc.).
- Les décalages `previous_dayN` ont la portée habituelle de chaque modèle (identique au constat du 2026-12-03). Même piège : un décalage N ≤ k recopie le run courant (voir l'entrée du 2026-12-03).
- `surface_pressure` est inutilisable ici : elle dépend de l'altitude (Aydat : ECMWF 931,6 hPa contre 1033,0 hPa au niveau de la mer le même instant). **Utiliser `pressure_msl`.** Écart entre lacs, même instant, ECMWF IFS : 1034,0 à 1036,2 hPa (6 lacs, altitudes 248 à 947 m) ; GFS 1034,8 à 1035,7 : au plus ~2 hPa, donc **un seul point suffit pour la pression**.
- `pressure_msl` suit le pas du modèle puis est interpolée à l'heure (voir 2026-12-03) : ECMWF IFS horaire jusqu'à 90 h, 3 h jusqu'à 144 h, 6 h au-delà. Une tendance sur 3 h n'a donc de sens que jusqu'à ~J+3 ; au-delà, seule la tendance sur 24 h est fiable (déduction de la doc du 2026-12-03, non mesurée sur la pression).
- `past_days=1` accepté : permet la valeur de la veille 12 h pour la tendance sur 24 h du jour J (sinon les heures du matin n'ont pas de t − 24 h).

### Coût (`X-RateLimit-Cost`, 6 lacs)

| Requête | Coût | Poids brut |
|---|---|---|
| R1 actuelle (7 modèles, 7 variables, `daily`, 11 jours) | 37,8 | 390 025 o |
| R1 + `pressure_msl` | **42,0** (+4,2) | 462 441 o (+72 Ko) |
| R1 + `pressure_msl` + `cloud_cover` | 46,2 (+8,4) | 505 766 o |
| R2 actuelle (6 modèles, vent + direction `previous_day1..7`, 7 jours) | 50,4 | 410 945 o |
| R2 + `pressure_msl_previous_day1..7` | 75,6 (+25,2) | 709 924 o |
| R2 + `pressure_msl_previous_day1..3` | 61,2 (+10,8) | 543 931 o |
| **R3 : 1 point (Aydat), 6 modèles sans AROME, `pressure_msl`, 11 jours** (+ `past_days=1`) | **1,0** | 13 776 o (15 047 avec `past_days=1`) |
| R3 pour les 6 lacs, `past_days=1` | 6,0 | 90 398 o |

Recommandation : requête R3 à part (1 point, `pressure_msl` seule, `past_days=1`, cache 3 h) = coût 1,0 contre +4,2 dans R1 ; pas de pression dans R2 (l'évolution de la prévision de pression n'est pas nécessaire aux règles ci-dessous). `cloud_cover` : non retenue en v1 (+4,2, modèles très divergents d'un jour à l'autre, par exemple 0 à 51 % le 12-05 ; la pluie de R1 suffit). Écart à la règle « une requête groupée pour tous les lacs » : à valider (la pression varie de ~2 hPa entre lacs, mesuré ci-dessus).

> **Validation en ligne du 2026-12-04 (voir `docs/sources-commentaire.md`)** : haute pression corrigée à **≥ 1015 hPa** (Infoclimat, Futura-Sciences, Météo Paris ; non 1020), basse pression corrigée à **< 1013 hPa** (Futura-Sciences ; non 1010) ; 1,6 hPa en 3 h validé (Met Office) ; seuils sur 24 h (±2, ±5), 5 nœuds, 1 mm, 5 hPa, 4 nœuds restent des **choix sans source** ; 90° étayé par un exemple de front froid (Penn State) ; graduations des baromètres anciens introuvables ; « anticyclone en place » réservé à ≥ 1025 hPa, stable et sec. Les valeurs du tableau « Jeu de règles proposé » ci-dessous sont **remplacées** par celles de `docs/sources-commentaire.md` en cas d'écart.

### Sources pour les règles (lues le 2026-12-04)

- Météo-France, https://meteofrance.com/meteo-a-z/quest-ce-que-la-pression-atmospherique : « Au niveau de la mer, la pression moyenne est de 1 013,25 hectopascals » ; isobares tracées tous les 5 hPa, isobare de référence 1 015 hPa ; « anticyclone : un centre de haute pression », « dépression : un centre de basse pression » ; « le plus souvent, le temps est à la pluie lorsque la pression est basse » ; « une pression atmosphérique élevée est synonyme de temps calme » (en hiver, souvent brouillard et nuages bas) ; une baisse rapide fait courir le risque de vent et de mauvais temps ; le vent est d'autant plus fort que la pression change vite d'un endroit à l'autre. **Aucune valeur en hPa ne sépare haute et basse pression** (seuls repères : 1013,25 ; extrêmes 951,8 et 1049,7 hPa).
- Met Office, glossaire marine, https://weather.metoffice.gov.uk/guides/coast-and-sea/glossary : « Rising (or falling) slowly » = 0,1 à 1,5 hPa en 3 h ; « rising (or falling) » = 1,6 à 3,5 ; « quickly » = 3,6 à 6,0 ; « v. rapidly » = plus de 6,0, toujours « in the preceding three hours ».
- Met Office, https://weather.metoffice.gov.uk/learn-about/met-office-for-schools/other-content/other-resources/understanding-weather : anticyclone, « the winds tend to be light and blow in a clockwise direction », « the air is descending, which stops the formation of clouds » ; dépression, « the weather in a depression is often cloudy, wet and windy » ; front froid : « a rise of pressure », « a change in wind direction », pluie sur 100 à 200 km avant ou après, « some cold fronts give only a shower at the front, while others give no precipitation » ; front chaud : « a steadying of the barometer (pressure will stop falling) », la pluie cesse ensuite. Le sens de la rotation du vent (virer ou reculer) n'est pas donné par cette page (un résumé de recherche attribue au factsheet n° 10 du Met Office « backs slightly ahead of front, veers sharply on passage » : PDF non lisible ici, **non vérifié**).
- WMO code 0200 / BUFR 0-10-063 (https://codes.wmo.int/bufr4/codeflag/0-10-063) : tendance de pression sur 3 h, classes de stable (4) à hausse ou baisse ; pas de seuil chiffré de « stable » trouvé (pour les stations automatiques : 2 si positif, 7 si négatif, 4 si identique). **Pas de seuil de « stable » sourcé** : à choisir.
- Météo-France, https://meteofrance.com/actualites-et-dossiers/comprendre-la-meteo/quest-ce-quune-perturbation : « une perturbation atmosphérique désigne un temps nuageux, pluvieux et venté » ; air doux et humide enroulé autour d'une dépression. Le passage sur la baisse de pression avant la perturbation n'a pas pu être lu (page de 297 000 caractères, texte illisible au-delà de 100 000) ; le résumé de recherche (« à l'avant d'une perturbation la pression baisse et le vent tend à s'établir ou se renforcer ») n'est **pas vérifié** sur la page.
- « Bombe météorologique » = baisse d'au moins 24 hPa en 24 h **de la pression centrale d'une dépression** (Universalis, Futura-Sciences ; Météo-France préférerait « creusement explosif ») : ne concerne pas la pression en un point, **ne pas utiliser** comme seuil.
- **Aucune source trouvée** donnant un seuil en hPa sur 24 h pour une baisse « marquée » en un point, ni pour « haute » et « basse » pression. Ces seuils sont donc des choix, calibrés ci-dessous sur la climatologie locale.

### Climatologie locale (pour caler les seuils)

Aydat, ECMWF IFS 0,25° `pressure_msl_previous_day1` (prévision de la veille), 2025-01-01 au 2026-11-30, appel `previous-runs-api` (coût 5,0) ; valeurs de 11 h UTC (699 jours) et toutes heures pour la variation sur 3 h.
- Niveau : p5 1002,7 ; p10 1009,0 ; p25 1014,1 ; p50 1018,9 ; p75 1022,4 ; p90 1025,6 ; p95 1027,4 hPa. Part des jours : < 1005 hPa 6 % ; < 1013 19 % ; ≥ 1020 41 % ; ≥ 1025 13 % ; ≥ 1030 2 %.
- Variation sur 24 h (valeur absolue) : médiane 3,0 ; p75 5,6 ; p90 8,3 ; p95 10,3 hPa. Signée : p5 −8,0 ; p10 −6,1 ; p90 +6,2 ; p95 +8,4.
- Variation sur 3 h (valeur absolue, toutes heures) : médiane 0,70 ; p90 1,80 ; p99 3,30 hPa. Le niveau « quickly » du Met Office (≥ 3,6 hPa en 3 h) est donc quasi inexistant à Aydat en prévision de modèle : n'employer que les deux premiers niveaux.
- La pression du jour (1033 à 1037 hPa en J à J+3) est au-dessus du p98 de cette période.

### Jeu de règles proposé (1 à 3 phrases, toujours précédées de « Analyse automatique »)

Données par lac et par jour : `pressure_msl` à 12 h de Paris (R3) pour chaque modèle qui couvre toutes les heures de jour ; vent moyen 9–18 h, direction moyenne circulaire 9–18 h, pluie du jour (R1). Les modèles qui ne couvrent pas le jour sont ignorés (jamais complétés) ; sans aucun modèle, pas de phrase. Les valeurs citées sont la médiane et l'étendue des modèles.

| Élément | Règle proposée | Valeur | Source | À valider par Mathieu |
|---|---|---|---|---|
| Niveau « haute pression » | pression médiane ≥ seuil | **1020 hPa** (≈ 41 % des jours) ; « forte » ≥ 1025 (13 %) | Repère 1013,25 (Météo-France) ; seuils non fournis par les sources, calés sur la climatologie locale | Oui : valeurs choisies |
| Niveau « basse pression » | pression médiane < seuil | **1010 hPa** (≈ 12 % des jours) ; « très basse » < 1005 (6 %) | idem | Oui |
| Entre les deux | « pression moyenne » : ne rien dire de plus que le chiffre | 1010 à 1020 | – | Oui |
| Tendance sur 24 h | variation de la médiane entre le jour et la veille à midi : hausse ≥ +2, baisse ≤ −2, stable entre ; « marquée » si ≥ 5 en valeur absolue | **±2 hPa** (≈ 3 hPa = médiane de la variation) ; **marquée ±5** (≈ p75) | Pas de seuil source sur 24 h ; la mesure de 3 h du Met Office (« slowly » 0,1–1,5 ; « quickly » 3,6–6) donne l'esprit | Oui : valeurs choisies |
| Tendance sur 3 h | citée seulement J à J+3 (pas horaire au-delà) : ≥ 1,6 hPa en 3 h dit « en baisse (ou hausse) sensible » | **1,6** ; ≥ 3,6 « rapide » presque jamais atteint | Met Office, glossaire marine | Oui : l'utiliser ou non |
| Pression et vent | pression élevée et vent prévu moyen < 5 nœuds → « vent faible » ; la phrase **reprend le vent prévu**, jamais un vent déduit de la pression | 5 nœuds | Météo-France (« temps calme »), Met Office (« winds tend to be light ») ; le gradient de pression entre deux points n'est pas calculé (un seul point) | Oui : seuil de 5 nœuds |
| Nébulosité | pas en v1 | – | – | Oui : écartée |
| Zone perturbée probable | **tous** vrais : baisse sur 24 h ≤ −2 (au moins « baisse »), **pluie** ≥ seuil (reprendre `pluie_seche_mm` du profil, ou 1 mm/jour) dans **plus de la moitié** des modèles couvrants (majorité stricte ; sinon « possible »), et au moins 2 modèles couvrants (corrigé le 2026-12-04 pour suivre `docs/sources-commentaire.md` §4) | −2 hPa ; 1 mm | Météo-France (perturbation = temps nuageux, pluvieux et venté ; basse pression et pluie) ; Met Office (dépression : nuageux, pluvieux, venteux) | Oui : seuil de pluie, nombre de modèles |
| Rotation du vent | secteur (8 directions) de la direction moyenne de jour, comparé à la veille, **seulement si le vent moyen des deux jours ≥ 5 nœuds** ; « tourne » si l'écart ≥ 90° | 5 nœuds ; 90° | Met Office : un front froid s'accompagne d'un changement de direction (sens non sourcé) ; en vent très faible la direction est du bruit (exemple du jour : 6° à 142° selon le modèle à 1,5 nœud) | Oui : 90° et 5 nœuds |
| Accord des modèles | « désaccord » si, le même jour, l'étendue de la pression ≥ 5 hPa **ou** l'étendue du vent moyen ≥ 4 nœuds ou pluie dans certains modèles seulement | 5 hPa ; 4 nœuds | Choix ; exemple du 12-09 : 1025,5 à 1031,9 hPa, 2,3 à 8,2 nœuds | Oui |
| Évolution | comparer le jour au précédent (pression, vent, pluie), et au besoin au jour suivant : une phrase sur « ce qui change » | – | – | Oui |

Formulations prudentes (à ne jamais dépasser) : on ne nomme **pas** « front froid », « front chaud », « tempête » ni « coup de vent » : on écrit « baisse de pression avec pluie annoncée : un passage perturbé est probable », « vent qui tourne du nord-ouest vers le sud-ouest » (si 90° et ≥ 5 nœuds), « après la baisse, remontée de pression » seulement si les données la montrent (jour suivant ≥ +2). Ne pas affirmer de prévision d'un seul modèle comme acquise : « selon ECMWF et ICON global ». Rappeler les limites : une pression en un point et un vent de modèle ne suffisent pas à établir un front. Non vérifié : effet de brises thermiques d'été (lac) sous haute pression ; la phrase « vent faible » reprend la prévision de vent, pas l'inverse, mais à tester en été (aucune donnée estivale étudiée).

### Trois exemples sur données réelles (Aydat, appel du 2026-12-04 à ~10 h Paris, J = 4 décembre)

Calcul : pression à 12 h de Paris, modèles couvrant 9–18 h (AROME sans pression ; ARPEGE et ICON-EU ne couvrent plus J+4 et J+5).
1. **J (4 déc.)** : « Analyse automatique : anticyclone en place (1034 hPa à midi, 6 modèles entre 1033,8 et 1035,0), vent très faible en journée (1 à 2 nœuds, modèles d'accord), peu de pluie (aucune). » (pression +0,6 à +1,5 hPa sur 24 h : stable.)
2. **J+2 (6 déc.)** : « Analyse automatique : haute pression qui se renforce (1035 à 1037 hPa, +2 à +4 hPa en 24 h), vent faible (1 à 3 nœuds), pas de pluie. Modèles d'accord. » (ARPEGE 1035,9 ; ICON-EU 1036,2 ; ICON global 1036,7 ; ECMWF 1036,0 ; GFS 1034,8 ; GEM 1035,0.)
3. **J+5 (9 déc.)** : « Analyse automatique : pression en baisse marquée (−4 à −9 hPa en 24 h, 1025 à 1032 hPa à midi) ; ECMWF et ICON global annoncent de la pluie (1,6 à 2,1 mm) et un vent d'ouest à sud-ouest (jusqu'à 8 nœuds selon ECMWF), GFS et GEM restent secs : les modèles ne sont pas d'accord, évolution incertaine. » (ICON global 1025,5 hPa, −9,2 ; ECMWF 1029,4, −4,5 ; GFS 1031,9, −4,3 ; GEM 1031,8, −4,5 ; vent 8,2 nœuds à 280° chez ECMWF ; GFS à 47° et GEM à 307° à 3 nœuds : direction non utilisée car < 5 nœuds.)
Cas intermédiaire (J+4, 8 déc., ICON-EU, ICON global, ECMWF) : baisse de ~3 hPa en 24 h (−3,0 à −3,3), 1033 à 1035 hPa, vent faible, pas de pluie : « haute pression en léger affaiblissement » ; GFS (−0,1 hPa) et GEM (−0,9) divergent légèrement.

À corriger dans `docs/cadrage.md` : rien d'obligatoire ; si le commentaire est retenu, ajouter la requête R3 (pression, 1 point) et l'absence de pression d'AROME HD.

## À vérifier

- Balises OpenWindMap : page de licence, limites d'appel (unité du vent : résolue le 2026-12-02, km/h).
- ntfy : limites de débit de ntfy.sh ; accents dans les en-têtes avec `fetch` de Node.
- GitHub Actions : un commit de `state.json` par le workflow évite-t-il la désactivation à 60 jours ? Comportement réel de `timezone` au changement d'heure.
- Formule exacte de décompte des appels Open-Meteo pour plusieurs lieux et modèles.
- Pas de temps réel des ensembles (3 h interpolé en 1 h ?).
- Previous Runs : le mode `start_date` n'est testé que pour un jour isolé par modèle ; pas testé pour `icon_d2`, `arpege_world`, `gem_global`, `ukmo`, `ecmwf_ifs`. Conditions d'usage de Meteociel/Infoclimat (WRF).

## 2026-12-04 – `pressure_msl` ajoutée à R1 (champ `pression`)

- `site/src/openmeteo.js` : `pressure_msl` ajoutée à `hourly` de R1 seulement (R2 inchangée), normalisée en `pression` (hPa) dans chaque heure. AROME HD ne la fournit pas : colonne entièrement `null`, donc `pression: null` (jamais estimée) ; core.js doit lire `null` comme « indisponible ».
- **Coût réel de R1** (appel du 2026-12-04 ~11 h, 6 lacs, 7 modèles, 11 jours, `X-RateLimit-Cost`) : **42,0** (contre 37,8 sans pression), réponse 462 169 octets bruts (contre 387 626). Soit +4,2 appels et +19 % de poids, pour deux chargements par jour au plus (cache 3 h).
- Fixtures réenregistrées le 2026-12-04 (Aydat et Vichy, 6 jours depuis J) : `openmeteo-courant.json` 77 728 o, `openmeteo-historique.json` 83 995 o, balise 750 o (toutes < 100 Ko), copiées dans `site/exemple/`. L'historique et la balise ont été réenregistrés avec le courant pour rester cohérents (le test « previous_day1 recopie le run courant » compare les deux). Le mode exemple (`site/src/exemple.js`) était calé sur le 2026-12-03 : ses trois dates (maintenant, minuit de Paris, jours du soleil) sont décalées d'un jour sur 2026-12-04.

## 2026-12-04 – Spots personnels : recherche de lieux, balise proche, couverture hors France

Sources : https://open-meteo.com/en/docs/geocoding-api ; appels réels le 2026-12-04 ~21 h (Paris) ; https://operations.osmfoundation.org/policies/nominatim/ ; https://doc-v1.openwindmap.org/api/live/ et /data-licensing.

**Geocoding Open-Meteo (`https://geocoding-api.open-meteo.com/v1/search`)**
- Paramètres (doc) : `name` (obligatoire, lieu ou code postal ; 2 caractères = correspondance exacte, 3 et plus = préfixe), `count` (10 par défaut, 100 max), `language`, `countryCode` (ISO 3166-1 alpha-2), `format` (json ou protobuf), `apikey` (usage commercial seulement). Champs : `id`, `name`, `latitude`, `longitude`, `elevation`, `feature_code`, `country_code`, `country`, `admin1` à `admin4` (+ `_id`), `timezone`, `population`, `postcodes`. Champs vides omis. Erreur : HTTP 400 `{error, reason}`.
- Licence (doc) : gratuit non commercial ; attribution exigée : données de lieux basées sur **GeoNames** (et drapeaux HatScripts/circle-flags si utilisés). Quota et conditions : la page n'en indique pas (pas de `X-RateLimit-*` dans les en-têtes constatés) ; CGU non lues. À traiter comme le reste d'Open-Meteo : non commercial, recherche déclenchée par une action (bouton), jamais à chaque frappe.
- CORS : `access-control-allow-origin: *` (appel avec `Origin: https://youkier.github.io`), `cache-control: public, max-age=86400`. Appel navigateur possible. Domaine CSP : `https://geocoding-api.open-meteo.com`.
- **Les lacs ne sont pas trouvés, seulement des communes ou lieux-dits** (`feature_code` `PPL` presque partout, point = centre du village). Essais `language=fr` : « Lac d'Aydat », « Vassivière », « Lac de Pareloup », « Lac du Salagou », « Serre-Ponçon », « Lac de Garde » : aucun résultat. « Aydat » → commune 45.66022 / 2.97316 (PPL, alt 853 m) ; « Naussac » → 2 communes homonymes (Aveyron 44.52029/2.09444 ; Lozère 44.72772/3.83852, la bonne pour le lac) ; « Pareloup » → hameau PPL (44.20958/2.70847) ; « Bort-les-Orgues » → 45.3998/2.49579 ; « Salagou » sans filtre → un lieu en Chine ; « Garda » → commune italienne, pas le lac. La recherche par code postal marche (« 63970 » → Aydat). Le centre de commune est à 0,5 à 5 km du plan d'eau : pas assez précis pour un spot.

**Nominatim (OpenStreetMap), `https://nominatim.openstreetmap.org/search`**
- Trouve les plans d'eau eux-mêmes (`category` water, `type` lake ou reservoir), point = centre de l'objet : « Lac d'Aydat » 45.66520 / 2.98589 (le dépôt : 45.6667 / 2.9822, ~0,4 km) ; « Lac de Pareloup » 44.20559 / 2.73513 ; « Lac du Salagou » 43.65652 / 3.38067 ; « Lac de Naussac » 44.74728 / 3.81236. **Non trouvés** : « Lac de Vassivière », « Vassivière », « Lac de Serre-Ponçon », « Serre-Ponçon », « Lac de Garabit » (noms OSM différents, non cherchés plus loin). Le centre d'un grand lac n'est pas la zone de mise à l'eau : l'utilisateur doit pouvoir corriger le point (carte ou coordonnées).
- CORS : `access-control-allow-origin: *` constaté.
- Politique (https://operations.osmfoundation.org/policies/nominatim/, lue le 2026-12-04) : 1 requête/s maximum absolu ; `Referer` ou `User-Agent` identifiant l'application obligatoire (un navigateur envoie le Referer de la page, mais Referrer-Policy `no-referrer` à éviter) ; **autocomplétion à la frappe interdite côté client** ; mettre les résultats en cache ; attribution visible (ODbL : « © contributeurs OpenStreetMap ») ; l'OSMF peut demander l'arrêt du service sans mise à jour du logiciel. Usage browser non traité explicitement. Compatible avec une recherche déclenchée par un bouton « Chercher » (une requête, résultat mis en cache dans le téléphone), pas avec une liste de suggestions pendant la frappe. Domaine CSP : `https://nominatim.openstreetmap.org`. Ne jamais envoyer d'autre donnée personnelle que le texte cherché.

**Balise OpenWindMap proche d'un point**
- `GET https://api.openwindmap.org/v1/live-with-meta/all` : 743 stations, 647 Ko bruts (2026-12-04), CORS `*`, ETag. Chaque entrée : `id`, `meta.name`, `meta.description`, `location.latitude/longitude`, `measurements.date`, `status.state` (`on`/`off`). Pas d'endpoint de recherche par zone ni par rectangle (doc live lue : seulement `live/{id|all}` et `live-with-meta/{id|all}`). La recherche se fait donc **côté navigateur** : charger la liste une fois (la mettre en cache, plusieurs heures, car les positions changent peu ; max 1 requête/60 s selon la doc), calculer la distance (haversine) et prendre la plus proche avec `state: on` et mesure récente. `live/all` (sans `meta`) est plus léger mais n'a peut-être pas les coordonnées : non vérifié.
- Licence (https://doc-v1.openwindmap.org/data-licensing, lue le 2026-12-04) : « Community License » gratuite, sans inscription, tout usage (commercial compris) ; crédit et lien vers openwindmap.org **visibles dans l'application** (exemple : « Wind data (c) contributors of the OpenWindMap wind network <https://openwindmap.org> ») ; ne pas suggérer un parrainage ; si l'appli intègre d'autres capteurs, leurs données doivent être ouvertes ; données « AS IS », sans garantie de service ; aucune limite chiffrée, sauf la doc live : pas plus d'une requête par 60 s ; cache serveur conseillé pour le fort trafic. Domaine CSP : `https://api.openwindmap.org`.
- Distances constatées depuis les coordonnées du dépôt (les 3 plus proches, stations `on` sauf mention) : Aydat 11,8 km (Puy-de-Dôme Sud, sommet) et 11,9 km (Nord), puis 21,4 ; Vichy 4,2 km (Vernet Vichy Parapente), puis 52,7 ; Bort 31,2 km (Niermont, dernière mesure du 2026-12-02 : à fraîcheur contrôler) ; Mallet 25,4 km ; Naussac 23,3 km ; Pareloup 27,6 km. Confirme les décisions du 2026-12-02. Seuil : aucune source ne dit à partir de quelle distance une balise est représentative d'un lac ; la représentativité dépend plus du relief que de la distance (une balise de crête à 12 km n'est pas représentative). **Recommandation (jugement, non sourcé)** : proposer la balise seulement à ≤ 11 km (valeur retenue au dépôt pour Vichy et Aydat), l'afficher avec nom et distance, et laisser l'utilisateur la refuser ; au-delà, « aucune balise proche ». Les stations de parapente sont souvent sur des crêtes : mentionner « site de vol » si `meta.description` le suggère n'est pas fiable, donc afficher nom et description.

**Couverture des modèles hors France (appels `api.open-meteo.com/v1/forecast`, `models=` Météo-France, 3 jours)**
- `meteofrance_arome_france_hd` a un domaine plus large que la France : données valides (1 valeur par heure, mêmes 5 `null` finaux que pour Aydat) à Peschiera/lac de Garde (45.6/10.7), Londres (51.5/-0.12), Corse (42/9), Berlin (52.5/13.4), Bruxelles, Rome, Madrid (40.4/-3.7), Bâle, Saint-Sébastien, 54/-3, 52/10, 44/16, 38/0. **Hors domaine : HTTP 400 `{"error":true,"reason":"No data is available for this location"}`** (pas de série de `null`) : 56/5, 48/20, 36/-5, 35/15, 30/0, 58/10, 60/25 (Helsinki), 62/20.
- `meteofrance_arpege_europe` : valide à Helsinki, 70/20, 30/0, 20/0, 35/-30 ; erreur identique à New York (40.7/-74), -20/50, 35/50.
- **Piège : dans une requête groupée, un seul point hors domaine fait échouer toute la requête (HTTP 400, aucun lac servi)** (essais Aydat + Helsinki en AROME, Aydat + New York en ARPEGE). Conséquence : les spots hors domaine d'un modèle doivent être **exclus de la requête groupée de ce modèle** (ou la requête découpée en cas d'erreur), le modèle étant alors « indisponible » pour ce spot, jamais remplacé en silence. Domaine exact non publié dans les pages lues : ne pas coder de rectangle, traiter l'erreur 400 « No data is available for this location » par spot (repli : réessayer point par point).
- Bornes de validation : `latitude` hors [-90 ; 90] → 400 `Latitude must be in range of -90 to 90°. Given: 95.0.` (longitude : bornes [-180 ; 180], non testées). Valeurs sans modèle précisé (best match) renvoient des données partout (Garde OK).
- Garde-fou unités : hors modèle `meteofrance_*`, le même appel `/v1/forecast` sans `wind_speed_unit=kn` renvoie des km/h (constaté), à garder avec `wind_speed_unit=kn`.

## 2026-12-04 – Constats d'intégration des spots personnels (appels réels du soir)

- **Requête à un seul modèle : clés sans suffixe.** `api.open-meteo.com/v1/forecast?...&models=meteofrance_arpege_europe&hourly=wind_speed_10m,cape&daily=sunrise,sunset&timeformat=unixtime` renvoie `hourly` : `time`, `wind_speed_10m`, `cape` ; `daily` : `time`, `sunrise`, `sunset` ; `hourly_units` sans suffixe non plus. Avec plusieurs modèles, suffixe `_<modèle>` (constat antérieur). `openmeteo.js` suffixe donc lui-même les clés lors du repli « un modèle à la fois ».
- **Format de `https://api.openwindmap.org/v1/live-with-meta/all`** : objet `{ doc, license, attribution, data: [...] }` (pas un tableau nu) ; chaque élément de `data` : `id`, `meta` (`name`, `description`, `picture`, `date`, `rating`), `location` (`latitude`, `longitude`, `date`, `success`, `hdop`), `measurements` (`date`, `pressure`, `wind_heading`, `wind_speed_avg/max/min`), `status` (`date`, `snr`, `state`). Lu via WebFetch (réponse tronquée à 100 000 caractères, la fin n'a pas été lue).
- **Non vérifié** : le 400 de l'API `previous-runs-api` pour un point hors domaine (curl refusé par les réglages ; le repli est testé avec un fetch simulé, en supposant le même 400 que `/v1/forecast`).
- Repli de `charger` sur HTTP 400 : une requête par spot, puis une par modèle pour un spot refusé ; résultat mis en cache sous `courant:par-spot` / `historique:par-spot`.

## 2026-12-04 – Limite d'appel OpenWindMap : par balise ou par client ?

Source : https://doc-v1.openwindmap.org/api/live/ (lue le 2026-12-04, via WebFetch ; `api.openwindmap.org/` redirige vers `openwindmap.github.io/api-v1-doc` puis `doc-v1.openwindmap.org`).
- Seule règle trouvée : « Updates for all stations or a single station should not be requested more often than every 60 seconds. » La doc **ne dit pas** si la limite est par balise, par endpoint ou par client (IP) ; aucune limite chiffrée de quota, aucun code d'erreur décrit. Pour le trafic important, elle conseille son propre serveur de cache.
- `live-with-meta/all` renvoie, pour chaque station, les mêmes `location`, `measurements` (dernière mesure, avec `date`, `wind_speed_avg`, `wind_heading`) et `status` que `live/all`, plus `meta`. Il contient donc bien la dernière mesure, mais pèse ~650 Ko.
- Décision (prudente, sans rien supposer) : `charger` dédoublonne les identifiants de balise, les demande à la suite (jamais en parallèle), cache 10 min par balise ; on ne bascule pas sur `live-with-meta/all` puisque la doc ne prouve pas que la limite soit par client.

## 2026-12-05 – ntfy : publication en JSON (étape 6)

Sources : https://docs.ntfy.sh/publish/ (section « Publish as JSON » et section « Attach local file », lues le 2026-12-05 via WebFetch, page de 206 698 caractères lue par tranches) et https://docs.ntfy.sh/subscribe/api/ (« JSON message format »).
- **Envoi** : « To publish as JSON, you must PUT/POST to the ntfy root URL, not to the topic URL. » Le canal va donc dans le corps (`topic`), jamais dans l'URL : `POST https://ntfy.sh/`.
- **Champs** : seul `topic` est obligatoire. Optionnels : `message`, `title`, `tags` (tableau de chaînes), `priority` (entier), `actions` (tableau), `click` (URL), `attach`, `markdown`, `icon`, `filename`, `delay`, `timezone`, `email`, `call`, `sequence_id`. Le script utilise `topic`, `title`, `message`, `priority`, `click`.
- **Priorité** : « Message priority with 1=min, 3=default and 5=max » (entier de 1 à 5 ; 4 = high).
- **Taille** : « If a message is greater than the maximum message size (4,096 bytes) », le serveur le transforme en pièce jointe (section « Attach local file »). La page ne dit rien de plus pour le JSON : le script refuse d'envoyer un `message` de 4 096 octets ou plus.
- **Réponse** : la section « Publish as JSON » ne décrit pas le corps de la réponse (non vérifié). Le format JSON d'un message (page subscribe/api) contient `topic` (« Comma-separated list of topics the message is associated with; only one for all `message` events »). Par prudence, le script suppose que la réponse peut contenir le canal : il n'en lit ni n'en affiche rien, seulement le code HTTP.
- **Accents** : le JSON est envoyé en UTF-8 dans le corps, ce qui évite le problème des accents dans les en-têtes HTTP (constat du 2026-12-02). **Aucun envoi réel n'a été fait** : le rendu des accents sur le téléphone reste à constater lors du premier envoi autorisé.
- Limites de débit de ntfy.sh : toujours non lues.

## GitHub Actions : retards des passages planifiés (constat du 2026-12-06)

- Run 47579611322 : cron `5 18 * * *` (timezone Europe/Paris) du 2026-12-05 lancé à 22:55:48 UTC, soit 23 h 55 à Paris (5 h 50 de retard). Aucun run pour le cron de 7 h 30 du 2026-12-06 (constaté à 12 h 32).
- 2026-12-06 au soir (`gh run list`, vérifié à 21 h 01) : aucun run pour les crons `5 18`, `25 18` et `45 18` (Europe/Paris) poussés le 2026-12-06 vers 12 h 45 ; workflow « active ». Les trois tentatives ont été abandonnées.
- Documentation GitHub (« Events that trigger workflows », événement `schedule`) : le passage peut être retardé en période de forte charge, et des passages peuvent être abandonnés (« dropped »). Conséquence : heures de silence et tentatives multiples (`docs/decisions.md`, 2026-12-06).
- Accents : rendu correct sur le Pixel lors des envois du 2026-12-05 (Mathieu a lu les notifications).
