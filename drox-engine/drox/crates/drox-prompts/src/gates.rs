//! Nudges de gates boucle (done / testing / intent-write / loops / todos).
//!
//! Soft côté tools : le moteur refuse certaines clôtures, mais les outils
//! restent appelables. Les builders dynamiques ont une fiche catalogue avec
//! body template (claims + intent) ; le texte runtime est produit par `fn`.

use crate::entry::{PromptAudience, PromptEntry, PromptIntent, PromptStrength};

// ── Repeated file_read ──────────────────────────────────────────────────────

pub const REPEATED_FILE_READ_NUDGE_THRESHOLD: u32 = 3;

pub const REPEATED_FILE_READ_NUDGE: &str = "";

pub const REPEATED_FILE_READ_ENTRY: PromptEntry = PromptEntry {
	id: "gates.repeated_file_read",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "same_file_read_n_times",
	topics: &["file_read", "explore", "plan_assign_merge"],
	claims: &[
		"file_read.same_path_spam=forbidden_prefer",
		"plan_assign_merge=soft_prefer",
	],
	body: REPEATED_FILE_READ_NUDGE,
};

// ── Done-driven completion ──────────────────────────────────────────────────

pub const NUDGE_PROMPT: &str = "";

pub const NUDGE_PROMPT_ENTRY: PromptEntry = PromptEntry {
	id: "gates.continue_without_done",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "no_phase_done",
	topics: &["done", "phases", "todo_write"],
	claims: &[
		"done.requires_answering=true",
		"done.requires_closed_todos=true",
	],
	body: NUDGE_PROMPT,
};

pub const DONE_ONLY_NUDGE_PROMPT: &str = "Your previous reply ended inside \
    `[phase: answering]` but did NOT include the final `[phase: done]` marker. \
    The engine only closes the turn on `[phase: done]`.\n\
    \n\
    Your todo list is closed. Do NOT rewrite your \
    answer. Do NOT start new tools. Do NOT emit `[phase: answering]` again. \
    In your next reply emit ONLY:\n\
    \n\
    [phase: done]";

pub const DONE_ONLY_ENTRY: PromptEntry = PromptEntry {
	id: "gates.done_only",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "answering_without_done+gates_clear",
	topics: &["done", "phases"],
	claims: &["done.marker_required=true"],
	body: DONE_ONLY_NUDGE_PROMPT,
};

pub const MISSING_ANSWERING_PROMPT: &str = "You emitted `[phase: done]` without \
    ever using `[phase: answering]` in this run. The engine cannot close yet: \
    your final user-facing reply MUST live inside `[phase: answering]`. Any \
    text written in `reading`, `verifying`, or other reflection phases is \
    hidden in the collapsible trace and the user will not see it.\n\
    \n\
    Re-send your final response NOW in this exact shape, even if it repeats \
    what you already wrote:\n\
    \n\
    [phase: answering]\n\
    <your full user-facing answer in Markdown>\n\
    [phase: done]";

pub const MISSING_ANSWERING_ENTRY: PromptEntry = PromptEntry {
	id: "gates.missing_answering",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "done_without_answering",
	topics: &["done", "answering", "phases"],
	claims: &["done.requires_answering=true"],
	body: MISSING_ANSWERING_PROMPT,
};

// ── Intent-only write (FX-B) — mécanique : `[phase: acting]` sans tool_calls ─

pub const INTENT_ONLY_WRITE_NUDGE_PROMPT: &str = "STOP. You emitted `[phase: acting]` \
    but no native `tool_calls` in this turn.\n\
    \n\
    Acting without tools does nothing. In your NEXT reply you MUST either:\n\
    1. Emit a real `file_write` or `file_edit` tool call (preferred — same \
       reply as `[phase: acting]`). Prefer a **small** first write: skeleton + \
       1–2 sections, then `file_edit` for the rest — do NOT attempt a \
       multi-section / \"complete page\" rewrite in one call, OR\n\
    2. If you cannot mutate, leave `acting` — explain briefly in \
       `[phase: answering]` then emit `[phase: done]`.\n\
    \n\
    Call the tool NOW.";

pub const INTENT_ONLY_WRITE_ENTRY: PromptEntry = PromptEntry {
	id: "gates.intent_only_write",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "phase_acting_without_tool_calls",
	topics: &["mutation", "tool_calls", "phases"],
	claims: &[
		"mutation.acting_without_tools=forbidden",
		"mutation.prefer_chunked_writes=true",
	],
	body: INTENT_ONLY_WRITE_NUDGE_PROMPT,
};

