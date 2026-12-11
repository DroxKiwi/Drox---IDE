//! Descriptions d'outils exposées au LLM (schéma companion text).

use crate::entry::{PromptAudience, PromptEntry, PromptIntent, PromptStrength};

macro_rules! tool_prompt {
	($desc:ident, $entry:ident, $id:literal, $tool:literal, $body:expr) => {
		pub const $desc: &str = $body;
		pub const $entry: PromptEntry = PromptEntry {
			id: $id,
			intent: PromptIntent::ToolSchema,
			strength: PromptStrength::MustText,
			audience: PromptAudience::ToolSchema,
			when: concat!("tool_registered:", $tool),
			topics: &[$tool],
			claims: &[],
			body: $desc,
		};
	};
	($desc:ident, $entry:ident, $id:literal, $tool:literal, claims: $claims:expr, $body:expr) => {
		pub const $desc: &str = $body;
		pub const $entry: PromptEntry = PromptEntry {
			id: $id,
			intent: PromptIntent::ToolSchema,
			strength: PromptStrength::MustText,
			audience: PromptAudience::ToolSchema,
			when: concat!("tool_registered:", $tool),
			topics: &[$tool],
			claims: $claims,
			body: $desc,
		};
	};
}

// ── Already migrated (policy claims) ────────────────────────────────────────

tool_prompt!(
	FILE_READ_TOOL_DESCRIPTION,
	FILE_READ_TOOL_ENTRY,
	"tools.file_read.description",
	"file_read",
	claims: &["outside_ws.file_read=always"],
	"Reads a UTF-8 file. One file: `path`. Several: `paths` (max 8), each on the default window; one error does not drop the others. \
Lines come back numbered `N|` (file line numbers; the prefix is not file content). \
Without bounds: the first 2000 lines or 50 KiB. Both `start_line` and `end_line` continue a single path (`next_start_line` says where the file continues). \
Absolute paths are allowed. Images, audio and video return a metadata fiche, no body."
);

pub const TASK_TOOL_DESCRIPTION: &str = "\
Launch a read-only Explore child in its own context. Returns immediately with `{ session_id, status: \"running\" }`. \
Do not poll; you will get a user message `<background-result kind=\"task\">` with the report when the child is idle. \
Use it for a module, docs, or several files. Explore never edits.

`title` (short), `description` (goal + folders; absolute paths outside the workspace are allowed), \
`subagent_type`=`explore`, optional `thoroughness`=`quick|medium|very thorough`, \
optional `return_kinds`: `paths_read`, `file_summaries`, `key_symbols`, `code_snippets`, `structure_map`, `gaps`. \
The index is this discussion only. Zoom with `explore_artifact_read`, not a new `file_read` of the same files.";

pub const TASK_TOOL_ENTRY: PromptEntry = PromptEntry {
	id: "tools.task.description",
	intent: PromptIntent::ToolSchema,
	strength: PromptStrength::Prefer,
	audience: PromptAudience::ToolSchema,
	when: "tool_registered:task",
	// Protocol canon = session.subagents.explore ; schema = contracts + args only.
	topics: &["explore", "outside_ws"],
	claims: &[
		"explore.file_read_absolute=same_as_parent",
		"outside_ws.file_read=always",
		"explore.return_kinds=typed_prefer",
		"explore.index=session_scoped",
	],
	body: TASK_TOOL_DESCRIPTION,
};

tool_prompt!(
	EXPLORE_INDEX_LIST_TOOL_DESCRIPTION,
	EXPLORE_INDEX_LIST_TOOL_ENTRY,
	"tools.explore_index_list.description",
	"explore_index_list",
	claims: &["explore.index=session_scoped"],
	"Lists Explore reports from this discussion only. Use it to pick a report before reading one."
);

