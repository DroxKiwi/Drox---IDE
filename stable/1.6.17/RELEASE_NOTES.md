# Drox IDE 1.6.17

## Nouveautés

- Jauge **ctx** : survol 2 s (curseur pointeur + barre qui se remplit), puis clic = compaction. Un clic avant la fin du délai ne fait rien.

## Corrections

- Changes / Commit / Commit & Push : s’affichent dès qu’un workspace racine git a des fichiers non commités — plus seulement après le premier `file_edit` Drox.
- Clic sur un diff du chat pour un fichier créé : hunks vert/rouge (Keep), comme pour une édition d’un fichier déjà existant.
- Même fil : après un run coupé, on peut reprendre et compacter.
- Bash du chat : Ctrl+C ou fermeture du terminal termine l’outil. Le modèle reprend avec la sortie déjà capturée.

## Prérequis

- Windows 10 ou plus récent (64 bits) / Linux x64
- [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (Windows)
- [Ollama](https://ollama.com/) pour le chat local (optionnel)

## Licence

Basé sur Code OSS (MIT). Voir [NOTICE.md](../../NOTICE.md).
