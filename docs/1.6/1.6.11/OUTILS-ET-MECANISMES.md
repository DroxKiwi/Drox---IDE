# Outils et mécanismes — Drox vs OpenCode

Analyse du moteur tel que le **modèle** le voit. Comparaison fonctionnelle : OpenCode (`opencode`, clone hors dépôt). Pas un plan d’implémentation.

Le modèle ne voit pas le code. Il voit un prompt d’environ 11 Ko, des schémas d’outils, puis à chaque tour un JSON d’outil (souvent wrappé `[drox: tool result]`) et une carte de situation. Tout écart entre ce JSON et le disque ou le terminal se lit comme une consigne contradictoire.

OpenCode : harness d’environ 1 Ko, outils `read` / `edit` / `write` / `grep` / `glob` / `shell` / `subagent`.

## Flux d’un tour parent

```mermaid
flowchart TD
  userMsg[Message utilisateur]
  preTurn[pre_turn: carte situation]
  hist[history_transport: slim edits appliques]
  llm[Appel LLM]
  tools{Appels outils?}
  exec[Exec Rust ou IDE]
  spill[Spill si trop gros]
  after[after_tools + loop detector]
  stop[Fin du run]
  userMsg --> preTurn --> hist --> llm --> tools
  tools -->|oui| exec --> spill --> after --> llm
  tools -->|non| stop
  after -->|ForceConclude| llm
```

Boucle dans `drox-engine/.../agent/run/drive/mod.rs` : `pre_turn` → `llm_turn` → `text_gates` → exécution → `after_tools`.

- Un tour **sans outil** arrête le parent **et** l’enfant Explore.
- L’enfant livre encore via `explore_commit` ; plus de `[phase: answering]` / `[phase: done]`.
- Plafond IDE : **50 tours** (`DROX_DEFAULT_MAX_ITERATIONS`).

Exécution **IDE** (Chat et Agent) : `bash`, `file_edit`, `file_write`, `notebook_edit`, `lsp`, `codebase_search`, `session_*`, `sdtcm_align` — `droxClientToolsService.ts`. Le reste tourne dans `drox.exe`.

## Outils quotidiens

| Outil Drox | OpenCode | Exéc. | Bornes | Risque |
|------------|----------|-------|--------|--------|
| `file_read` | `read` | Rust | 2000 lignes / 50 Ko, `N\|`, `next_start_line` | Plage sans numéros = faux fichier (corrigé) |
| `file_edit` | `edit` | IDE | extraits empilés (`edits[]`) ; parallèle = fichiers distincts | Carte `+/−` = hunks, pas zip-diff du fichier entier |
| `file_write` | `write` | IDE | création ou remplacement entier volontaire | Retouche ciblée = `file_edit` |
| `grep` | `grep` | Rust | 300 matches, JSON 8 Ko, spill 24 Ko | Avant : spill 512 octets coupait le JSON |
| `glob` | `glob` | Rust | spill 8 Ko | Fanout tronqué |
| `bash` | `shell` | IDE | `lifetime` `run`\|`persist`, `terminal_id`, ~60 s, 12 Ko/stream | Plusieurs PTY persist ; timeout persist = commande encore en cours |
| `task` | `subagent` | Rust | retour immédiat `running` | Rapport via `<background-result>` ; clôture enfant = tour sans outil |
| `workspace_map_read` | — | Rust | carte `.drox` | Peut être `stale` |
| `todo_write` | `todowrite` | Rust | 1 `in_progress` | Toujours exposé |
| `ask_user_question` | `question` | Rust | seul dans le tour | Nudge POST_ASK après |

Moins fréquents : `web_*`, `lsp`, `codebase_search`, `memory_*`, `skill_*`, `session_note`, `session_compact`, `git_worktree_*`, `notebook_edit`, `explore_index_list` / `explore_artifact_read`, `delete_path`, `copy_path`. `session_end` est masqué. MCP `mcp__*` si branché.

OpenCode n’a pas de carte workspace, pas de spill à 512 octets, pas de wrappage `[drox: tool result]`. `shell` = PTY persistant ; sortie trop grande → fichier `tool-output/` + preview. `read` paginé (`next`). `edit` fuzzy + hint si échec. Continuation si le modèle est coupé par la limite de tokens.

## Mécanismes hors outil

| Mécanisme | Drox | OpenCode | Risque modèle |
|-----------|------|----------|----------------|
| Prompt cœur | harness EN court + env + `AGENTS.md` racine + descriptions d’outils | ~1 Ko + env + AGENTS + 1 ligne / outil | Aligné sur le découpage OpenCode |
| Reasoning | Rejoué (même modèle), fingerprint loop sans thinking | Rejoué si même modèle | Aligné |
| Nudges | Éphémères (`<system-update>`), ForceConclude = tools off ce tour | `initial` / `changed` + MAX_STEPS | Aligné |
| Fin de run | Réponse sans outil ; pause si `task` encore running | Drain jobs | Aligné |
| Carte situation | Chaque tour, `engine note only` | Non | L’erreur reste dans le résultat d’outil |
| History slim | Corps des edits **appliqués** retirés | Résultat tel quel | Retry d’un edit déjà appliqué |
| Spill | Seuils par outil | 50 Ko uniforme + fichier | JSON coupé = grep cassé (corrigé) |
| Timeout shell | `timed_out` + texte si Ready | PTY, serveur vivant OK | Corrigé si stdout |
| Boucle | Warn → tools off → Stop | Prompt soft | Même plage relue = boucle (numéros + `next_start_line`) |
| Compaction | Microcompact si fenêtre pleine | Résumé de fil + overflow | Lectures perdues si compact trop tôt |
| Limite tokens sortie | Rien | « Continue, ne te répète pas » | Tours à 6k tokens invisibles (thinking) |
| Dual path | Rust vs IDE pour edit/bash | Un execute | Fuzzy moteur ≠ IDE (IDE aligné) |

## Déjà vus en dogfood

1. Lecture plage ≠ fichier entier — sans `N|` ni `next_start_line`, relance 60–130. Patch : numéros + `next_start_line`.
2. Édition CRLF — lecture en LF, disque en CRLF. Fuzzy IDE.
3. Serveur long = erreur — timeout avec `Ready` n’est plus une erreur d’outil.
4. `grep` 8 Ko puis spill 512 — seuil spill grep 24 Ko.
5. Code 1 avec stdout — plus une erreur d’outil s’il y a du texte.
6. Thinking ~6 300 tokens — le moteur ne coupe pas le raisonnement caché ; OpenCode non plus.
7. Carte situation — plus d’erreur recopiée dans `constraint`.
8. Enfant Explore — même clôture que le parent (tour sans outil).

## Écarts OpenCode encore ouverts

Pas à porter dans cette note.

- Pas de continuation après `finish: length`.
- Pas de daemon `opencode-pty` : PTY = terminaux IDE, plusieurs `persist` via `terminal_id`.
- Fallback moteur `cmd.exe` si le terminal IDE n’a pas capturé (fenêtre sessions).
- `max_iterations` 50 : un run perdu peut durer une heure (thinking), pas 12 tours.
