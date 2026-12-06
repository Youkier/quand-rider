---
name: journal
description: Clôturer une séance. Réécrit docs/STATE.md, coche PLAN.md, consigne les décisions dans le journal du dépôt avec un identifiant, puis pousse une entrée de Journal et l'ÉTAT dans Notion. À utiliser quand Mathieu tape /journal, dit « journalise », « on s'arrête là », ou quand /reprise signale des commits non journalisés. À faire avant le git push de fin de séance.
---

# /journal : clôturer la séance

L'ID du projet et les journaux de décisions sont dans le `CLAUDE.md` du dépôt, section « Suivi du projet ». Les adresses Notion sont dans le fichier personnel `~/.claude/CLAUDE.md` : **ne jamais les écrire dans le dépôt** (public), ni dans un commit, ni dans STATE.md.

## 1. Rassembler

- `docs/STATE.md` et sa date « MAJ ».
- `git log --since="<date MAJ>" --oneline` et `git diff --stat` : ce qui a été fait, y compris les séances non journalisées.
- La séance en cours : décisions, blocages, ce qui reste, ce qui attend Mathieu.

## 2. Décisions

Une décision = un choix qui contraint la suite (architecture, outil, règle de calcul, périmètre, abandon d'une piste), pas un détail d'implémentation.
- Numéroter `<ID>-Dnn` à la suite du plus grand numéro présent dans le STATE ; noter « remplace <ID>-Dnn » le cas échéant.
- **Le journal du dépôt reste la référence** (`docs/decisions.md`, ou `docs/decisions-produit.md` pour le volet produit de DS3, selon la règle de `CLAUDE.md`). Y ajouter la ligne au format existant (date, décision, raison), en préfixant par l'identifiant.

## 3. Réécrire `docs/STATE.md`

C'est une **réécriture**, pas un ajout : même gabarit, 45 lignes au plus, « MAJ : AAAA-MM-JJ ».
- Retirer ce qui est fini de « En cours » et « Prochaines actions » ; mettre à jour « Ce qui t'attend ».
- « Décisions actives » : seulement celles en vigueur (ID + une ligne). Une décision remplacée disparaît du STATE.
- Pas de récit : l'historique va dans le Journal Notion et dans git.
- Cocher dans `PLAN.md` ce qui est fini (avec la date), comme d'habitude.

## 4. Notion

Base **📓 Journal** (data source dans `~/.claude/CLAUDE.md`) — une entrée :
| Propriété | Contenu |
|---|---|
| Titre | 4 à 8 mots : ce qui a été accompli |
| Date | aujourd'hui |
| Projet | l'ID (DS3, WGF) |
| Source | Claude Code |
| Type | Dev · Design · Cadrage · Test · Bug · Jalon |
| Fait | 3 à 5 puces |
| Reste à faire | 1 à 3 puces |
| Blocages | ou vide |
| Commit | lien GitHub du dernier commit (`https://github.com/Youkier/<dépôt>/commit/<hash>`) une fois poussé, sinon vide |

Puis **une entrée par décision** : Titre `<ID>-Dnn — <décision>`, Type = Décision, Active cochée (décocher celle qu'elle remplace si tu la retrouves par la recherche Notion).

Page projet : remplacer le corps par le nouveau STATE (garder l'encadré 📌 en tête et les vues Journal et Livrables en bas, ne pas les supprimer), mettre à jour Statut, Lot, Prochaine action, Échéance. Nouvelle maquette, nouvelle version publiée ou nouveau doc majeur : une ligne dans **📦 Livrables** (Statut = Actuelle, l'ancienne en Archivée).

**Si Notion ne répond pas** : écrire les entrées à la fin de `docs/journal-a-synchroniser.md` et le dire ; /reprise les proposera la fois suivante.

## 5. Commit et compte rendu

- Commit `docs: journal <date> — <titre>` (STATE.md, PLAN.md, journal des décisions). Le `git push` reste celui de fin de séance, avec l'accord de Mathieu.
- Répondre en 4 lignes au plus : titre de l'entrée, décisions créées, prochaine action, état de la synchro Notion.

Rien de secret dans Notion : pas de clé, de jeton, d'adresse de service, ni de valeur de `.env` / `.dev.vars`.
