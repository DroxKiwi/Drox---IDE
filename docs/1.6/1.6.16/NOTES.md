# 1.6.16 — notes

**Statut** : **shippé** (`v1.6.16`).
**Base** : Drox `1.6.15` (`37fb51e2f21` sur `main`, tag `v1.6.15`).
**Précédent** : [1.6.15](../1.6.15/NOTES.md).

Notes produit : [archives/1.6.16.md](../../releases-notes/archives/1.6.16.md). Archive de la 1.6.15 : [archives/1.6.15.md](../../releases-notes/archives/1.6.15.md).

## Avancement

- [x] **Changes overlay** : refresh Git sans session, watch sans `skipFirst`, retry si le dépôt n’est pas encore ouvert.
- [x] **Clic carte chat → éditeur** : `file_write` baseline vide, Keep pending, décorations ajout. Clic sur un fichier créé = hunks verts.
- [x] **Compact** : `dir` = `<workspace>/.drox/sessions`.
- [x] **Run coupé** : reprise et compact sur le même fil. Jauge ctx : survol 2 s puis clic.

## Hors 1.6.16

- Le `.deb` 1.6.15 n’a pas été publié. Le `.deb` 1.6.16 l’est.
