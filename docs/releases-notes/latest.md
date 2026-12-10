# Drox 1.6.17

## <span style="color:#3fb950">Nouveautés</span>

- <span style="color:#3fb950">+</span> Jauge **ctx** : survol 2 s (curseur pointeur + barre qui se remplit), puis clic = compaction. Un clic avant la fin du délai ne fait rien.

**Ajouts : 1**

## <span style="color:#f85149">Corrections</span>

- <span style="color:#3fb950">+</span> Changes / Commit / Commit & Push : s’affichent dès qu’un workspace **racine git** a des fichiers non commités — plus seulement après le premier `file_edit` Drox (refresh Git au boot, sans attendre un run).
- <span style="color:#3fb950">+</span> Clic sur un diff du chat pour un **fichier créé** : hunks vert/rouge (Keep), comme pour une édition d’un fichier déjà existant — plus un simple surlignage de sélection.
- <span style="color:#3fb950">+</span> Même fil : après un run coupé, on peut **reprendre** et **compacter** (plus d’erreur `session transcript is empty` alors que le fil a déjà des messages ; compact utilisable bien avant 256k).
- <span style="color:#3fb950">+</span> Bash du chat : Ctrl+C ou fermeture du terminal termine l’outil. Le modèle reprend avec la sortie déjà capturée — la carte ne reste plus sur running.

**Ajouts : 4** · **Suppressions : 0**

**Total des ajouts : 5** · **Total des suppressions : 0**