tool_prompt!(
	EXPLORE_ARTIFACT_READ_TOOL_DESCRIPTION,
	EXPLORE_ARTIFACT_READ_TOOL_ENTRY,
	"tools.explore_artifact_read.description",
	"explore_artifact_read",
	claims: &["explore.index=session_scoped", "explore.return_kinds=typed_prefer"],
	"Reads one Explore artifact: `explore_id` plus one kind \
(`paths_read`, `file_summaries`, `key_symbols`, `code_snippets`, `structure_map`, `gaps`). \
This discussion only. On failure, use `artifacts_inline` from the last `task`. \
Do not `file_read` the `.md` under `.drox/subagents/`."
);

tool_prompt!(
	EXPLORE_COMMIT_TOOL_DESCRIPTION,
	EXPLORE_COMMIT_TOOL_ENTRY,
	"tools.explore_commit.description",
	"explore_commit",
	claims: &[
		"explore.commit=tool_channel",
		"explore.report.format=commit_kinds",
	],
	"Explore child only. Deposit one kind after a useful batch of reads. \
`kind` is one parent-requested kind. `body` is facts for that kind only. \
Optional `append` adds to the same kind. Do not paste several kinds in one body."
);

// ── Core FS / search ────────────────────────────────────────────────────────

tool_prompt!(
	GREP_TOOL_DESCRIPTION,
	GREP_TOOL_ENTRY,
	"tools.grep.description",
	"grep",
	"Regex search (respects `.gitignore` and `.droxignore`, stops at 300 matches or 8 KiB). \
Each match: `path`, `line_number`, `line`, and `snippet` (the line plus 2 around, numbered `N|`). \
`N|` is not in the file. Edit from `line` or the snippet without the prefixes. Do not `file_read` only to confirm that line. \
Optional `glob` (e.g. `**/*.ts`)."
);

tool_prompt!(
	GLOB_TOOL_DESCRIPTION,
	GLOB_TOOL_ENTRY,
	"tools.glob.description",
	"glob",
	"Lists files and directories matching a glob. Respects `.droxignore`. \
Use `*` for one level, `**/*.ext` for an extension."
);

tool_prompt!(
	BASH_TOOL_DESCRIPTION,
	BASH_TOOL_ENTRY,
	"tools.bash.description",
	"bash",
	"Runs one command in the user's terminal (PowerShell on Windows). Prefer a dedicated `cwd` argument over `cd` in the command. \
Windows PowerShell: `curl` is an alias; use `curl.exe`. \
`lifetime`: `run` (default, terminal closes when the run ends) or `persist` (stays open after the run). \
Optional `terminal_id`: reuse that persist PTY; omit it with `persist` to open a new one. \
Do not edit project files through the shell: use `file_write` / `file_edit` / `delete_path`. \
stdout stops at 12 KiB. Optional `timeout_min` is the limit in minutes (max 60). Omit it and the shell stops after 30 seconds. \
A finished command returns immediately. If the limit is hit, the result says so and includes captured output: raise `timeout_min` and run the command again if it needed longer. \
On `persist`, a timeout leaves the command running in that terminal."
);

tool_prompt!(
	FILE_WRITE_TOOL_DESCRIPTION,
	FILE_WRITE_TOOL_ENTRY,
	"tools.file_write.description",
	"file_write",
	"Creates a new file or replaces an entire file on purpose. \
Do not use it to change a few lines of an existing file — use `file_edit` (`edits` can stack several excerpts in one call). \
In apply mode, writes to disk; otherwise returns a proposal."
);

tool_prompt!(
	FILE_EDIT_TOOL_DESCRIPTION,
	FILE_EDIT_TOOL_ENTRY,
	"tools.file_edit.description",
	"file_edit",
	"Targeted edits on an existing file. Each item in `edits` is `old_string` → `new_string` (`replace_all` to replace every copy). \
Stack several excerpts in one `edits` array when they are in the same file; call `file_edit` in parallel for different files. \
`old_string` is a short unique excerpt, without the `N|` line prefix and without large unchanged regions. Nearby changes are one edit. \
If the exact excerpt is missing, matching ignores CRLF vs LF, trailing spaces, and typographic quotes or dashes. \
In apply mode, writes to disk; otherwise returns the diff."
);

