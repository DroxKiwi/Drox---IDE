# Liste de blocs du contexte

Note de suite : la liste de blocs n’est pas dans le moteur. Les stubs « dernier `file_read` / diff / `bash` one-liner » ont déjà été retirés.

## Besoin

Le moteur envoie au modèle une liste de messages (`system`, `user`, `assistant`, `tool`). La capture debug et `history_probe` recopient ces messages (rôle, taille, texte, noms d’outils). Ça suffit à relire ce qui est parti. Ça ne donne pas une ligne par information utile, du genre :

```
user_msg
file_read  globals.css  l273–l310
thinking
file_edit  globals.css
```

Sans cette liste, les allègements restent grossiers. L’historique modèle garde les résultats `file_read` / `bash` / `glob` / `task` entiers ; seuls les corps d’`file_edit` déjà appliqués sont retirés. On ne choisit pas un bloc parce qu’il est devenu inutile, ni un bloc à réinjecter parce que le modèle en a encore besoin (`old_string`, rapport Explore, sortie de commande).

## Liste

Le moteur tient, pour le run, une liste ordonnée des blocs réellement présents dans le contexte du modèle. Une entrée décrit un bloc, pas un message brut :

- genre : message utilisateur, système, thinking (s’il est dans le contexte), appel d’outil, résultat d’outil ;
- outil et chemin quand il y en a un ;
- plage de lignes quand le résultat est une lecture ou un fragment ;
- taille ;
- état : entier, diff vers un bloc plus récent, retiré.

La liste est la source des actions de contexte. Le transcript et l’interface gardent le détail. Le modèle ne reçoit que ce que la liste marque comme présent.

## Actions que cette liste doit permettre

- Compacter un bloc désigné (une vieille lecture, un `bash`, un rapport) sans réécrire le reste du préfixe.
- Retirer un bloc devenu inutile, ou le remplacer par le diff vers le bloc qui porte l’état à jour.
- Remettre un bloc si le modèle en a besoin (échec `old_string not found`, édition après une écriture, zoom Explore).

Le thinking natif reste hors de cette liste tant qu’il n’est pas recopié dans les messages.
