# 1.6.16 — notes

**Statut** : **ouverte**.
**Base** : Drox `1.6.15` (`37fb51e2f21` sur `main`, tag `v1.6.15`).
**Précédent** : [1.6.15](../1.6.15/NOTES.md).

Notes produit : [latest.md](../../releases-notes/latest.md). Archive de la 1.6.15 : [archives/1.6.15.md](../../releases-notes/archives/1.6.15.md).

## Avancement

- [ ] **Changes overlay** : patch posé (refresh Git sans session, watch sans `skipFirst`, retry si le dépôt n’est pas encore ouvert). À dogfood : dépôt dirty dès l’ouverture, avant tout run Drox.
- [ ] **Clic carte chat → éditeur** : patch posé (`file_write` : baseline vide, Keep pending, décorations ajout). À dogfood : clic sur un fichier **créé** = hunks verts, pas une sélection.
- [ ] **Compact** : patch posé (`dir` = `<workspace>/.drox/sessions`, moteur accepte aussi `workspace`). À dogfood après rebuild `drox.exe`.
- [ ] **Run coupé** : si le shrink bloque le tour, le fil reçoit l’erreur « Contexte saturé… /compact » (plus un Stop silencieux). Boucle ~tours 144–156 toujours ouverte. Trash Windows hors transcript.

## Hors 1.6.16 (sauf si ça bloque)

- Build Linux isolé 1.6.15 (`.deb`) — rsync WSL coincé au ship ; à relancer hors de ce lot si besoin.