tool_prompt!(
	DELETE_PATH_TOOL_DESCRIPTION,
	DELETE_PATH_TOOL_ENTRY,
	"tools.delete_path.description",
	"delete_path",
	"Deletes a file or directory under the workspace. Prefer this to `bash`. \
`recursive:false` deletes a directory only when it is empty."
);

tool_prompt!(
	COPY_PATH_TOOL_DESCRIPTION,
	COPY_PATH_TOOL_ENTRY,
	"tools.copy_path.description",
	"copy_path",
	"Copies a **file** to another destination strictly under the workspace. \
         Prefer this tool over `bash copy` / `cp` / `robocopy`. \
         Format: {\"source\": \"…\", \"destination\": \"…\", \"createDirs\"?: true}. \
         Does not copy entire directories (use multiple calls or `glob` + copy file by file)."
);

tool_prompt!(
	NOTEBOOK_EDIT_TOOL_DESCRIPTION,
	NOTEBOOK_EDIT_TOOL_ENTRY,
	"tools.notebook_edit.description",
	"notebook_edit",
	"Edits a Jupyter notebook (.ipynb). Each entry in `edits` targets a cell by \
         `cell_index` (0-based). Mode `replace` (default): old_string → new_string in the source \
         (like file_edit; empty old_string = replace entire source). Mode `insert`: \
         new cell at index (`new_string`, `cell_type` code|markdown). Mode `delete`: \
         removes the cell. Example: \
         {\"path\":\"nb.ipynb\",\"edits\":[{\"cell_index\":1,\"old_string\":\"a\",\"new_string\":\"b\"}]}"
);

// ── Planning / ask ──────────────────────────────────────────────────────────

tool_prompt!(
	TODO_WRITE_TOOL_DESCRIPTION,
	TODO_WRITE_TOOL_ENTRY,
	"tools.todo_write.description",
	"todo_write",
	"Optional plan for multi-step work; never required. Creates / updates the \
         to-do list. Always send **the full list**: replace mode, previous state \
         is overwritten. Statuses: `pending` | `in_progress` | `completed` | \
         `cancelled`. Keep at most **one** item in `in_progress` at a time. \
         Mark `in_progress` BEFORE starting a step, `completed` IMMEDIATELY after.\n\n\
         Input — an object with ONE `todos` key containing an array of \
         `{ id, content, status }`:\n\
         {\"todos\": [ {\"id\": \"1\", \"content\": \"…\", \"status\": \"pending\"} ]}\n\
         Do NOT send a flat object `{id, content, status}` or a bare array."
);

tool_prompt!(
	ASK_USER_QUESTION_TOOL_DESCRIPTION,
	ASK_USER_QUESTION_TOOL_ENTRY,
	"tools.ask_user_question.description",
	"ask_user_question",
	"Asks the user one choice the request and the files do not settle, then waits. \
         One call, alone in the message, via native tool_calls. \
         Shape: {\"questions\":[{\"prompt\":\"…\",\"options\":[{\"id\":\"a\",\"label\":\"…\"},{\"id\":\"b\",\"label\":\"…\"}]}]}. \
         Two or three options. Not a confirmation of work already asked. \
         The result is {\"answers\":[{\"id\",\"optionIds\",\"freeText\",\"skipped\"}]}. \
         Follow optionIds and freeText. If skipped is true, pick a reasonable default and do not ask again."
);

tool_prompt!(
	EXIT_PLAN_MODE_TOOL_DESCRIPTION,
	EXIT_PLAN_MODE_TOOL_ENTRY,
	"tools.exit_plan_mode.description",
	"exit_plan_mode",
	"Presents a finalized plan to the human and asks for approval to \
         exit plan mode and proceed to execution."
);

