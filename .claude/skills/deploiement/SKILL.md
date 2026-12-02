---
name: deploiement
description: Publier la page sur GitHub Pages (via GitHub Actions) et mettre en place le workflow planifié des alertes ntfy avec son secret, sans jamais exposer de secret. À lire avant toute publication, tout workflow ou tout secret.
---

# Déploiement

Le chef de projet obtient l'accord de Mathieu **avant** la création du dépôt, la première publication et la mise en place du secret. Les actions qui demandent les comptes de Mathieu (réglages du dépôt, saisie du secret, abonnement ntfy sur le téléphone) sont faites par lui : explique-lui le clic ou la commande exacte. `git push` est lancé par Claude, après la demande d'autorisation. Un seul push par séance, précédé d'un résumé des changements.

## Compte

GitHub **Youkier**, auteur des commits `Mathieu <41308450+Youkier@users.noreply.github.com>`. Dépôt public `Youkier/quand-rider`. `gh` est connecté à ce compte sur le PC.

## Page – GitHub Pages

- Dossier publié : `site/` (et rien d'autre).
- Workflow `.github/workflows/pages.yml`, déclenché sur `push` vers `main` et à la main (`workflow_dispatch`) :
  1. récupère le code, installe Node 24 ;
  2. lance `node --test "tests/**/*.test.mjs"` : **si un test échoue, rien n'est publié** ;
  3. publie `site/` avec `configure-pages`, `upload-pages-artifact`, `deploy-pages` ;
  4. permissions minimales : `contents: read`, puis `pages: write` et `id-token: write` pour le seul job de publication.
- Actions épinglées par empreinte de commit (version en commentaire) ; reprendre celles de `recharge-ds3` en vérifiant qu'elles sont toujours les dernières.
- Réglages à faire par Mathieu : Settings → Pages → Source : **GitHub Actions** ; Settings → Code security → *Secret scanning* et *Push protection* activés.
- Adresse : `https://youkier.github.io/quand-rider/`. Tous les chemins sont relatifs.

## Alertes – GitHub Actions planifié

- Workflow `.github/workflows/alerts.yml` : `schedule` (crons en **UTC**) + `workflow_dispatch`.
  - 18 h et 7 h 30 à Paris = 17 h et 6 h 30 UTC en hiver, 16 h et 5 h 30 UTC en été. Soit deux crons par passage avec un contrôle de l'heure de Paris dans le script, soit un seul cron accepté avec une heure de décalage ; décision à consigner.
  - Les crons GitHub peuvent partir avec du retard : le script se fie à l'heure réelle, pas à l'heure prévue.
- Secret : `NTFY_TOPIC`, saisi par Mathieu (Settings → Secrets and variables → Actions → New repository secret, ou `gh secret set NTFY_TOPIC`, valeur tapée dans le terminal). Nom long et impossible à deviner.
- Le script commite `state.json` : permission `contents: write` pour ce seul job ; message de commit fixe, sans donnée sensible.
- Ne jamais déclencher le workflow d'alertes sur `pull_request`.
- Les workflows planifiés d'un dépôt sans activité pendant 60 jours sont désactivés par GitHub (à vérifier sur docs.github.com et à noter).

## Vérifications après publication

- La page répond sous `/quand-rider/`, `config/*.json` est servi.
- Une notification de test arrive sur le téléphone de Mathieu (après son accord), et son lien ouvre le bon détail.
- Deux lancements de suite du workflow d'alertes n'envoient rien la seconde fois.

## Ce qui ne doit jamais arriver

- Le nom du canal ntfy dans un fichier suivi, un message de commit, un journal du workflow ou `state.json`.
- Une publication alors que les tests échouent.
- Une notification envoyée sans changement de statut.

Avant chaque commit : `git status` et `git diff --staged` relus ; le contrôle avant commit (`tools/hooks/pre-commit`) cherche les valeurs de `.env` dans les changements.
