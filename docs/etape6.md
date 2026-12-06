# Étape 6 – Alertes : plan retenu

Plan du tech-lead du 2026-12-05, décisions de Mathieu dans `docs/decisions.md` (même date).

## Règles

- **Passages** (heure de Paris) :
  - 7 h 30, devenu 9 h le 2026-12-06 (heures de silence 21 h – 9 h) : changements du jour J seulement ;
  - 18 h 05 : changements de J à J+10.
  Une clé (lac, jour) hors du passage garde son état et sera traitée au passage suivant.
- **Anti-spam** (`core.changements`) :
  - l'état garde, par (lac, jour), le dernier statut vu et un **plafond** : le plus haut rang déjà annoncé ;
  - une montée n'est notifiée que si son rang dépasse le plafond ;
  - Doute (après Probable ou Go) et Annulé (après un rang ≥ 1) sont notifiés et remettent le plafond à 0 ;
  - Possible ↔ Doute est silencieux, et `indisponible` ne change rien ;
  - une baisse d'un cran par les rafales ou le froid n'est jamais notifiée.
- **Données incomplètes** (erreur `courant` ou `historique`, ou modèles indisponibles) : ni envoi ni écriture de l'état, sortie en code 1. Une panne de balise est seulement journalisée.
- **Configuration** : lacs et profil du dépôt, par la même fonction que la page (`configurationEffective`, écarts vides).

## Message (une notification par passage, module pur `site/src/alertes.js`)

- **Titre** : le changement le plus important (rang le plus haut, puis le jour le plus proche).
- **Clic** : ouvre le détail de ce changement (`https://youkier.github.io/quand-rider/?lac=…&jour=…`).
- **Priorité** : 4 s'il y a un Go, sinon 3.
- **Corps** : une ligne par changement, 6 au plus, puis « et N autres ». Une ligne contient le statut, le jour, le lac, le créneau, le vent moyen et sa direction, les rafales, l'aile et le modèle, avec la raison de la baisse s'il y en a une.
- **Pied** : « Aide à la décision : vérifiez une balise et les règles du plan d'eau. »
- **Taille** : moins de 4 096 octets (limite de ntfy).

## Envoi et état

- `scripts/alerts.mjs` :
  - à blanc par défaut, `--envoyer` pour un envoi réel ;
  - `--passage=7h30|18h`, `--etat=<chemin>` ;
  - contrôle l'heure de Paris.
- **ntfy** : `POST https://ntfy.sh/`, avec le corps JSON `{topic, title, message, priority, click}`. Le canal n'apparaît jamais dans une URL ni dans la sortie, et la réponse de ntfy n'est jamais affichée.
- **Ordre des opérations** : calcul, puis envoi, puis commit et push de `state.json` sur la branche `donnees`. Si le push échoue, le job échoue : un doublon reste possible, mais aucune alerte n'est perdue.
- **`.github/workflows/alerts.yml`** :
  - crons `30 7 * * *` et `5 18 * * *` avec `timezone: Europe/Paris` ;
  - `workflow_dispatch` (passage, envoyer=false), `concurrency: alertes` ;
  - actions épinglées, tests d'abord ;
  - `contents: write` sur le seul job ;
  - `NTFY_TOPIC` seulement dans l'environnement de l'étape d'envoi.

## Reporté après le rodage

- L'historique maison (séries brutes de vent et de direction, pas de marges calculées).
- Le fichier de prévisions préparé (une entrée de cache `{t, url, donnees}`).

## À surveiller

- Crons désactivés après 60 jours sans activité sur un dépôt public.
- Les IP des runners sont partagées : un 429 d'Open-Meteo reste possible.
- Une `ask` de `.claude/settings.json` doit l'emporter sur l'`allow` `--passage=*` quand la commande contient `--envoyer`.
