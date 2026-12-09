# Drox 1.6.15

## <span style="color:#3fb950">Nouveautés</span>

- <span style="color:#3fb950">+</span> Jauge **ctx** : camembert à côté du chiffre (remplissage selon `used / max`), survol = compaction, clic = `/compact` (`session.compact`).
- <span style="color:#3fb950">+</span> **`session_search`** : recherche **à la demande** dans l’archive de **cette** discussion (y compris après compact). Pas d’injection automatique.
- <span style="color:#3fb950">+</span> **Keep** des edits agent : **Keep All** au-dessus du composer, Keep par fichier, Keep par hunk dans l’éditeur.
- <span style="color:#3fb950">+</span> Diffs du fil **repliés** par défaut (aperçu des premières lignes `+/-`, sans scroll interne) ; dépliés = diff entier + scroll.
- <span style="color:#3fb950">+</span> Clic sur un diff du chat : ouvre le fichier avec **sélection** du bloc modifié (après Keep aussi).
- <span style="color:#3fb950">+</span> Ajout au fil : un **dossier** (arborescence) ou un **code sélectionné** s’insère comme un fichier, à la suite du texte.

**Ajouts : 6**

## <span style="color:#f85149">Corrections</span>

- <span style="color:#3fb950">+</span> Jauge **ctx** : un seul chiffre (`used / max`), calibré sur le provider — plus de suffixes `estim.` / `provider` qui s’écrasaient.
- <span style="color:#3fb950">+</span> Compaction **avant** l’appel LLM (seuil 85 % + estimate calibré / pessimiste) ; **une** reprise si le provider refuse encore (overflow / OOM).
- <span style="color:#3fb950">+</span> Pendant la génération : scroller le fil ne ramène plus en bas tant qu’on n’y est pas (bouton bas / stick).
- <span style="color:#3fb950">+</span> Keep / hunks dans l’éditeur : un **`file_edit`** sur un fichier **déjà ouvert** affiche bien le diff (Keep / Reject) — plus seulement les fichiers nouveaux.
- <span style="color:#3fb950">+</span> Plus de boutons Undo / Redo sous le diff du chat : Keep All / Keep fichier / hunks dans l’éditeur.
- <span style="color:#3fb950">+</span> Changes (Agent / IDE) : affichage seulement si la racine du workspace a un **`.git`** ; `+/-` vs branche distante (ou HEAD) en temps réel.
- <span style="color:#3fb950">+</span> Keep : dans un même run, les éditions d’un même fichier se **fusionnent** en un seul diff. Au run suivant, **tous** les fichiers encore en attente du run d’avant passent en Keep.
- <span style="color:#3fb950">+</span> Clic sur un diff déjà Keep : sélection **uniquement** des lignes de cette édition. Tant que le Keep est en attente, le clic n’ajoute pas de sélection (hunks colorés).
- <span style="color:#3fb950">+</span> Prompts système plus courts : plus de tour de classification au boot, CORE réduit, `AGENTS.md` plafonné à 4k, carte workspace et tool-guidance hors du blob system.
- <span style="color:#3fb950">+</span> Jauge **ctx** : au rechargement d’une discussion, le dernier `used` est repris depuis `*.ui-stats.json` (plus 0 jusqu’au prochain message).

**Ajouts : 10** · **Suppressions : 0**

**Total des ajouts : 16** · **Total des suppressions : 0**