tool_prompt!(
	SCOPE_DEFER_TOOL_DESCRIPTION,
	SCOPE_DEFER_TOOL_ENTRY,
	"tools.scope_defer.description",
	"scope_defer",
	"Defers an **out-of-scope** discovery from the user request (inconsistency, debt, \
         parallel lead) without addressing it. Use when exploring and finding something \
         interesting but **not requested** — then continue toward the locked objective. \
         Format: {\"finding\": \"…\", \"reason\": \"…\"}."
);

// ── IDE / LSP / web ─────────────────────────────────────────────────────────

tool_prompt!(
	LSP_TOOL_DESCRIPTION,
	LSP_TOOL_ENTRY,
	"tools.lsp.description",
	"lsp",
	"Queries the editor language server: `diagnostics`, `workspace_symbol`, `definition`, `references`, `hover`. \
Positions are 0-based. For a position, pass `position` or `symbol`."
);

tool_prompt!(
	WEB_SEARCH_TOOL_DESCRIPTION,
	WEB_SEARCH_TOOL_ENTRY,
	"tools.web_search.description",
	"web_search",
	"Web search. Returns title, url, and snippet. Read a chosen page with `web_fetch`."
);

tool_prompt!(
	WEB_FETCH_TOOL_DESCRIPTION,
	WEB_FETCH_TOOL_ENTRY,
	"tools.web_fetch.description",
	"web_fetch",
	"Downloads an HTTP(S) page as text. HTML scripts and styles are dropped. \
Stops at 32 KiB of text."
);

tool_prompt!(
	SDTCM_ALIGN_TOOL_DESCRIPTION,
	SDTCM_ALIGN_TOOL_ENTRY,
	"tools.sdtcm_align.description",
	"sdtcm_align",
	"Realigns the SDTCM map from its own copy of the cited files, including uncommitted edits. \
Optional `note`."
);

tool_prompt!(
	CODEBASE_SEARCH_TOOL_DESCRIPTION,
	CODEBASE_SEARCH_TOOL_ENTRY,
	"tools.codebase_search.description",
	"codebase_search",
	"Searches the workspace index. Returns chunks with path and line range. \
`query`, optional `limit`, optional `path_prefix`."
);

// ── Memory / session / skills ───────────────────────────────────────────────

tool_prompt!(
	SESSION_NOTE_TOOL_DESCRIPTION,
	SESSION_NOTE_TOOL_ENTRY,
	"tools.session_note.description",
	"session_note",
	"Pins a note (≤ 500 chars) into the session summary. A decision, a hypothesis, or a blocker. \
Not a narration of the last tool."
);

tool_prompt!(
	SESSION_SEARCH_TOOL_DESCRIPTION,
	SESSION_SEARCH_TOOL_ENTRY,
	"tools.session_search.description",
	"session_search",
	"Searches this chat's persistent transcript (including turns dropped from the model window after compact). Call only when the user asks to recall something from this conversation. `query`, optional `limit`. Do not call speculatively."
);

tool_prompt!(
	SESSION_END_TOOL_DESCRIPTION,
	SESSION_END_TOOL_ENTRY,
	"tools.session_end.description",
	"session_end",
	"Closes the session when the user is done. After success, a short farewell with no tool call ends the run. \
Do not write a done marker."
);

tool_prompt!(
	SESSION_COMPACT_TOOL_DESCRIPTION,
	SESSION_COMPACT_TOOL_ENTRY,
	"tools.session_compact.description",
	"session_compact",
	"Compacts the current session transcript into a short summary (objective, files, body)."
);

tool_prompt!(
	MEMORY_LIST_TOOL_DESCRIPTION,
	MEMORY_LIST_TOOL_ENTRY,
	"tools.memory_list.description",
	"memory_list",
	"Lists archived sessions, newest first. Returns slug, date, objective, and files, not the body. \
Read one with `memory_read`. Optional `limit` (default 10, max 50)."
);