pub const INTENT_ONLY_WRITE_EXAMPLE_NUDGE_PROMPT: &str = "You still have `[phase: acting]` \
    without a mutating tool_call. This is your last chance before the engine \
    aborts the run.\n\
    \n\
    Emit a native `file_write` (or `file_edit`) tool call NOW with a **small** \
    payload — skeleton or first section only. Example shape:\n\
    `{ \"path\": \"relative/or/absolute/path.ext\", \"content\": \"/* skeleton */\\n...\" }`\n\
    \n\
    Or `file_edit` with `{ \"path\", \"old_string\", \"new_string\" }` to append \
    the next section. No more acting-only turns.";

pub const INTENT_ONLY_WRITE_EXAMPLE_ENTRY: PromptEntry = PromptEntry {
	id: "gates.intent_only_write_example",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "phase_acting_without_tool_calls+strike2",
	topics: &["mutation", "tool_calls", "phases"],
	claims: &[
		"mutation.acting_without_tools=forbidden",
		"mutation.prefer_chunked_writes=true",
	],
	body: INTENT_ONLY_WRITE_EXAMPLE_NUDGE_PROMPT,
};

pub const INTENT_ONLY_WRITE_MAX_NUDGES: u32 = 2;

// ── Loop detection ──────────────────────────────────────────────────────────

pub const LOOP_DETECTED_NUDGE_PROMPT: &str = "You just repeated the exact same \
output as your previous turn. Change tool or arguments, or write the final answer \
with no tool call. Repeating again turns tools off, then closes the run.";

pub const LOOP_DETECTED_ENTRY: PromptEntry = PromptEntry {
	id: "gates.loop_detected",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "strict_turn_repeat",
	topics: &["loop", "phases"],
	claims: &["loop.strict_repeat=change_or_conclude"],
	body: LOOP_DETECTED_NUDGE_PROMPT,
};

pub const LOOP_TOOL_FAMILY_NUDGE_PROMPT: &str = "You are repeating the same shell or search \
with only cosmetic changes. Empty output is a result. Read or edit the file, or write \
the final answer with no tool call. Repeating again turns tools off, then closes the run.";

pub const LOOP_TOOL_FAMILY_ENTRY: PromptEntry = PromptEntry {
	id: "gates.loop_tool_family",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "tool_family_repeat",
	topics: &["loop", "bash", "grep"],
	claims: &["loop.tool_family_repeat=change_or_conclude"],
	body: LOOP_TOOL_FAMILY_NUDGE_PROMPT,
};

pub const LOOP_FORCE_CONCLUDE_PROMPT: &str = "CRITICAL - TOOLS ARE OFF FOR THIS TURN\n\
Write a text-only summary of work so far. Do not call tools. Include what was done, what remains, and what to do next.";

pub const LOOP_FORCE_CONCLUDE_ENTRY: PromptEntry = PromptEntry {
	id: "gates.loop_force_conclude",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "loop_force_conclude",
	topics: &["loop", "phases", "done"],
	claims: &["loop.force_conclude=answering_done_no_tools"],
	body: LOOP_FORCE_CONCLUDE_PROMPT,
};

// ── Dynamic builders (catalogue = template + claims) ────────────────────────

pub const STEP_BY_STEP_TODO_ENTRY: PromptEntry = PromptEntry {
	id: "gates.step_by_step_todo",
	intent: PromptIntent::Procedure,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "mutating_tools_without_todo_update",
	topics: &["todo_write", "plan_assign_merge"],
	claims: &["todo.progress_realtime=prefer"],
	body: "STEP-BY-STEP TODO — dynamic body (unupdated_tools / pending / in_progress)",
};

/// Préfixe stable du rappel step-by-step (todo et plan de cours).
/// Le moteur s'en sert pour remplacer l'ancien rappel au lieu de l'empiler.
pub const STEP_BY_STEP_HEADS_UP_PREFIX: &str = "Heads-up: you've called ";

