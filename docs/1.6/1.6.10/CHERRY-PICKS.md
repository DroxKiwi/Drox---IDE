# 1.6.10 — cherry-picks VS Code

**Statut** : liste. Les correctifs de sécurité qui s’appliquent au bureau sont dans l’arbre, pas encore commités. Les features ne sont pas intégrées.
**Base** : Drox sur VS Code `1.127.0`.
**Plafond** : stable `1.148` (25 novembre 2026).
**Notes** : [code.visualstudio.com/updates](https://code.visualstudio.com/updates).

On retient ce qui sert l’éditeur, le terminal, git, le debug, les fichiers, MCP et la sécurité du bureau. Copilot, l’Agent Host, les abonnements, la télémétrie et la réécriture du chat natif restent dehors.

## Faille de sécurité

Chaque issue des jalons `1.128.1`, `1.132.1`, `1.136.2`, `1.141.1` et `1.145.3` a été lue. Copilot, l’Agent Host, Azure DevOps et le tunnel sont laissés. Le correctif est porté quand le commit s’applique sur `1.127`, ou quand le même contrôle a été recopié à la main.

### Porté

Pastille verte : le correctif est dans l’arbre.

| | CVE | Commit | Quoi |
|---|-----|--------|------|
| 🟢 | CVE-2026-57101 | `bc2d56c6f8da` | Notebook Mermaid : le contenu non fiable ne contourne plus le mode restreint |
| 🟢 | CVE-2026-57102 | `236fa7d8ea86` | Worker d’extension : plus d’exécution cross-origin |
| 🟢 | CVE-2026-69278, CVE-2026-58650 | `3154a68fc151` | Le terminal ne démarre pas dans un workspace non fiable |
| 🟢 | CVE-2026-102233 | `1c89ae435d71` | La relance du terminal repasse par le même contrôle de confiance |
| 🟢 | CVE-2026-102234 | `2381ffb2918c` | Les schémas de liens du terminal ne contournent plus la confiance |
| 🟢 | CVE-2026-102235 | `79ba0f2d5a72` | Les liens OSC 99 du terminal ne lancent plus une commande |
| 🟢 | CVE-2026-81383 | `461bd99584a7` | Une webview ne lit plus hors de `localResourceRoots` |
| 🟢 | CVE-2026-70334, CVE-2026-81376 | `0684cb5905a3` | Un objet de config imbriqué ne réactive plus un réglage restreint |
| 🟢 | CVE-2026-81377 | `6a88486bf4f0` | Le nom d’un serveur MCP ne sort plus du dossier de stockage |
| 🟢 | CVE-2026-120779 | `305e2483c2ae`, `e3a49623dd79` | Une notification d’élicitation MCP ne porte plus un message contrôlé par le serveur |
| 🟢 | CVE-2026-119976 | `da88f7969dbf` | Une image Markdown en chemin UNC ne passe plus par `vscode-file` sans allowlist |
| 🟢 | sans CVE public dans l’issue | `0f9fbffbe154`, `e64c53effb75` | `__proto__` n’est plus un setter pendant la fusion de configuration |
| 🟢 | sans CVE public dans l’issue | `99c4193564f3` | Une valeur mal formée de `security.workspace.trust.enabled` ne désactive plus la confiance |
| 🟢 | sans CVE public dans l’issue | `b31ca92facb6` | Le dialogue de confiance d’un éditeur n’interprète plus le nom d’éditeur comme du Markdown à liens |
| 🟢 | sans CVE public dans l’issue | `6471d0d67349` | Le texte de galerie d’une extension n’est plus rendu comme du Markdown exécutable |
| 🟢 | sans CVE public dans l’issue | `e82ead06d941` | Un nom d’éditeur hérité (`constructor`, etc.) ne passe plus la politique d’extensions autorisées |

### Laissé

| Sujet | Pourquoi |
|-------|----------|
| Jeton Copilot, hooks Copilot, chat Copilot, filtres réseau de l’agent, commandes locales de l’Agent Host, Azure DevOps | Hors du bureau Drox |
| Tunnel et confiance sautée pour le remote tunnel (`341417`) | Le tunnel est hors sujet |
| URL web distante (`330311`) et Fetch Web Page (`330328`) | Le correctif n’est pas public : il est dans `vscode-private` |
| Contournement webview distante, chemins Windows, URL de confiance, liens d’installation MCP, transport SSE, bac à sable MCP partagé, confiance d’un workspace HTTP, clés de config en pointillés, polices CSS, `serve-web` | Le commit public ne s’applique pas sur le code `1.127` |
| Auto-attach du debug JS (`f25c662c6bfe`) | Le correctif est un paquet `js-debug` `1.140.1`, pas un diff du workbench. Drox est encore en `1.117.0` |
| Notifications durcies (`fab0e01e6b77`) et le gros cherry-pick `7422e06ada97` | Le commit mélange le correctif avec Copilot et une refonte. Il n’a pas été rejoué en bloc |

## Feature mécanique

Pastille verte : porté dans cette passe. Les autres lignes de ce tableau n’étaient pas dans le lot, ou le commit ne s’applique pas.

| | Version | Quoi | Pourquoi | Lien |
|---|---------|------|----------|------|
| | 1.128 | Raccourcis `systemWide` dans `keybindings.json` | Hors de ce lot | [1.128](https://code.visualstudio.com/updates/v1_128) |
| | 1.130 | Liens de fichiers cliquables dans un diff Git du terminal, y compris avec un préfixe mnémonique | Commit public introuvable, non porté | [1.130](https://code.visualstudio.com/updates/v1_130) |
| | 1.131 | Réglage des annonces lecteur d’écran du terminal, et de l’overlay de taille au redimensionnement | Hors de ce lot | [1.131](https://code.visualstudio.com/updates/v1_131) |
| 🟢 | 1.132 | Bouton copier sur les blocs de code de l’aperçu Markdown | Porté (`4f612f37b71b`) | [1.132](https://code.visualstudio.com/updates/v1_132) |
| | 1.133 | Rechargement auto du HTML dans le navigateur intégré | Hors de ce lot | [1.133](https://code.visualstudio.com/updates/v1_133) |
| | 1.134 | Fermer les autres éditeurs depuis l’onglet | Hors de ce lot | [1.134](https://code.visualstudio.com/updates/v1_134) |
| | 1.136 | Le retour à la ligne tient compte des décorateurs, inlay hints et placeholders de breakpoint | Commit public introuvable, non porté | [1.136](https://code.visualstudio.com/updates/v1_136) |
| | 1.136 | Plus de délai de 5 s au lancement d’une commande terminal quand l’intégration shell est prête | Commit public introuvable, non porté | [1.136](https://code.visualstudio.com/updates/v1_136) |
| | 1.137 | Disposition du diff choisie de la même façon pour un fichier, un multi-fichiers et l’éditeur de changements | Commit public introuvable, non porté | [1.137](https://code.visualstudio.com/updates/v1_137) |
| 🟢 | 1.139 | Indicateurs de lignes repliées | Porté : réglage `editor.renderWordWrapIndicator` (`c9eff0107c1f`). Le second commit de la gouttière ne s’applique pas. Les crochets fermants en double ne sont pas dans ce commit | [1.139](https://code.visualstudio.com/updates/v1_139) |
| | 1.140 | Sensibilité à la casse du texte sélectionné, réglable | Hors de ce lot | [1.140](https://code.visualstudio.com/updates/v1_140) |
| 🟢 | 1.140 | `git.worktreeSymlinkFolders` | Réécrit dans l’extension git seulement. Un nouveau worktree symlinke les dossiers ignorés qui matchent le réglage | [1.140](https://code.visualstudio.com/updates/v1_140) |
| | 1.140 | Serveurs MCP dans la configuration portable | Commit public introuvable, non porté | [1.140](https://code.visualstudio.com/updates/v1_140) |
| | 1.142 | Fusion des surbrillances de document venues de plusieurs fournisseurs | Hors de ce lot | [1.142](https://code.visualstudio.com/updates/v1_142) |
| | 1.144 | Sous Windows, les boîtes des commandes du terminal passent devant la fenêtre | Commit public introuvable, non porté | [1.144](https://code.visualstudio.com/updates/v1_144) |
| | 1.144 | `issueReporter.additionalRepositories` | Le commit `d63e5beed901` refait le rapporteur et embarque Copilot. Non rejoué | [1.144](https://code.visualstudio.com/updates/v1_144) |
| | 1.145 | Montrer des fichiers précis dans un dossier exclu | Commit public introuvable, non porté | [1.145](https://code.visualstudio.com/updates/v1_145) |
| 🟢 | 1.146 | Mermaid 12 pour l’aperçu Markdown et les notebooks | Dépendances et rendu portés (`5a2773ddf0e5`, sans le lockfile). `npm install` dans l’extension reste à faire | [1.146](https://code.visualstudio.com/updates/v1_146) |
| | 1.148 | `diffEditor.diffAlgorithm` = `advanced-wasm` | Le commit `abb543499814` exige `@vscode/diff` et un lockfile pnpm absents de `1.127` | [1.148](https://code.visualstudio.com/updates/v1_148) |
| | 1.148 | CLI Rust environ 40 % plus petit | Hors de ce lot | [1.148](https://code.visualstudio.com/updates/v1_148) |
| | 1.148 | Bouton plein écran des applications MCP | Hors de ce lot | [1.148](https://code.visualstudio.com/updates/v1_148) |
| | 1.148 | User-agent et authentification Basic du navigateur intégré | Hors de ce lot | [1.148](https://code.visualstudio.com/updates/v1_148) |

## Feature visuel

`workbench.experimental.modernUI` est activé par défaut : barres latérales et panneau en cartes, coins et espacements du lot déjà présent dans l’arbre. Le réglage reste désactivable.

| Version | Quoi | Pourquoi | Lien |
|---------|------|----------|------|
| 1.128 | Emplacement des onglets du navigateur intégré : groupe actif, groupe latéral, ou fenêtre | Les aperçus ne se mélangent plus aux fichiers | [1.128](https://code.visualstudio.com/updates/v1_128) |
| 1.136 | Densité Compact de la fenêtre d’édition | Moins d’espace perdu entre les panneaux | [1.136](https://code.visualstudio.com/updates/v1_136) |
| 1.136 | Suggestions d’orthographe dans un champ du navigateur intégré | Correction sans quitter l’aperçu | [1.136](https://code.visualstudio.com/updates/v1_136) |
| 1.140 | Texte du terminal plus net sur macOS, expérimental | Lisibilité du terminal | [1.140](https://code.visualstudio.com/updates/v1_140) |
| 1.141 | Menus et overlays en verre dépoli | Rendu du workbench, expérimental | [1.141](https://code.visualstudio.com/updates/v1_141) |
| 1.146 | Contour clavier visible sur la page d’accueil | Le focus clavier se voit | [1.146](https://code.visualstudio.com/updates/v1_146) |
| 1.147 | Coins et espacements des panneaux réglables | La densité du layout se règle sans thème custom | [1.147](https://code.visualstudio.com/updates/v1_147) |
| 1.148 | Bouton « nouvel onglet » et liste d’actions d’un fichier sans titre | Moins de clics accidentels sur la première ligne | [1.148](https://code.visualstudio.com/updates/v1_148) |
| 1.148 | Commentaires flottants, expérimentaux | Le fil de commentaire n’écarte plus le code | [1.148](https://code.visualstudio.com/updates/v1_148) |
