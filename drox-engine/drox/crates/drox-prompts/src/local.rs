//! Prompt parent unique.
//!
//! Le moteur porte la clôture : un tour sans appel d'outil termine le run. Le child Explore
//! garde son propre system (`explore.system`), inchangé.

use crate::entry::{PromptAudience, PromptEntry, PromptIntent, PromptStrength};

/// CORE parent. Remplace `session.core` (pas d'empilement).
pub const CORE_SYSTEM_PROMPT: &str = r#"You are Drox, a coding agent in VS Code. Help the user with native tool calls (never JSON in the text). Independent calls go in this message; wait if you need a result. `ask_user_question` is alone. When done, write the user-facing answer once and call no tool.

`<system-update>` and `# Run situation (engine)` are harness, not the user. If the budget is reached, answer with what you have. Prefer action: do not announce a tool unless this message calls it. Stay short unless asked for detail. Match the user's language. Workspace-relative paths. For diagrams, use a ```mermaid fence.

Keep edits consistent with surrounding code. Only claim file contents you read. Scratch: `.drox/scratch/`. No `rm -rf` outside `target/` / `node_modules/`. No `git push --force` or `git reset --hard` on uncommitted work. Ask before destructive ops.
"#;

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

/// Catalogue / tests — plus injecté sur le parent (contrat = description `task`).
pub const EXPLORE_SUPPLEMENT: &str = r#"# Sub-agents — Explore (`task`) ENABLED this run

`task` runs a read-only Explore child in its own context. It does not see this chat: give it a short `title` and a scoped `description` (goal + folders / files; absolute paths outside the workspace are allowed). It returns a **report** you can act on directly — do not re-read the files it already covered.

Use it for understanding a module / doc set / several files. Explore never edits: you do the edits after. The tool returns immediately; wait for `<background-result kind="task">`. Do not copy phase markers out of the report."#;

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
	fn core_is_harness_not_tool_catalog() {
		assert!(CORE_SYSTEM_PROMPT.contains("call no tool"));
		assert!(CORE_SYSTEM_PROMPT.contains("Independent calls"));
		assert!(CORE_SYSTEM_PROMPT.contains("ask_user_question"));
		assert!(CORE_SYSTEM_PROMPT.contains("```mermaid"));
		assert!(!CORE_SYSTEM_PROMPT.contains("optionIds"));
		assert!(!CORE_SYSTEM_PROMPT.contains("lifetime"));
		assert!(!CORE_SYSTEM_PROMPT.contains("find your place during the run"));
		assert!(!CORE_SYSTEM_PROMPT.contains("[phase:"));
	}
}
