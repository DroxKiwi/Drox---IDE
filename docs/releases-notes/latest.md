# Drox 1.6.15

## <span style="color:#3fb950">Nouveautés</span>

- <span style="color:#3fb950">+</span> Revue des diffs agent à trois niveaux, façon Cursor : **Keep all** au-dessus du composer en fin de run, **Keep** par fichier (clic sur un diff du fil → fichier ouvert dans l’IDE), **Keep** par hunk dans l’éditeur.
- <span style="color:#3fb950">+</span> Jauge **ctx** : camembert à côté du chiffre, survol = compaction, clic = `/compact` (`session.compact`).

**Ajouts : 2**

## <span style="color:#f85149">Corrections</span>

- <span style="color:#3fb950">+</span> Pendant une génération, scroller le fil vers le haut ou le bas ne doit plus être repris par un auto-scroll / auto-focus (saccades).
- <span style="color:#3fb950">+</span> Jauge **ctx** : un seul chiffre (`used / max`), calibré sur le provider — plus de suffixes `estim.` / `provider` qui s’écrasaient.

**Ajouts : 2** · **Suppressions : 0**

**Total des ajouts : 4** · **Total des suppressions : 0**
