# Boucle agent — `agent.run` → `drive_inner`

## Objectif

Décrire le chemin d’un message utilisateur jusqu’à la clôture du run sous pipeline **`tui_mono`**. Un seul comportement (1.6.11).

Carte des modules : [agent-internals.md](agent-internals.md).  
Protocole textuel : [system-prompts-and-phases.md](system-prompts-and-phases.md).

## Sémantique : qu’est-ce qu’un « tour » ?

Un **run** oppose trois acteurs :

1. **Le modèle** — texte + éventuels `tool_calls`.
2. **Le moteur** — gates, permissions, exécution locale ou `tool/exec`, nudges, décision de continuer ou **`Stop`**.
3. **Le client** — affiche les `AgentEvent`, répond à `tool/exec` / `user/ask`.

`Agent::run` expose un **`AgentStream`** (Tokio) : l’UI peint au fil de l’eau.

Plafond : **`max_iterations`** (défaut struct **12** ; l’IDE envoie **50** via RPC, `DROX_DEFAULT_MAX_ITERATIONS`).

## Enchaînement

```text
Client : agent.run(params)
    → handlers::agent_run          (jsonrpc/handlers/mod.rs)
         · build_agent_setup      (LLM, registry, RemoteTool, MCP, session)
         · CORE harness + env + AGENTS.md (drox-prompts)
         · engineProfile ignoré
    → drive_run → Agent::run
    → drive_inner                  (agent/run/drive/mod.rs)
         boucle :
           1. situation card upsert
           2. maybe_snip / compact  (run/lifecycle + compaction/)
           3. llm.stream_chat + ToolSpec (surface L2 / disabledTools)
           4. consume_stream        (agent/consume_llm_stream.rs)
           5. clôture ? (voir § Clôture)
           6. sinon tools           (lots parallèles si sûrs)
           7. sinon nudges          (`<system-update>`, loop, ForceConclude)
    → agent/event (+ shim rail optionnel)
    → agent/done
```

## Clôture

Un tour **sans** `tool_call` ferme le run parent **et** l’enfant Explore. `[phase: done]` n’est pas exigé. Un todo ouvert ne retient pas le run.

- Tour **vide** (thinking seul compris) : un nudge empty turn, puis au tour vide suivant **« Run terminé »**.
- Affichage : [`loop_close/engine_closure.rs`](../../../drox-engine/drox/crates/drox-engine/src/agent/loop_close/engine_closure.rs).

### Explore (`explore_execution`)

Même règle : tour sans outil → **Stop** ; le rapport suit (`explore_commit` / `<background-result>`).

## Gates

| Gate | Effet |
|------|--------|
| `todo_write` avant mutation | Conseil. Aucun blocage mutateur |
| Todos ouverts | N’empêchent pas la clôture parent |
| Mutation sans `testing` | N’empêche pas la clôture |
| Professor | Retiré du catalogue parent ; chaîne `professor` → mode permission défaut |
| **LoopDetector** | Warn → ForceConclude (tools off) → **SyntheticDone** — [agent-internals.md](agent-internals.md#loopdetector-escalade-2026-10) |

## Outils dans la boucle

Par `tool_call`. Les appels indépendants du même message partent en lots parallèles si `is_concurrency_safe` :

1. Pre-gates (`run_tool_pre_gates` — [`run/lifecycle.rs`](../../../drox-engine/drox/crates/drox-engine/src/agent/run/lifecycle.rs))
2. `PermissionPolicy` + moteur `drox-permissions`
3. Hooks `.drox/hooks.json`
4. Local (`drox-tools`) ou **remote** (`tool/exec`)
5. Format résultat (spill / profil — `dispatch` + `tool_result_spill`)
6. Message tool → tour suivant

Parallélisme : [`tools/orchestration.rs`](../../../drox-engine/drox/crates/drox-engine/src/tools/orchestration.rs) — défaut **8**. Détail : [tools-and-permissions.md](tools-and-permissions.md).

## Contexte

`maybe_snip` : estimation tokens (`drox-context`), snip froid, compaction live → `ContextSnip` / `ContextCompacted`.  
Situation card : résumé court réinjecté chaque tour ([`situation/`](../../../drox-engine/drox/crates/drox-engine/src/agent/situation/)).

Voir [sessions-and-memory.md](sessions-and-memory.md).

## AgentEvent

Émis vers le client (`agent/event`). Variantes principales ([`event.rs`](../../../drox-engine/drox/crates/drox-engine/src/event.rs), `#[non_exhaustive]`) :

| Variant | Rôle |
|---------|------|
| `PhaseEnter` / `PhaseClose` | Phases (+ thinking natif si activé) |
| `TextDelta` | Texte assistant streamé |
| `ToolStart` / `ToolFinish` / `ToolProgress` | Cycle outil |
| `ContextUsage` / `TurnUsage` | Tokens |
| `ContextSnip` / `ContextCompacted` | Budget contexte |
| `MemoryPersisted` | Archive mémoire session |
| `RunObjective` | Objectif verrouillé |
| `ScopeParkingUpdate` | Scope différé |
| `HookProgress` | Hook long |
| `Stop` | Fin de run |

## Fichiers

| Rôle | Chemin |
|------|--------|
| Boucle | [`agent/run/drive/mod.rs`](../../../drox-engine/drox/crates/drox-engine/src/agent/run/drive/mod.rs) |
| API + spawn | [`agent/run/api.rs`](../../../drox-engine/drox/crates/drox-engine/src/agent/run/api.rs) |
| Lifecycle / snip / gates outil | [`agent/run/lifecycle.rs`](../../../drox-engine/drox/crates/drox-engine/src/agent/run/lifecycle.rs) |
| Stream LLM | [`agent/consume_llm_stream.rs`](../../../drox-engine/drox/crates/drox-engine/src/agent/consume_llm_stream.rs) |
| Config / profil | [`agent/config.rs`](../../../drox-engine/drox/crates/drox-engine/src/agent/config.rs) |
| Événements | [`event.rs`](../../../drox-engine/drox/crates/drox-engine/src/event.rs) |
| Compaction | [`compaction.rs`](../../../drox-engine/drox/crates/drox-engine/src/compaction.rs) |
| Permissions run | [`agent_permissions.rs`](../../../drox-engine/drox/crates/drox-engine/src/agent_permissions.rs) |
| RPC entrée | [`handlers/mod.rs`](../../../drox-engine/drox/crates/drox-cli/src/jsonrpc/handlers/mod.rs) |
