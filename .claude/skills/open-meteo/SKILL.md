---
name: open-meteo
description: Comment interroger Open-Meteo pour Quand Rider (modèles AROME/ARPEGE, ensembles ECMWF/GFS, variables, portée, quota, cache), les balises temps réel et ntfy. À lire avant d'écrire ou de relire site/src/openmeteo.js, scripts/alerts.mjs ou le workflow des alertes.
---

# Open-Meteo, balises et ntfy

Tout ce qui est écrit ici a été vérifié ; les détails, sources et dates sont dans `docs/meteo-findings.md`. Une information absente d'ici et de ce fichier est **à vérifier** avant d'être utilisée.

## Règles

- API gratuite, sans clé, appelable depuis le navigateur. Usage non commercial, quota quotidien : une requête groupée par modèle pour tous les lacs, réponses en cache.
- Paramètres communs : `wind_speed_unit=kn`, `timezone=Europe/Paris`.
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

**À vérifier encore** : fréquence réelle des sorties AROME HD, seuil de CAPE à retenir pour « risque d'orage », comportement en heure d'été.

## Ensembles (Anticiper)

Point d'accès : `https://ensemble-api.open-meteo.com/v1/ensemble`.

| Demande (`models=`) | Suffixe renvoyé | Membres |
|---|---|---|
| `ecmwf_ifs025` | `_ecmwf_ifs025_ensemble` | contrôle + membres `member01`… |
| `gfs025` | `_ncep_gefs025` | contrôle + membres `member01`… |

Les rafales (`wind_gusts_10m`) sont fournies **par membre**. Réponses lourdes (≈ 250 séries pour 3 variables) : ne demander que les variables nécessaires.

**À vérifier encore** : nombre exact de membres par modèle, portée réelle (10 jours ?), poids d'une réponse pour 6 lacs.

## Balises temps réel

OpenWindMap / Pioupiou : API, CORS et conditions d'utilisation **à vérifier** avant intégration ; sinon simple lien vers la balise.

## ntfy

- Envoi : `POST https://ntfy.sh/<canal>` avec le texte du message ; titre, priorité, lien au clic par en-têtes (noms exacts à vérifier sur docs.ntfy.sh).
- Le canal vient de `NTFY_TOPIC` (secret). Il n'apparaît jamais dans le code, les journaux ou `state.json`.
