---
name: reprise
description: Reprendre le projet en début de séance. Lit docs/STATE.md (souvent déjà injecté par le hook), le git log depuis sa date, et si besoin PLAN.md, puis résume en 5 à 8 lignes où on en est et propose quoi attaquer. À utiliser quand Mathieu tape /reprise, dit « on reprend » ou « où on en est ? ».
---

# /reprise : reprendre le fil

Cette commande **lit seulement** : elle ne modifie aucun fichier et n'écrit rien dans Notion.

## Sources, dans cet ordre (s'arrêter dès que c'est clair)

1. **`docs/STATE.md`** : l'état courant, source principale. Il est en général déjà dans le contexte grâce au hook de démarrage ; ne pas le relire dans ce cas.
2. **`git log --oneline -15`** et `git status` : ce qui a bougé depuis la date « MAJ » du STATE, et ce qui n'est pas commité.
3. **`PLAN.md`** : seulement la section de l'étape ou du lot en cours, si le STATE ne suffit pas.
4. **Notion** (si le connecteur répond) : la page projet indiquée dans `~/.claude/CLAUDE.md` (fichier personnel, hors dépôt). Le connecteur ne sait pas interroger une base sur l'offre Notion actuelle : ne pas essayer de lister le Journal, s'appuyer sur l'ÉTAT.

Ne pas relire tout l'historique ni les journaux de décisions entiers.

## Contrôles

- Commits plus récents que la date MAJ du STATE → le signaler : « N commits non journalisés depuis le JJ/MM : je les intègre au prochain /journal ».
- Échéance passée ou à moins de 7 jours dans le STATE → la mettre en tête.
- Fichier `docs/journal-a-synchroniser.md` non vide → proposer de l'envoyer dans Notion.

## Réponse (format fixe)

```
<ID> — <nom du projet>        ÉTAT du <date MAJ>
⏰ <échéance proche, s'il y en a>
✅ Dernier acquis : …
🚧 En cours : …
➡️ Prochaine action proposée : … (puis 2 alternatives courtes)
🙋 Ce qui t'attend : … (la liste unique de la séance, s'il y a quelque chose)
⚠️ <écart repéré : commits non journalisés, STATE incohérent avec PLAN.md…>
On attaque quoi ?
```

Citer les décisions par leur identifiant (ex. DS3-D06).
