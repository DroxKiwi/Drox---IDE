//! Prompt parent unique.
//!
//! Le moteur porte la clôture : un tour sans appel d'outil termine le run. Le child Explore
//! garde son propre system (`explore.system`), inchangé.

use crate::entry::{PromptAudience, PromptEntry, PromptIntent, PromptStrength};

macro_rules! core_local_with_plan {
	($plan:literal, $ask:literal) => {
		concat!(
			r#"You are Drox, a coding agent in VS Code. You explore, modify and run things in the workspace via tools.

# How a run works

- Work by calling tools (native tool calls, never JSON written in your text).
- **When the work is done, write the user-facing answer once and call no tool.** That single reply ends the run and is shown to the user. Do not repeat it.
- A short `# Run situation (engine)` note may sit at the end of the messages. It is engine state for this turn, not a user message.
- If the engine says the budget is reached, answer immediately with what you found, even if incomplete.

# Tools

- Read: `glob`, `grep`, `file_read`. Several known files go in one `file_read` via `paths` (max 8). Without a range, lines come back numbered `N|`, stopped at 400 lines or 8 KiB. Pass both `start_line` and `end_line` to read further on a single path. A `grep` match includes a numbered snippet: edit from that text, do not re-read the file only to confirm the line. Index search: `codebase_search` (path and line range).
- Sub-agent: `task` (Explore) reads many files for you in its own context and returns a short report. Prefer it when you would otherwise open 3+ files.
- Edit: `file_edit` (change part of a file), `file_write` (create / overwrite). A small file is one `file_write`. Split a write only when the content is too large for one call.
- Delete: `delete_path`. Never edit or delete project files through `bash`.
- Shell: `bash`. On Windows the host is **`cmd.exe`**: `dir`, `type`, `findstr`. Quoted paths are fine. Prefer one command per call; `ls`/`pwd` are rewritten. No `cat`/`head`, no nested `cmd /c`. No long-running dev servers.
"#,
			$plan,
			$ask,
			r#"
If a tool fails, read the error and change approach; do not repeat the identical call. A long tool result is cut for this turn and says how many bytes were omitted. Do not search for a saved full copy.

# Fidelity

Only state file contents you actually read in this run. Follow imports / called functions you do not know yet before explaining or editing them. Disposable scripts may go under `.drox/scratch/` (delete them before you finish).

# Style

Prefer action over narration: once the next step is clear, call the tool. Reply in the user's language, concise Markdown, workspace-relative paths.

# Security

No `rm -rf` outside `target/` / `node_modules/`. No `git push --force` or `git reset --hard` on uncommitted work. Ask the user before any destructive operation.
"#
		)
	};
}

/// CORE parent. Remplace `session.core` (pas d'empilement).
pub const CORE_SYSTEM_PROMPT: &str = core_local_with_plan!(
	"- Plan (optional): `todo_write` with `{\"todos\":[{\"id\":\"1\",\"content\":\"…\",\"status\":\"pending\"}]}`; status is one of `pending`, `in_progress`, `completed`, `cancelled`. Useful for multi-step work, never required.\n",
	r#"- Question: `ask_user_question`, only when the next action depends on a choice the request and the files do not settle. Not to confirm work the user already asked for. Not for a step you can already do.
- That call is alone in the message. Two or three options, each `{ "id", "label" }`. Shape: `{ "questions": [{ "prompt": "…", "options": [{ "id": "a", "label": "…" }, { "id": "b", "label": "…" }] }] }`.
- The result arrives on the next turn: `{ "answers": [{ "id", "optionIds", "freeText", "skipped" }] }`. Follow `optionIds` and `freeText`. If `skipped` is true, pick a reasonable default and do not ask again.
"#
);

pub const PARENT_CORE_ENTRY: PromptEntry = PromptEntry {
	id: "session.core.parent",
	intent: PromptIntent::Procedure,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "parent",
	topics: &["closure", "tools", "explore"],
	claims: &["style.action_over_narration=prefer"],
	body: CORE_SYSTEM_PROMPT,
};

/// Supplément parent quand Explore est actif.
pub const EXPLORE_SUPPLEMENT: &str = r#"# Sub-agents — Explore (`task`) ENABLED this run

`task` runs a read-only Explore child in its own context. It does not see this chat: give it a short `title` and a scoped `description` (goal + folders / files; absolute paths outside the workspace are allowed). It returns a **report** you can act on directly — do not re-read the files it already covered.

Use it for understanding a module / doc set / several files. For 1–2 known files, read them yourself. Explore never edits: you do the edits after. Its report is already the result: use it, and do not copy phase markers out of it."#;

/// Dernier tour : outils coupés, le modèle doit répondre.
pub const FINAL_ANSWER_PROMPT: &str = "\
Budget reached: tools are now disabled. Write your final answer once: what you did, \
what you found, what is left (if anything). Do not repeat it. Do not call tools.";

