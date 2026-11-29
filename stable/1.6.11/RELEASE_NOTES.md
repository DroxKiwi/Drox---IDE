# Drox IDE 1.6.11

## Nouveautés

- Un seul comportement moteur, celui de l'ancien profil LLM. Plus de variante selon la taille du modèle.
- Lectures, recherches et modifications indépendantes dans le même message, jusqu'à 8 appels.
- La surface d'outils (`core` / `standard` / `full` / `custom`) est le seul levier pour retirer des outils. Défaut : `standard`.
- Une réponse sans appel d'outil termine le run. Un todo ouvert ne retient pas la clôture.
- `file_read` accepte jusqu'à 8 chemins. Sans plage : 2 000 lignes ou 50 Ko, numéros `N|`, `next_start_line`.
- `grep` renvoie chemin, ligne et fragment ; assez pour éditer sans relire le fichier.
- `file_write` crée ou remplace volontairement. Une retouche passe par `file_edit` (`edits` empilés).
- Plafonds de résultat : `file_read` 50 Ko, `grep` 8 Ko, chaque flux `bash` 12 Ko.
- Harness court. `AGENTS.md` racine au premier tour. Raisonnement natif persisté. Nudges d'un seul tour.
- Carte `file_edit` : extraits empilés. L'éditeur s'ouvre à la première ligne touchée.

## Corrections

- Plus d'obligation `todo_write` avant une modification, ni marqueur `answering` / `done`.
- La carte de situation est une note moteur. Une erreur d'outil reste dans le résultat d'outil.
- `bash` : timeout ou code 1 avec du texte n'est plus une erreur d'outil. Spill `grep` 24 Ko.
- Un zip-diff fichier entier n'écrase plus les extraits. Un second Envoyer pendant un run est ignoré.

## Suppressions

- Profils SLM / MLM / LLM et `drox.engine.profile`. Un ancien réglage `local-9b` / `local-27b` est ignoré.
- Allowlists par profil, CORE distincts par taille, gates professeur dans le catalogue parent.
- Exécution en série imposée aux anciens profils locaux.
- Plafond de 3 `file_read` du même fichier.

## Prérequis

- Windows 10 ou plus récent (64 bits), ou Linux x64 (`.deb`)
- [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (Windows)
- [Ollama](https://ollama.com/) pour le chat local (optionnel)

## Licence

Basé sur Code OSS (MIT). Voir [NOTICE.md](../../NOTICE.md).
