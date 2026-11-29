//! Date + environnement injectés au premier tour (style OpenCode builtins).

use camino::Utf8Path;

/// Bloc `Today's date` + `<env>` pour le system prompt parent.
#[must_use]
pub fn format_run_environment(workspace: &Utf8Path) -> String {
	let date = chrono::Local::now().format("%a %b %e %Y").to_string();
	let git = if workspace.join(".git").exists() {
		"yes"
	} else {
		"no"
	};
	let platform = if cfg!(windows) {
		"windows"
	} else if cfg!(target_os = "macos") {
		"macos"
	} else {
		"linux"
	};
	let scratch = workspace.join(".drox/scratch");
	format!(
		"Today's date: {date}\n\
Here is some useful information about the environment you are running in:\n\
<env>\n\
  Working directory: {workspace}\n\
  Workspace root folder: {workspace}\n\
  Is directory a git repo: {git}\n\
  Platform: {platform}\n\
  Prefer {scratch} over generic system temporary directories such as /tmp; it is pre-created and approved for external access.\n\
</env>"
	)
}

#[cfg(test)]
mod tests {
	use super::*;
	use camino::Utf8PathBuf;

	#[test]
	fn env_block_has_tags_and_platform() {
		let p = Utf8PathBuf::from(".");
		let s = format_run_environment(&p);
		assert!(s.contains("Today's date:"));
		assert!(s.contains("<env>"));
		assert!(s.contains("</env>"));
		assert!(s.contains("Platform:"));
		assert!(s.contains(".drox/scratch"));
	}
}
