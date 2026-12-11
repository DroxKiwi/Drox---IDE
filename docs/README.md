# Documentation Drox

Ce dossier est la doc du produit. Les notes de travail par version (plans, diagnostics, passations) restent sur la machine et ne sont pas dans git.

La référence **vivante** (moteur 1.6.11, tutoriels, pédagogie) est sous [`docs_produit/`](docs_produit/). Les dossiers `docs/1.x/` sont l’historique de livraison.

| Entrée | Contenu |
|--------|---------|
| [Notes de mise à jour](releases-notes/latest.md) | Ce qui change dans la version en cours |
| [Tutoriels](docs_produit/tutorials/README.md) | IDE, chat, Codebase, régulation, SDTCM, Traffic, Ports, Models |
| [Moteur](docs_produit/engine/README.md) | Référence du moteur (`tui_mono`) |
| [Pédagogie](docs_produit/pedagogie/README.md) | Lecture guidée du moteur, ligne à ligne |

## Moteur

| Document | Contenu |
|----------|---------|
| [Architecture](docs_produit/engine/architecture-overview.md) | Crates et clients |
| [JSON-RPC](docs_produit/engine/jsonrpc-protocol.md) | Wire NDJSON |
| [Boucle agent](docs_produit/engine/agent-run-loop.md) | `agent.run` |
| [Internes](docs_produit/engine/agent-internals.md) | Gates, anti-boucle, situation card |
| [Prompts](docs_produit/engine/system-prompts-and-phases.md) | Harness, schémas d’outils, clôture |
| [Outils et permissions](docs_produit/engine/tools-and-permissions.md) | Palette, surface L2, hooks |
| [Sessions et mémoire](docs_produit/engine/sessions-and-memory.md) | JSONL, compaction |
| [Backends](docs_produit/engine/llm-backends.md) | Ollama et OpenAI-compatible |
| [MCP et sous-agents](docs_produit/engine/mcp-and-subagents.md) | Explore, `task` |
| [Clients](docs_produit/engine/clients-tui-vs-rpc.md) | TUI et RPC |
| [Intégration IDE](docs_produit/engine/ide-integration.md) | Spawn et bridge |
| [Régulation](docs_produit/engine/model-regulation.md) | Notes L1–L5 |
| [Codebase](docs_produit/engine/codebase-and-rag.md) | Index local |
| [Guide développeur](docs_produit/engine/developer-guide.md) | Build et tests |
| [Glossaire](docs_produit/engine/glossary.md) | Lexique |
