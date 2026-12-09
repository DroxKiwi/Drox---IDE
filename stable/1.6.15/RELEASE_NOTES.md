# Drox IDE 1.6.15

## Nouveautés

- Jauge **ctx** : camembert, compaction au survol, clic = `/compact`.
- **`session_search`** : recherche à la demande dans l’archive de cette discussion.
- **Keep** des edits agent : Keep All, Keep par fichier, Keep par hunk.
- Diffs du fil repliés par défaut ; clic après Keep = sélection des lignes de cette édition.
- Ajout au fil : dossier ou code sélectionné.

## Corrections

- Un seul chiffre ctx (`used / max`) ; reprise au rechargement d’une discussion.
- Compaction avant l’appel LLM (anti-OOM) ; une reprise si le provider refuse.
- Scroll du fil pendant la génération : plus de rappel en bas tant qu’on n’y est pas.
- Keep / hunks sur un fichier déjà ouvert ; fusion des éditions d’un même run ; auto-Keep au run suivant.
- Changes seulement si la racine a un `.git`.
- Prompts système plus courts (pas de tour de classification au boot).

## Prérequis

- Windows 10 ou plus récent (64 bits) / Linux x64
- [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (Windows)
- [Ollama](https://ollama.com/) pour le chat local (optionnel)

## Licence

Basé sur Code OSS (MIT). Voir [NOTICE.md](../../NOTICE.md).