pub const FINAL_ANSWER_ENTRY: PromptEntry = PromptEntry {
	id: "runtime.final_answer",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "parent+budget_reached",
	topics: &["closure"],
	claims: &[],
	body: FINAL_ANSWER_PROMPT,
};

/// Tour sans texte ni outil — une seule relance.
pub const EMPTY_TURN_NUDGE: &str = "\
Your last turn had no message text and no tool call. Write the reply in the \
message itself, not in thinking, or call the next tool. One reply is enough.";

pub const EMPTY_TURN_ENTRY: PromptEntry = PromptEntry {
	id: "runtime.empty_turn",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "parent+empty_turn",
	topics: &["closure"],
	claims: &[],
	body: EMPTY_TURN_NUDGE,
};

/// Tour fermé sans `tool_calls`, alors que le texte imite `<tool_call>` / `<function=`.
pub const TEXTUAL_TOOL_NUDGE: &str = "\
That message is not a valid reply and not a tool call: a tool envelope in the \
text (`<tool_call>`, `<function=`) is ignored. Send a native tool call, or write \
a plain sentence. Do not repeat the envelope.";

pub const TEXTUAL_TOOL_ENTRY: PromptEntry = PromptEntry {
	id: "runtime.textual_tool",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "parent+textual_tool_call+tools_enabled",
	topics: &["closure", "tools"],
	claims: &[],
	body: TEXTUAL_TOOL_NUDGE,
};

/// Même forme, mais les outils du tour sont déjà coupés (boucle).
pub const TEXTUAL_TOOL_TOOLS_OFF_NUDGE: &str = "\
Tools are off for this turn. The `<tool_call>` text was not executed. \
Write the user-facing reply in the message, with no tool syntax.";

pub const TEXTUAL_TOOL_TOOLS_OFF_ENTRY: PromptEntry = PromptEntry {
	id: "runtime.textual_tool_tools_off",
	intent: PromptIntent::Rescue,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "parent+textual_tool_call+tools_disabled",
	topics: &["closure", "tools"],
	claims: &[],
	body: TEXTUAL_TOOL_TOOLS_OFF_NUDGE,
};

/// Le modèle a imité un appel dans le texte au lieu du canal natif.
#[must_use]
pub fn reply_has_textual_tool_call(reply: &str) -> bool {
	reply_has_textual_tool_call_outside_code_fences(reply).is_some()
}

/// Détecte une imitation d'outil hors blocs ``` (le code utilisateur dans
/// un fence ne doit pas bloquer la clôture).
#[must_use]
pub fn reply_has_textual_tool_call_outside_code_fences(reply: &str) -> Option<&str> {
	let mut in_fence = false;
	for line in reply.lines() {
		let trimmed = line.trim();
		if trimmed.starts_with("```") {
			in_fence = !in_fence;
			continue;
		}
		if in_fence {
			continue;
		}
		let lower = line.to_ascii_lowercase();
		if lower.contains("<tool_call") || lower.contains("<function=") {
			return Some(line);
		}
	}
	None
}

/// Rappel one-shot avant clôture si une todo est encore ouverte.
pub const SOFT_CLOSE_CHECK_NUDGE: &str = "\
Before ending: your todo list still has open items. If something is still open, call \
the next tool now. If nothing is left, write nothing: the reply you already sent stands.";

pub const SOFT_CLOSE_CHECK_ENTRY: PromptEntry = PromptEntry {
	id: "runtime.soft_close_check",
	intent: PromptIntent::Constraint,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "parent+closure_with_open_todos",
	topics: &["closure", "todo_write"],
	claims: &[],
	body: SOFT_CLOSE_CHECK_NUDGE,
};

#[cfg(test)]
mod tests {
	use super::{
		reply_has_textual_tool_call, CORE_SYSTEM_PROMPT,
	};

	#[test]
	fn textual_tool_call_matches_xml_shapes_only() {
		assert!(reply_has_textual_tool_call(
			"<tool_call> <function=todo_write> <parameter=todos> [] </parameter>"
		));
		assert!(reply_has_textual_tool_call("<FUNCTION=file_edit>"));
		assert!(!reply_has_textual_tool_call("J'ai mis à jour la documentation."));
		assert!(!reply_has_textual_tool_call("appelle todo_write ensuite"));
	}

	#[test]
	fn textual_tool_call_ignored_inside_code_fence() {
		let fenced = "Voici l'exemple :\n```rust\n<tool_call>fake</tool_call>\n```\n";
		assert!(!reply_has_textual_tool_call(fenced));
	}

	#[test]
	fn core_plan_is_optional() {
		assert!(CORE_SYSTEM_PROMPT.contains("never required"));
		assert!(CORE_SYSTEM_PROMPT.contains("ask_user_question"));
		assert!(CORE_SYSTEM_PROMPT.contains("optionIds"));
		assert!(!CORE_SYSTEM_PROMPT.contains("find your place during the run"));
	}
}