tool_prompt!(
	MEMORY_READ_TOOL_DESCRIPTION,
	MEMORY_READ_TOOL_ENTRY,
	"tools.memory_read.description",
	"memory_read",
	"Loads one archived session by its `slug` (no date prefix). Read-only."
);

tool_prompt!(
	SKILL_LIST_TOOL_DESCRIPTION,
	SKILL_LIST_TOOL_ENTRY,
	"tools.skill_list.description",
	"skill_list",
	"Lists workspace skills (name, description, when to use). Read the body with `skill_read`."
);

tool_prompt!(
	SKILL_READ_TOOL_DESCRIPTION,
	SKILL_READ_TOOL_ENTRY,
	"tools.skill_read.description",
	"skill_read",
	"Loads one skill by `name`. Read-only. Call it before following that skill."
);

// ── Workspace map / git worktree ────────────────────────────────────────────

tool_prompt!(
	WORKSPACE_MAP_READ_TOOL_DESCRIPTION,
	WORKSPACE_MAP_READ_TOOL_ENTRY,
	"tools.workspace_map_read.description",
	"workspace_map_read",
	"Reads `.drox/workspace-map.json` (zones, roles, pivots) before a broad `glob`."
);

tool_prompt!(
	WORKSPACE_MAP_NOTE_TOOL_DESCRIPTION,
	WORKSPACE_MAP_NOTE_TOOL_ENTRY,
	"tools.workspace_map_note.description",
	"workspace_map_note",
	"Notes what a folder is for on the workspace map (zone, role, pivot)."
);

tool_prompt!(
	PROJECT_RULE_WRITE_TOOL_DESCRIPTION,
	PROJECT_RULE_WRITE_TOOL_ENTRY,
	"tools.project_rule_write.description",
	"project_rule_write",
	"Saves a project rule the user asked to keep, under `.drox/rules/<slug>.instructions.md`. \
`slug`, `body`, optional `mode`=`create|update|append`."
);

tool_prompt!(
	GIT_WORKTREE_ENTER_TOOL_DESCRIPTION,
	GIT_WORKTREE_ENTER_TOOL_ENTRY,
	"tools.git_worktree_enter.description",
	"git_worktree_enter",
	"Opens a git worktree under `.drox/worktrees/<name>/` and uses it for the rest of the run. \
Only when the user asks. Optional `name`."
);

tool_prompt!(
	GIT_WORKTREE_EXIT_TOOL_DESCRIPTION,
	GIT_WORKTREE_EXIT_TOOL_ENTRY,
	"tools.git_worktree_exit.description",
	"git_worktree_exit",
	"Leaves the worktree. `action`=`keep` or `remove`. `remove` needs `discard_changes: true` if the tree is dirty."
);

// ── MCP fallbacks (static) ──────────────────────────────────────────────────

tool_prompt!(
	MCP_CALL_TOOL_DESCRIPTION,
	MCP_CALL_TOOL_ENTRY,
	"tools.mcp_call.description",
	"mcp_call",
	"Calls one tool on a configured MCP server. Fallback when `mcp__*` stubs are not loaded."
);

tool_prompt!(
	LIST_MCP_RESOURCES_TOOL_DESCRIPTION,
	LIST_MCP_RESOURCES_TOOL_ENTRY,
	"tools.list_mcp_resources.description",
	"list_mcp_resources",
	"Lists MCP resources. Each entry has a `server`."
);

tool_prompt!(
	READ_MCP_RESOURCE_TOOL_DESCRIPTION,
	READ_MCP_RESOURCE_TOOL_ENTRY,
	"tools.read_mcp_resource.description",
	"read_mcp_resource",
	"Reads an MCP resource by URI on the specified server."
);

