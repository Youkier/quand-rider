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

## À vérifier

- Portée réelle et nombre de membres des ensembles ; poids de la réponse pour 6 lacs.
- Seuil de CAPE pour « risque d'orage » (source météorologique).
- Fréquence des sorties AROME HD.
- Quota et conditions d'utilisation d'Open-Meteo (page officielle).
- Balises OpenWindMap / Pioupiou : API, CORS, conditions.
- ntfy : en-têtes titre, priorité, lien au clic.
- GitHub Actions : désactivation des workflows planifiés après inactivité, retard des crons.
