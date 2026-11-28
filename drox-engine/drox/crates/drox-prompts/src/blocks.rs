//! Messages de **refus** / erreurs outil renvoyés au modèle (hard gate texte).
//!
//! Distincts des nudges soft (`gates` / `runtime`) : ici le moteur a déjà
//! bloqué l'action ; le body explique comment se débloquer.

use crate::entry::{PromptAudience, PromptEntry, PromptIntent, PromptStrength};

// ── Plan / todo gates ───────────────────────────────────────────────────────

pub const MUTATING_TOOL_BEFORE_TODO_WRITE_BLOCKED: &str = "Blocked: you tried to call a \
    **mutating** tool (`file_edit` / `file_write` / `notebook_edit` / `delete_path` / mutating `bash`) before any successful \
    `todo_write` in this run. Planning is required before any mutation — the user \
    wants to see your plan in the to-do widget BEFORE you start changing files or \
    running write commands. Call `todo_write` first with at least one item describing \
    what you're about to do, then retry your mutation. Read-only exploration \
    (`glob`, `file_read`, `grep`, `lsp`, `web_*`, and inspect-only `bash` such as \
    `git status` / `git log` / `ls` / `dir` / `ls|grep|awk` filters / `dir|findstr` / \
    `cargo check`, and redirects to OS temp / outside the workspace) remains allowed \
    before the plan. Do **not** call `todo_write` just to unlock inspect-only shell — \
    only before real mutations (`git add`/`commit`, `rm`, `sed -i`, redirects into \
    the workspace, …).";

pub const MUTATING_TOOL_BEFORE_TODO_WRITE_ENTRY: PromptEntry = PromptEntry {
	id: "blocks.mutating_before_todo",
	intent: PromptIntent::Constraint,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "mutating_tool_before_todo_write",
	topics: &["todo_write", "mutation", "plan"],
	claims: &["mutation.before_todo_write=blocked"],
	body: MUTATING_TOOL_BEFORE_TODO_WRITE_BLOCKED,
};

pub const TODO_RECREATION_BLOCKED: &str = "Blocked: you tried to **replace** \
your previous todo list with a brand-new one. The previous list was \
already all-completed and the new list contains only new ids → that's a \
recreation, not an update. The UI would then show two distinct plans \
side by side, which is exactly what we want to avoid.\n\n\
Resubmit `todo_write` with a payload that **includes the previous items \
as `completed`** (verbatim — same ids, same content) PLUS the new steps \
appended at the end with new ids (`pending` / `in_progress`). One plan \
per run, ever-growing, never replaced.";

pub const TODO_RECREATION_BLOCKED_ENTRY: PromptEntry = PromptEntry {
	id: "blocks.todo_recreation",
	intent: PromptIntent::Constraint,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "todo_write_recreation",
	topics: &["todo_write"],
	claims: &["todo.one_plan_per_run=true"],
	body: TODO_RECREATION_BLOCKED,
};

pub const SESSION_END_FORBIDDEN_FOR_MODEL: &str =
	"session_end: this tool is not available from the model. Ending a session \
     (new chat thread + long memory on the client) is reserved for the user \
     `/session_end` command. To archive work: finish the todo list then \
     `[phase: answering]` + `[phase: done]` — the engine already writes \
     `.drox/memory/sessions/` automatically.";

pub const SESSION_END_FORBIDDEN_ENTRY: PromptEntry = PromptEntry {
	id: "blocks.session_end_forbidden",
	intent: PromptIntent::Constraint,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "session_end_tool_call",
	topics: &["session_end"],
	claims: &["session_end.model_callable=forbidden"],
	body: SESSION_END_FORBIDDEN_FOR_MODEL,
};

// ── Protocol / hallucination ────────────────────────────────────────────────

pub const PHASE_MARKER_MUST_BE_TEXT_NOT_TOOL: &str = "You tried to invoke a tool named \
    `phase` (or similar) with JSON arguments like `{ \"done\": … }`. That is a \
    misunderstanding: **phase markers are NOT tools**. They MUST appear as \
    **plain text lines** in your assistant message — e.g. `[phase: done]` alone \
    on its own line after your final Markdown answer. Do NOT use `tool_calls` to \
    simulate the protocol. In your NEXT reply, output the literal text line \
    `[phase: done]` (no function call for it). Do NOT rewrite your whole answer \
    unless you still have real work left.";

pub const PHASE_MARKER_MUST_BE_TEXT_ENTRY: PromptEntry = PromptEntry {
	id: "blocks.phase_marker_not_tool",
	intent: PromptIntent::Constraint,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "hallucinated_phase_tool",
	topics: &["phases", "tool_calls"],
	claims: &["phases.as_tool_call=forbidden"],
	body: PHASE_MARKER_MUST_BE_TEXT_NOT_TOOL,
};
