# 1.6.14 — notes

**Statut** : **stable** (`v1.6.14`). Wrap du chat (fil + composer) calé sur la colonne visible, pas sur la largeur de la fenêtre.
**Base** : Drox `1.6.13` (`903919c35ad` sur `main`, tag `v1.6.13`).
**Précédent** : [1.6.13](../1.6.13/NOTES.md).

Notes produit : [archives/1.6.14.md](../../releases-notes/archives/1.6.14.md). Archive de la 1.6.13 : [archives/1.6.13.md](../../releases-notes/archives/1.6.13.md).

## Wrap colonne visible (décidé)

Repro : fenêtre étroite OK ; si on élargit la fenêtre Agents / discussion, le cadre du chat (composer, bulles) ne grandit pas, mais le retour à la ligne des caractères suit la fenêtre → débordement (`oooo…` hors cadre, fil derrière le composer).

Cause : le layout Monaco / liste utilise la largeur du pane ; le cadre CSS est plafonné (950px Agents, 760px IDE).

Correctif : même plafond visuel 950px sur `.drox-discussion-shell` ; le layout de l’éditeur prend `clientWidth` du `.interactive-input-part`.
