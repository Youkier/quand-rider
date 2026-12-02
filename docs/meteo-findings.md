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

## À vérifier

- Balises OpenWindMap / Pioupiou : API, CORS, conditions.
- ntfy : limites de débit de ntfy.sh ; accents dans les en-têtes avec `fetch` de Node.
- GitHub Actions : un commit de `state.json` par le workflow évite-t-il la désactivation à 60 jours ? Comportement réel de `timezone` au changement d'heure.
- Formule exacte de décompte des appels Open-Meteo pour plusieurs lieux et modèles.
- Pas de temps réel des ensembles (3 h interpolé en 1 h ?).
