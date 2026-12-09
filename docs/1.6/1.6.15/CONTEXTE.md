# 1.6.15 — contexte : situation Drox vs Cline / Pi / OpenCode

Lecture pour décider le lot, **pas** un plan d’implémentation. Cadrage : [NOTES.md](NOTES.md).

## 1. Où on en est dans Drox (1.6.14)

### Jauge UI

- Pastille `ctx used / max` : `droxAgentsChatStatusBar.ts`.
- `max` = `drox.numCtx` clampé (pas le `n_ctx` réel du serveur).
- `used` alterne :
  - **`provider`** : `usage.input_tokens` du dernier tour (`turn_usage` / `stop`) ;
  - **`estimate`** : tokens après compaction live.
- Tooltip déjà : *estim. = RoughTokenCounter, provider = model usage.input_tokens* — deux vérités. L’utilisateur voit `estim.` ou `provider` collé au chiffre ; ça **change selon l’événement**, pas selon le tokenizer du backend.

### Budget moteur

- `ContextPolicy::for_model_context_window(num_ctx)` : fenêtre = `numCtx` utilisateur.
- Compteur : **`ClineStyleTokenCounter`** = `chars.div_ceil(3)`. Tiktoken existe (`cl100k` / `o200k`) mais **n’est pas** branché sur la politique live.
- Charge requête : messages **+ JSON des tool specs** (`estimate_request_load`) — bien. Le tokenizer provider (Qwen, Llama, Mistral…) **n’est pas** celui de chars/3 ni cl100k.
- Shrink (`shrink_phase.rs`) : si au-dessus d’autocompact → microcompact → snip → live/basic ; **blocage 97 %**.
- Si le tour précédent a un `input_tokens` provider >> estimate, le budget est **divisé** (`MAX_INPUT_UNDERESTIMATE_FACTOR` = 4). Ça compacte plus tôt **quand** le provider a déjà répondu. **Premier** gros tour / Ollama natif : pas encore de floor provider → on envoie trop, OOM / 400.

### Compaction

- Live LLM (`try_live_compact`) : résumé du préfixe, queue courte (`LIVE_COMPACT_TAIL_KEEP_MESSAGES = 4`, max 20 % de la fenêtre), checkpoint ≤ 3k car.
- Basic compact (sans 2e LLM) aussi sur le chemin shrink.
- `/compact` et outil `session_compact` → `session.compact`.
- **Pas** de clic sur la pastille ctx ; hover = tooltip technique, pas une consigne d’action.
- JSONL réécrit après compact (1.6.0 C-1) — le fil UI reste ; le **modèle** voit le checkpoint + queue.

### Chat long / « tu te souviens »

- `session_search` : RAG léger sur **mémoire longue** (résumés de compaction indexés côté IDE). Stub moteur ; exécution client.
- Famille mémoire **off par défaut** (`drox.memory` temporairement off).
- 1.6.1 avait mis **hors table** le « RAG transcript ». 1.6.15 **rouuvre** une recherche **à la demande** dans l’historique du **même** chat (pas une injection auto).
- Aujourd’hui, une question « il y a un moment » **sans** outil ne voit que la queue + checkpoint. Rien n’interroge le JSONL ancien sauf si mémoire + `session_search` sont on et que le modèle appelle l’outil.

### Écart vs le cadrage

| Attendu 1.6.15 | 1.6.14 |
|----------------|--------|
| Un chiffre = ce que le provider charge | Deux sources ; max = knob UI |
| Compact avant OOM, tous backends | Compact sur chars/3 + 97 % ; floor provider **après** un tour |
| Clic ctx → compact | Tooltip seulement |
| 1M d’historique, 256k de fenêtre, rappel **demandé** | Compact lossy ; search optionnelle et hors transcript brut |

## 2. Cline

