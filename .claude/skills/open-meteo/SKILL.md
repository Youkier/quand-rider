---
name: open-meteo
description: Comment interroger Open-Meteo pour Quand Rider (modèles AROME/ARPEGE, ensembles ECMWF/GFS, variables, portée, quota, cache), les balises temps réel et ntfy. À lire avant d'écrire ou de relire site/src/openmeteo.js, scripts/alerts.mjs ou le workflow des alertes.
---

# Open-Meteo, balises et ntfy

Tout ce qui est écrit ici a été vérifié ; les détails, sources et dates sont dans `docs/meteo-findings.md`. Une information absente d'ici et de ce fichier est **à vérifier** avant d'être utilisée.

## Règles

- API gratuite, sans clé, appelable depuis le navigateur. Usage non commercial, quota quotidien : une requête groupée par modèle pour tous les lacs, réponses en cache.
- Paramètres communs : `wind_speed_unit=kn`, `timeformat=unixtime` (horodatages en secondes UTC, convertis en ms par `openmeteo.js`). **Ne pas utiliser `timezone=Europe/Paris`** : Open-Meteo applique un seul décalage à toute la réponse (mesuré : coucher du 20/10 donné à 17:53 au lieu de 18:53 en heure d'été). L'heure et le jour de Paris sont calculés dans `core.js` par `Intl` (`jourLocal`, `heureLocale`). Lever et coucher (`daily=sunrise,sunset`) avec `timeformat=unixtime` : vrais instants UTC (vérifié 2026-12-02), classés par jour de Paris par `openmeteo.js`.
- Plusieurs lieux dans un appel : `latitude=45.664,46.120&longitude=2.985,3.418` → la réponse est un tableau, un élément par lieu, dans le même ordre.
- Une valeur `null` dans une série = indisponible pour cette heure (par exemple au-delà de la portée d'un modèle).

## Déterministe (Confirmer, Décider)

Point d'accès : `https://api.open-meteo.com/v1/meteofrance` (ou `/v1/forecast` avec `models=`).

| Modèle (`models=`) | Portée constatée le 2026-12-02 | Remarques |
|---|---|---|
| `meteofrance_arome_france_hd` | ~2,5 jours (jusqu'à J+2 19 h, appel du soir) | `weather_code` **non fourni** (toujours `null`) → orage par `cape` |
| `meteofrance_arpege_europe` | ~4,5 jours | `weather_code` fourni |

Variables horaires utilisées : `wind_speed_10m`, `wind_gusts_10m`, `wind_direction_10m`, `temperature_2m`, `apparent_temperature`, `precipitation`, `cape`, `weather_code`.
Avec plusieurs modèles, chaque série est suffixée par le nom du modèle (`wind_speed_10m_meteofrance_arome_france_hd`).

Lever et coucher du soleil : `daily=sunrise,sunset`.

Sorties (constaté 2026-12-02, doc + `https://api.open-meteo.com/data/<modele>/static/meta.json`) : AROME HD toutes les 3 h (données horaires, run disponible ~5 h après l'initialisation) ; ARPEGE Europe toutes les 6 h.

Poids pour 6 lacs, 2 modèles, 8 variables + soleil, 5 jours : 79 Ko bruts, 11 Ko en gzip.

Orage AROME : aucune source ne donne un seuil net de CAPE. Seuil retenu par Mathieu (2026-12-02) : `cape` ≥ 1000 J/kg → orage possible, heure non navigable ; réglable dans `profile.json`, à recaler au rodage (voir `docs/meteo-findings.md`). `cape` `null` → heure indisponible. ARPEGE : `weather_code` orage en plus du même seuil.

Heure d'été : le `timezone` d'Open-Meteo est évité (voir plus haut) ; journée de 25 h rejouée par fixture (25-10-2026).

## Quota

Gratuit, non commercial : moins de 10 000 appels/jour, 5 000/heure, 600/minute (300 000/mois selon la page tarifs). Une requête lourde (beaucoup de variables, de lieux, de modèles, longue période) compte pour plusieurs appels ; formule exacte non publiée. Données CC BY 4.0 : citer Open-Meteo dans le pied de page.

## Ensembles (Anticiper)

Point d'accès : `https://ensemble-api.open-meteo.com/v1/ensemble`.

| Demande (`models=`) | Suffixe renvoyé | Membres |
|---|---|---|
| `ecmwf_ifs025` | `_ecmwf_ifs025_ensemble` | 51 = contrôle (sans `memberNN`) + `member01`…`member50` ; portée ~14,3 j constatée (doc : 15 j) |
| `gfs025` | `_ncep_gefs025` | 31 = contrôle + `member01`…`member30` ; portée ~9,8 j constatée (doc : 10 j) |

Les rafales (`wind_gusts_10m`) sont fournies **par membre**. Réponses lourdes (246 séries pour 3 variables) : ne demander que les variables nécessaires. Poids pour 6 lacs, 3 variables, 2 modèles : `forecast_days=10` = 1,6 Mo bruts (0,36 Mo en gzip) ; 16 jours = 2,6 Mo (0,5 Mo). Grille 0,25° : les coordonnées sont ramenées à la grille (~25 km), les ensembles donnent une tendance. La doc annonce un pas de 3 h, l'API renvoie une ligne par heure (interpolation non vérifiée).

## Balises temps réel

OpenWindMap : `https://api.openwindmap.org/v1/live/<id>` (CORS `*`, l'ancienne `api.pioupiou.fr` est dépréciée). Vitesses en **km/h** (÷ 1,852 pour les nœuds), `wind_heading` en degrés d'où vient le vent, date ISO UTC, `status.state` `on`/`off`. Attribution à afficher. Licence détaillée et limites d'appel **à vérifier** (voir `docs/meteo-findings.md`).

## Module `site/src/openmeteo.js`

`construireUrls`, `normaliser` (`normaliserDeterministe`, `normaliserEnsemble`), `urlBalise`, `normaliserBalise` sont purs ; `charger({ lacs, profil, fetchFn, cache, maintenant })` fait les appels (cache 3 h déterministe, 6 h ensemble, 10 min balise, source en échec signalée dans `meta.erreurs`). `weather_code` AROME (null) → champ `code` omis. Réponse refusée si le vent n'est pas en `kn`. Fixtures : `node tools/enregistrer-fixtures.mjs`.

## ntfy

- Envoi : `POST https://ntfy.sh/<canal>` avec le texte du message ; titre `X-Title`, priorité `X-Priority` (1 à 5), lien au clic `X-Click` (vérifié sur docs.ntfy.sh le 2026-12-02). Accents dans les en-têtes : UTF-8 accepté par ntfy, mais certaines bibliothèques les perdent (alternative RFC 2047) ; à tester avec Node avant l'étape alertes.
- Le canal vient de `NTFY_TOPIC` (secret). Il n'apparaît jamais dans le code, les journaux ou `state.json`.
