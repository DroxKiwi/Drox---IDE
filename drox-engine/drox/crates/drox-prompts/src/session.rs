//! Suppléments session (flags run / mode).

use crate::entry::{PromptAudience, PromptEntry, PromptIntent, PromptStrength};

/// Hors-WS lecture — rappel produit quand le toggle read est ON.
///
/// Inventaire RO (`file_read` / `glob` / `grep`) accepte **toujours** les chemins
/// absolus hors racine (parité P1). Ce supplement encourage à s’en servir et à
/// les mettre dans les briefs Explore.
pub const ALLOW_OUTSIDE_WORKSPACE_READ_SUPPLEMENT: &str = r#"# Outside-workspace **read** (preference, not a permission)

The user prefers absolute paths when leaving the project root. This is a usage preference. `file_read`, `glob`, and `grep` may use absolute paths outside the workspace whether or not this preference is set. Prefer those tools over bash `Get-Content` / `cat` / `type` / `dir` for external docs.

Explore (`task`) children stay **read-only** and use the same inventory rules. Put external paths in the Explore `description` — the child does not see this chat.

**Writes** outside the workspace stay gated by the separate **outside-workspace write** toggle."#;

pub const ALLOW_OUTSIDE_WORKSPACE_READ_ENTRY: PromptEntry = PromptEntry {
	id: "session.outside_ws.read",
	intent: PromptIntent::Capability,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "outside_ws_read_toggle",
	topics: &["outside_ws", "file_read", "explore", "grep", "glob"],
	claims: &[
		"outside_ws.file_read=always",
		"outside_ws.grep_glob=always",
		"explore.outside_ws_inventory=ro_always",
	],
	body: ALLOW_OUTSIDE_WORKSPACE_READ_SUPPLEMENT,
};

/// Hors-WS écriture : mutations / shell hors racine (parent only).
pub const ALLOW_OUTSIDE_WORKSPACE_WRITE_SUPPLEMENT: &str = r#"# Outside-workspace **write** (session toggle)

The user enabled **outside-workspace write** for this discussion.

**Unlocked** (absolute paths outside the project root):
- Mutations: `file_edit`, `file_write`, `copy_path`, `delete_path`
- Shell: `bash` leaving the workspace

Prefer absolute paths when leaving the workspace. Still refuse destructive system paths; ask via `ask_user_question` before risky deletes.

Explore children do **not** mutate — writes stay on the parent."#;

pub const ALLOW_OUTSIDE_WORKSPACE_WRITE_ENTRY: PromptEntry = PromptEntry {
	id: "session.outside_ws.write",
	intent: PromptIntent::Capability,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "outside_ws_write_toggle",
	topics: &["outside_ws", "mutate", "bash"],
	claims: &[
		"outside_ws.mutate=write_toggle",
		"outside_ws.bash=write_toggle",
	],
	body: ALLOW_OUTSIDE_WORKSPACE_WRITE_SUPPLEMENT,
};

/// Legacy combined body (tests / docs) — préférer read + write séparés.
pub const ALLOW_OUTSIDE_WORKSPACE_SUPPLEMENT: &str = ALLOW_OUTSIDE_WORKSPACE_READ_SUPPLEMENT;

pub const NATIVE_THINKING_ENTRY: PromptEntry = PromptEntry {
	id: "session.native_thinking",
	intent: PromptIntent::Constraint,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "native_thinking",
	topics: &["thinking", "phases"],
	claims: &[
		"native_thinking.duplicate_in_content=forbidden",
		"answering.mid_run_status=prefer",
		"style.action_over_narration=prefer",
		"thinking.concise=prefer",
	],
	body: NATIVE_THINKING_CLOUD_FULL_SUPPLEMENT,
};

/// Supplément parent quand Explore est actif. Même texte que le chemin injecté.
pub const SUBAGENTS_EXPLORE_SUPPLEMENT: &str = crate::local::EXPLORE_SUPPLEMENT;

pub const SUBAGENTS_EXPLORE_ENTRY: PromptEntry = PromptEntry {
	id: "session.subagents.explore",
	intent: PromptIntent::Procedure,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "explore_enabled",
	topics: &["explore", "outside_ws"],
	claims: &[
		"explore.file_read_absolute=same_as_parent",
		"explore.return_kinds=typed_prefer",
		"explore.index=session_scoped",
	],
	body: SUBAGENTS_EXPLORE_SUPPLEMENT,
};

/// Thinking natif du parent `cloud-full`. Même canal que le local, sans « un seul appel ».
pub const NATIVE_THINKING_CLOUD_FULL_SUPPLEMENT: &str = "";

pub const NATIVE_THINKING_CLOUD_FULL_ENTRY: PromptEntry = PromptEntry {
	id: "session.native_thinking.cloud_full",
	intent: PromptIntent::Constraint,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::Parent,
	when: "native_thinking",
	topics: &["thinking", "closure"],
	claims: &["native_thinking.duplicate_in_content=forbidden"],
	body: NATIVE_THINKING_CLOUD_FULL_SUPPLEMENT,
};
