# Drox 1.6.15

## <span style="color:#3fb950">Nouveautés</span>

- <span style="color:#3fb950">+</span> Jauge **ctx** : camembert à côté du chiffre (remplissage selon `used / max`), survol = compaction, clic = `/compact` (`session.compact`).
- <span style="color:#3fb950">+</span> **`session_search`** : recherche **à la demande** dans l’archive de **cette** discussion (y compris après compact). Pas d’injection automatique.
- <span style="color:#3fb950">+</span> **Keep** des edits agent : **Keep All** au-dessus du composer, Keep par fichier, Keep par hunk dans l’éditeur.
- <span style="color:#3fb950">+</span> Diffs du fil **repliés** par défaut (aperçu des premières lignes `+/-`, sans scroll interne) ; dépliés = diff entier + scroll.

**Ajouts : 4**

## <span style="color:#f85149">Corrections</span>

- <span style="color:#3fb950">+</span> Jauge **ctx** : un seul chiffre (`used / max`), calibré sur le provider — plus de suffixes `estim.` / `provider` qui s’écrasaient.
- <span style="color:#3fb950">+</span> Compaction **avant** l’appel LLM (seuil 85 % + estimate calibré / pessimiste) ; **une** reprise si le provider refuse encore (overflow / OOM).
- <span style="color:#3fb950">+</span> Pendant la génération : scroller le fil ne ramène plus en bas tant qu’on n’y est pas (bouton bas / stick).

**Ajouts : 3** · **Suppressions : 0**

**Total des ajouts : 7** · **Total des suppressions : 0**
