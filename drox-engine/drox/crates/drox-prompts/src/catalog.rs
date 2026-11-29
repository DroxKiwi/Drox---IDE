//! Registre de toutes les entrées migrées.

use std::sync::OnceLock;

use crate::blocks::{
	MUTATING_TOOL_BEFORE_TODO_WRITE_ENTRY,
	PHASE_MARKER_MUST_BE_TEXT_ENTRY, SESSION_END_FORBIDDEN_ENTRY,
	TODO_RECREATION_BLOCKED_ENTRY,
};
use crate::compaction::COMPACTION_ENTRY;
use crate::core::CORE_SYSTEM_ENTRY;
use crate::entry::PromptEntry;
use crate::local::{
	PARENT_CORE_ENTRY, EMPTY_TURN_ENTRY,
	FINAL_ANSWER_ENTRY, SOFT_CLOSE_CHECK_ENTRY,
	TEXTUAL_TOOL_ENTRY, TEXTUAL_TOOL_TOOLS_OFF_ENTRY,
};
use crate::explore::{
	COMMIT_STAGE_ENTRY, EXPLORE_REPORT_SYSTEM_ENTRY, EXPLORE_SYSTEM_ENTRY, FILL_KIND_SYSTEM_ENTRY,
};
use crate::gates::{
	ASK_USER_QUESTION_LOOP_ENTRY,
	LOOP_DETECTED_ENTRY, LOOP_FORCE_CONCLUDE_ENTRY, LOOP_TOOL_FAMILY_ENTRY,
};
use crate::runtime::{
	POST_ASK_ACTING_ENTRY,
};
use crate::session::{
	ALLOW_OUTSIDE_WORKSPACE_READ_ENTRY, ALLOW_OUTSIDE_WORKSPACE_WRITE_ENTRY,
	SUBAGENTS_EXPLORE_ENTRY,
};
use crate::model_questions::SESSION_USER_INTENT_ENTRY;
use crate::tools::all_tool_entries;

/// Toutes les fiches actuellement dans le catalogue.
#[must_use]
pub fn all_entries() -> &'static [PromptEntry] {
	static ALL: OnceLock<Vec<PromptEntry>> = OnceLock::new();
	ALL.get_or_init(|| {
		let mut out = Vec::with_capacity(NON_TOOL_ENTRIES.len() + all_tool_entries().len());
		out.extend_from_slice(&NON_TOOL_ENTRIES);
		out.extend_from_slice(all_tool_entries());
		out
	})
	.as_slice()
}

/// Lookup par `id`.
#[must_use]
pub fn entry_by_id(id: &str) -> Option<&'static PromptEntry> {
	all_entries().iter().find(|e| e.id == id)
}

/// Session / runtime / gates / blocks / explore / model questions — hors tools.
static NON_TOOL_ENTRIES: [PromptEntry; 25] = [
	CORE_SYSTEM_ENTRY,
	PARENT_CORE_ENTRY,
	FINAL_ANSWER_ENTRY,
	EMPTY_TURN_ENTRY,
	SOFT_CLOSE_CHECK_ENTRY,
	TEXTUAL_TOOL_ENTRY,
	TEXTUAL_TOOL_TOOLS_OFF_ENTRY,
	COMPACTION_ENTRY,
	SESSION_USER_INTENT_ENTRY,
	ALLOW_OUTSIDE_WORKSPACE_READ_ENTRY,
	ALLOW_OUTSIDE_WORKSPACE_WRITE_ENTRY,
	SUBAGENTS_EXPLORE_ENTRY,
	POST_ASK_ACTING_ENTRY,
	EXPLORE_SYSTEM_ENTRY,
	COMMIT_STAGE_ENTRY,
	EXPLORE_REPORT_SYSTEM_ENTRY,
	FILL_KIND_SYSTEM_ENTRY,
	LOOP_DETECTED_ENTRY,
	LOOP_TOOL_FAMILY_ENTRY,
	LOOP_FORCE_CONCLUDE_ENTRY,
	ASK_USER_QUESTION_LOOP_ENTRY,
	MUTATING_TOOL_BEFORE_TODO_WRITE_ENTRY,
	TODO_RECREATION_BLOCKED_ENTRY,
	SESSION_END_FORBIDDEN_ENTRY,
	PHASE_MARKER_MUST_BE_TEXT_ENTRY,
];
