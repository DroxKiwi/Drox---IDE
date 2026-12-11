# 1.6.18 — notes

**Statut** : **stable** — tag [`v1.6.18`](https://github.com/DroxKiwi/Drox---IDE/releases/tag/v1.6.18).
**Base** : Drox `1.6.17` (`3a5078f2547` sur `main`, tag `v1.6.17`).
**Précédent** : [1.6.17](../1.6.17/NOTES.md).

Notes produit : [archives/1.6.18.md](../../releases-notes/archives/1.6.18.md). Archive de la 1.6.17 : [archives/1.6.17.md](../../releases-notes/archives/1.6.17.md).

## Avancement

- [x] Modes Plan (onglet éditable, encart Build / Cancel, markdown masqué) et Debug (logs `.drox/debug-session.log`), raccourci Maj+Tab.
- [x] Shell : timeout 30 s par défaut, `timeout_min`, coupure claire, plus d’attente si le prompt est revenu. Chaque bash passe par un terminal Drox visible, fermé à la fin de la commande.