pub fn step_by_step_todo_nudge(unupdated_tools: u32, pending: u64, in_progress: u64) -> String {
	format!(
		"{STEP_BY_STEP_HEADS_UP_PREFIX}{unupdated_tools} mutating tools \
         (file_edit / file_write / notebook_edit / delete_path / copy_path / mutating bash) \
         since your last `todo_write`, and your \
         plan still has {pending} pending + {in_progress} in_progress item(s).\n\
         \n\
         The user follows your progress in real time on the todo widget. Don't \
         wait until the end of the run to flip everything to `completed` in one \
         batch — that defeats the whole point of the plan.\n\
         \n\
         Before your next action: emit `todo_write` with the SAME list, but \
         move the finished step(s) to `completed` and the next active step to \
         `in_progress`. Then continue with `[phase: reading]` / `[phase: acting]` + your next \
         tool. One `todo_write` per real step transition is enough — you don't \
         need one between every tool call inside the same step. \
         Inspect-only bash (ls/dir/git status/…) does not count toward this reminder."
	)
}

pub const UNFINISHED_TODOS_ENTRY: PromptEntry = PromptEntry {
	id: "gates.unfinished_todos",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "done_with_open_todos",
	topics: &["done", "todo_write"],
	claims: &["done.requires_closed_todos=true"],
	body: "UNFINISHED TODOS — dynamic body (pending / in_progress)",
};

pub fn unfinished_todos_prompt(pending: u64, in_progress: u64) -> String {
	format!(
		"You emitted `[phase: done]` but your most recent `todo_write` still has \
         {pending} item(s) in `pending` and {in_progress} item(s) in `in_progress`. \
         The engine cannot close yet — the todo list must mirror reality before you \
         end the turn.\n\
         \n\
         Decide which case you're in, then act:\n\
         \n\
         - If the remaining items are ACTUALLY done (you just forgot to update them): \
         call `todo_write` again with the SAME items, but flip their `status` to \
         `completed` (or `cancelled` if no longer relevant). Then emit \
         `[phase: answering]` + your final reply + `[phase: done]`.\n\
         - If something is still left to do: do NOT close. Emit `[phase: reading]` or \
         `[phase: acting]` on its own line, then call the appropriate tool in the SAME reply.\n\
         \n\
         An open todo means the work is not finished."
	)
}

pub const RUN_OBJECTIVE_ENTRY: PromptEntry = PromptEntry {
	id: "gates.run_objective",
	intent: PromptIntent::Constraint,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "locked_objective",
	topics: &["objective", "scope"],
	claims: &["objective.locked=prefer_fidelity"],
	body: "LOCKED OBJECTIVE — dynamic body (objective text)",
};

pub fn run_objective_system_block(objective: &str) -> String {
	format!("## Locked objective (user request)\n{}\n", objective.trim())
}

pub const RUN_OBJECTIVE_DONE_ENTRY: PromptEntry = PromptEntry {
	id: "gates.run_objective_done",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "done_with_locked_objective",
	topics: &["objective", "done"],
	claims: &["objective.locked=prefer_fidelity"],
	body: "OBJECTIVE DONE CHECK — dynamic body (objective text)",
};

pub fn run_objective_done_nudge(objective: &str) -> String {
	format!(
		"You emitted `[phase: done]`. Before closing: in `[phase: answering]`, briefly \
         recall in **one short sentence** how the locked objective is satisfied, then \
         `[phase: done]` again.\n\nObjective: {}",
		objective.trim()
	)
}

pub const MAX_CONSECUTIVE_ASK_USER_QUESTION_FAILURES: u32 = 3;

pub const ASK_USER_QUESTION_LOOP_ENTRY: PromptEntry = PromptEntry {
	id: "gates.ask_user_question_loop",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "ask_user_question_failures",
	topics: &["ask_user_question", "clarifying"],
	claims: &["ask_user_question.loop=clarify_or_canonical_json"],
	body: "ASK_USER_QUESTION LOOP — dynamic body (needs canonical JSON example from tools)",
};

/// `canonical_ask_json_example` = [`drox_tools::CANONICAL_ASK_JSON_EXAMPLE`] (évite
/// une dépendance circulaire `drox-prompts` → `drox-tools`).
pub fn ask_user_question_loop_nudge(canonical_ask_json_example: &str) -> String {
	format!(
		"You called `ask_user_question` {MAX} times in a row without success. \
         Either ask the user in plain Markdown under `[phase: clarifying]` (no tool), \
         OR call `ask_user_question` again via native tool_calls with EXACTLY this JSON \
         (do NOT paste JSON in assistant text): {canonical_ask_json_example}",
		MAX = MAX_CONSECUTIVE_ASK_USER_QUESTION_FAILURES,
	)
}