/// Toutes les fiches descriptions d'outils (hors stubs MCP dynamiques serveur).
#[must_use]
pub fn all_tool_entries() -> &'static [PromptEntry] {
	&TOOL_ENTRIES
}

static TOOL_ENTRIES: [PromptEntry; 38] = [
	FILE_READ_TOOL_ENTRY,
	TASK_TOOL_ENTRY,
	EXPLORE_INDEX_LIST_TOOL_ENTRY,
	EXPLORE_ARTIFACT_READ_TOOL_ENTRY,
	EXPLORE_COMMIT_TOOL_ENTRY,
	GREP_TOOL_ENTRY,
	GLOB_TOOL_ENTRY,
	BASH_TOOL_ENTRY,
	FILE_WRITE_TOOL_ENTRY,
	FILE_EDIT_TOOL_ENTRY,
	DELETE_PATH_TOOL_ENTRY,
	COPY_PATH_TOOL_ENTRY,
	NOTEBOOK_EDIT_TOOL_ENTRY,
	TODO_WRITE_TOOL_ENTRY,
	ASK_USER_QUESTION_TOOL_ENTRY,
	EXIT_PLAN_MODE_TOOL_ENTRY,
	SCOPE_DEFER_TOOL_ENTRY,
	LSP_TOOL_ENTRY,
	WEB_SEARCH_TOOL_ENTRY,
	WEB_FETCH_TOOL_ENTRY,
	CODEBASE_SEARCH_TOOL_ENTRY,
	SDTCM_ALIGN_TOOL_ENTRY,
	SESSION_NOTE_TOOL_ENTRY,
	SESSION_SEARCH_TOOL_ENTRY,
	SESSION_END_TOOL_ENTRY,
	SESSION_COMPACT_TOOL_ENTRY,
	MEMORY_LIST_TOOL_ENTRY,
	MEMORY_READ_TOOL_ENTRY,
	SKILL_LIST_TOOL_ENTRY,
	SKILL_READ_TOOL_ENTRY,
	WORKSPACE_MAP_READ_TOOL_ENTRY,
	WORKSPACE_MAP_NOTE_TOOL_ENTRY,
	PROJECT_RULE_WRITE_TOOL_ENTRY,
	GIT_WORKTREE_ENTER_TOOL_ENTRY,
	GIT_WORKTREE_EXIT_TOOL_ENTRY,
	MCP_CALL_TOOL_ENTRY,
	LIST_MCP_RESOURCES_TOOL_ENTRY,
	READ_MCP_RESOURCE_TOOL_ENTRY,
];

/// Puces harness selon les outils encore exposés (OpenCode `OPENCODE_TOOL_GUIDANCE`).
#[must_use]
pub fn render_tool_guidance<S: AsRef<str>>(names: impl IntoIterator<Item = S>) -> String {
	let set: std::collections::HashSet<String> = names
		.into_iter()
		.map(|s| s.as_ref().trim().to_string())
		.filter(|s| !s.is_empty())
		.collect();
	let mut lines: Vec<&str> = Vec::new();
	if set.contains("bash") {
		lines.push("- Prefer dedicated tools over shell commands; fall back to the shell when a tool cannot do what you need.");
		lines.push("- Do not chain shell commands with separators like `echo \"====\";` or `printf '---'`; the output becomes noisy in a way that makes the user's side of the conversation worse.");
	}
	if set.contains("file_write") {
		lines.push("- Use `file_write` only to create a file or replace one entirely on purpose. Prefer `file_edit` for targeted changes.");
	}
	if set.contains("file_edit") {
		lines.push("- Use `file_edit` for targeted changes (`edits` can stack several excerpts in one call; parallel `file_edit` for different files). `old_string` is a unique excerpt, no `N|` prefix; fuzzy match if the exact excerpt is missing.");
	}
	if lines.is_empty() {
		return String::new();
	}
	format!("# Tool guidance\n\n{}", lines.join("\n"))
}
