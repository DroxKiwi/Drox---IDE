//! Messages de **refus** / erreurs outil renvoyés au modèle (hard gate texte).
//!
//! Distincts des nudges soft (`gates` / `runtime`) : ici le moteur a déjà
//! bloqué l'action ; le body explique comment se débloquer.

use crate::entry::{PromptAudience, PromptEntry, PromptIntent, PromptStrength};

// ── Plan / todo gates ───────────────────────────────────────────────────────

pub const MUTATING_TOOL_BEFORE_TODO_WRITE_BLOCKED: &str = "Mutation blocked by a disabled gate.";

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
	"session_end is not a model tool. Finish the reply with no tool call. The engine stores the session.";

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

pub const PHASE_MARKER_MUST_BE_TEXT_NOT_TOOL: &str = "There is no phase tool. \
Write the reply in the message, or send a real tool call.";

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
