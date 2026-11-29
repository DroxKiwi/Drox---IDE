# Prompts système et clôture

## Où vit le texte

| Couche | Rôle |
|--------|------|
| **[`drox-prompts`](../../../drox-engine/drox/crates/drox-prompts/)** | **Source de rédaction** — CORE, gates, runtime nudges, Explore, descriptions outils, compaction, lint `claims` |
| **[`drox-cli/src/prompts/mod.rs`](../../../drox-engine/drox/crates/drox-cli/src/prompts/mod.rs)** | Façade CLI / RPC : re-exports + `prepend_core_system_prompt_for_profile` |
| **[`agent/nudges.rs`](../../../drox-engine/drox/crates/drox-engine/src/agent/nudges.rs)** | Pont runtime : re-exports des nudges injectés dans `drive_inner` |

Doc crate prompts (injection, ajout, vérif) : [`drox-prompts/docs/injection-map.md`](../../../drox-engine/drox/crates/drox-prompts/docs/injection-map.md).

Le moteur consomme le flux dans [`consume_llm_stream`](../../../drox-engine/drox/crates/drox-engine/src/agent/consume_llm_stream.rs) et décide la clôture dans [`run/drive/mod.rs`](../../../drox-engine/drox/crates/drox-engine/src/agent/run/drive/mod.rs). Prompt et Rust doivent rester alignés.

## Harness (1.6.11)

Un seul CORE : harness court (rôle, clôture, appels groupés, style, sécu). Le mode d’emploi de chaque outil est dans son **schéma**, pas dans le system. Au premier tour : date, répertoire, git, OS, `.drox/scratch`, et `AGENTS.md` à la racine (64 Ko max). Puces de guidance selon que `bash`, `file_write` et `file_edit` sont encore exposés.

Clôture décrite au modèle : un tour **sans outil** = réponse finale. `[phase: done]` n’est **pas** demandé. `todo_write` est un conseil, jamais une obligation.

Injection RPC : [`build_agent_setup`](../../../drox-engine/drox/crates/drox-cli/src/jsonrpc/handlers/mod.rs) remplit `AgentConfig.system_prompt` + frames intent (`work_plan_frame`, …). `engineProfile` ignoré.

Nudges runtime : éphémères (`<system-update>`), un tour, jamais rejoués. ForceConclude = tools off ce tour.

## Marqueurs `[phase:]`

Le parseur existe encore ([`phase/`](../../../drox-engine/drox/crates/drox-engine/src/agent/phase/)). Si le modèle écrit `[phase: …]`, l’UI peut l’afficher. **Ce n’est plus le contrat.** Jamais un tool `phase` / `set_phase` ([`hallucination.rs`](../../../drox-engine/drox/crates/drox-engine/src/agent/hallucination.rs)).

Le **thinking natif** n’est pas une phase : `Content::Reasoning` est persisté et renvoyé au même modèle.

Détail clôture : [agent-run-loop.md](agent-run-loop.md#clôture).

## Nudges runtime (injection `Message::system`)

Corpus dans **`drox-prompts`** — catégories :

| Catégorie | Exemples |
|-----------|----------|
| **Gates** | `DONE_ONLY_NUDGE`, `MISSING_ANSWERING`, `unfinished_todos`, `CODE_MUTATION_TESTING`, intent-only write |
| **Runtime** | plan frame, post-merge Explore, context-load, step Explore, anti parent-rescue |
| **Loops** | `LOOP_DETECTED`, `LOOP_FORCE_CONCLUDE` (+ SyntheticDone côté code) |
| **Local** | empty turn, soft close check, final answer |

Liste exportée : [`agent/nudges.rs`](../../../drox-engine/drox/crates/drox-engine/src/agent/nudges.rs).

## `todo_write` n’est pas une phase

Anti-pattern : `[phase: todo_write]` + JSON inline.  
Correct : texte en `planning` puis **tool_call** `todo_write`.

## Mémoire et clôture

- Archives **`.drox/memory/sessions/`** après run non trivial ([`memory.rs`](../../../drox-engine/drox/crates/drox-engine/src/memory.rs)).
- `session_end` : registry oui, **filtré** du LLM — clôture fil = commande utilisateur IDE.

## Mode professor / course

Retiré du moteur. Une chaîne `professor` retombe sur le mode de permission par défaut. L'outil `course_plan_write` n'est plus enregistré. Le texte `PROFESSOR_MODE_SUPPLEMENT` reste dans le catalogue de prompts et n'est plus envoyé.

## Lien UI

`PhaseEnter` / `PhaseClose` depuis `consume_stream` → [ide-integration.md](ide-integration.md) · shim [`ide_event_shim.rs`](../../../drox-engine/drox/crates/drox-cli/src/jsonrpc/ide_event_shim.rs).