Sources : [Auto Compact](https://docs.cline.bot/features/auto-compact), DeepWiki context management, issues [#13989](https://github.com/cline/cline/issues/13989) [#15661](https://github.com/cline/cline/issues/15661), PR [#11894](https://github.com/cline/cline/pull/11894).

- **Auto compact** près de la limite : résumé agentic (tool call) ou **basic** (troncature déterministe, pas de 2e LLM).
- Basic : métriques `inputTokens+outputTokens` **par message** si dispo, sinon `chars/3` ; trigger = `maxInput − maxOutput` ; cible **80 %** du trigger (pas coller au plafond).
- Overflow **après** 400 provider : recovery compact + retry (si le tour n’a pas fini).
- Piège documenté : compact budgété sur une fenêtre **différente** de celle du serveur (`n_ctx` Ollama vs 128k défaut). Fix : **même** metadata résolue pour overflow **et** compact (~90 % de `contextWindow`).
- Compact **post-tour** : un tool_result qui saute 115k → 131k **passe** le check, le serveur refuse **avant** réponse → auto-compact jamais atteint. Leçon : estimer **la requête suivante** (schemas + nouveau user + tools) **avant** l’HTTP.

Drox a déjà repris une partie (1.6.10 : prepareTurn / shrink / 97 %). Il manque : **même fenêtre que le serveur**, réserve output dans le trigger, compact **pre-request** obligatoire, recovery 1-shot.

## 3. Pi / OpenClaw

Sources : [compaction OpenClaw](https://docs.openclaw.ai/concepts/compaction), runner `pi-embedded-runner/compact.ts`.

- Compact **avant** chaque requête si charge ≥ min(85 % fenêtre, fenêtre − réserve output).
- `/compact` manuel ; overflow → **un** compact + **un** retry.
- Checkpoint **structuré** (Goal, Pending, Decisions, Exact identifiers…) budget ~6k tokens, mis à jour **en place**.
- **Le fichier session garde tout** ; compact ne change que `buildSessionContext()` (`firstKeptEntryId`). Option `truncateAfterCompaction` pour ne pas faire gonfler le JSONL à l’infini — distinct du rappel historique.
- Idle compact (opt-in) : checkpoint pendant que le prompt cache est chaud.

Leçon Drox : **persister le brut** (ou un index) pour « tu te souviens » ; la fenêtre modèle = checkpoint + queue. Clic jauge = `/compact` Pi.

## 4. OpenCode

Sources : [docs compaction](https://opencode.ai/docs/compaction), [internes V2](https://jczhu.com/blog/opencode-v2-compaction-internals/).

- Auto **on** par défaut. `keep.tokens` ≈ 15k de **récent verbatim** à côté du résumé.
- `buffer` : part de fenêtre **laissée libre** (défaut ~15 %, min 16k) — `"20%"` compacte vers 80 % **quel que soit** 128k ou 1M.
- Compact **avant** l’essai provider : `estimated > limit − max(output, buffer)`.
- Recovery overflow **une** fois si pas encore d’output durable.
- Compact **background** : résumé d’avance pour ne pas bloquer le tour.
- Fenêtre = `min(limit.input, limit.context)` du **modèle** ; sans limite déclarée → seulement recovery overflow.

Leçon Drox : **buffer en %** (un knob pour tous les `numCtx`) ; garder une queue tokenisée, pas seulement N messages.

## 5. Synthèse — quoi copier (contrat, pas le code)

| Mécanisme | Cline | Pi / OpenClaw | OpenCode | Drox 1.6.14 | Piste 1.6.15 |
|-----------|-------|---------------|----------|-------------|--------------|
| Compte tokens | usage msg + chars/3 | estimate + usage | estimate requête | chars/3 ; UI = usage **ou** estimate | **Provider usage** dès qu’il existe ; estimate **pessimiste** (même compteur) pour le **prochain** appel ; max = fenêtre **réelle** |
| Quand compact | ~90 % / post-tour + recovery | 85 % **pre-request** + `/compact` + 1 recovery | buffer % **pre-request** + 1 recovery | autocompact + 97 % ; floor provider **après** 1 tour | **Pre-request** + buffer % + réserve output ; **1** recovery ; clic jauge = manuel |
| Ce que le modèle voit | résumé + suite | checkpoint structuré + tail | résumé + ~15k récents | checkpoint 3k car + 4 msgs | Queue en **tokens** (style OpenCode keep) ; checkpoint plus utile (Pi) si on touche le prompt |
| Historique long | task file / pas 1M searchable | JSONL complet, replay borné | session fichier | JSONL réécrit (compact **lossy** sur ce que le run recharge) | **Index / embed du JSONL** (ou des checkpoints) ; outil **à la demande** ; pas d’inject auto |

## 6. « Tu te souviens » — sans heuristique

- **Heuristique interdite** : scorer le user message et coller des chunks dans le system prompt tout seuls.
- **Mécanique** : l’utilisateur (ou le modèle **parce que** l’utilisateur a demandé) appelle un outil du type `session_search` / `history_search` avec la **query**. Embed (ou BM25 + embed) sur le **transcript persistant** du **même** `ses_*`, y compris ce qui n’est plus dans la fenêtre 256k.
- Aujourd’hui `session_search` indexe les **résumés de compaction**, pas le JSONL brut, et la mémoire est **off**. Pour un chat 1M il faudra indexer **le fil** (segments + checkpoints), pas seulement `.drox/memory/sessions`.
- Compact **ne doit pas** être le seul lieu de vérité : si on réécrit le JSONL en perdant le brut, plus rien à embedder. Piste Pi : vue compacte pour le LLM, **archive** pour la search.

## 7. Ordre d’analyse ensuite (pas encore du code)

1. Mesurer l’écart estimate chars/3 vs `usage.input_tokens` **par provider** (Ollama local, Ollama cloud, OpenAI-compat) sur le même fil.
2. Figurer la **fenêtre réelle** (probe `num_ctx` / `limit.context` vs knob).
3. Brancher compact **avant** HTTP avec buffer % + recovery 1-shot.
4. UX jauge (hover + clic).
5. Search à la demande sur l’archive du même chat.
