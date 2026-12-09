//! `AGENTS.md` à la racine workspace (pas de discovery home / parents).

use camino::Utf8Path;
use tracing::warn;

const AGENTS_MD: &str = "AGENTS.md";
const MAX_BYTES: usize = 4 * 1024;

/// Lit `AGENTS.md` s'il existe, n'est pas vide, et tient sous [`MAX_BYTES`].
pub async fn format_agents_md_for_prompt(workspace: &Utf8Path) -> Option<String> {
	let path = workspace.join(AGENTS_MD);
	let bytes = match tokio::fs::read(path.as_std_path()).await {
		Ok(b) => b,
		Err(e) if e.kind() == std::io::ErrorKind::NotFound => return None,
		Err(e) => {
			warn!(error = %e, "AGENTS.md: unreadable — skipping");
			return None;
		}
	};
	if bytes.is_empty() {
		return None;
	}
	let text = String::from_utf8_lossy(&bytes);
	let mut trimmed = text.trim().to_string();
	if trimmed.is_empty() {
		return None;
	}
	if trimmed.len() > MAX_BYTES {
		warn!(
			bytes = trimmed.len(),
			max = MAX_BYTES,
			"AGENTS.md: truncated for system prompt"
		);
		trimmed.truncate(MAX_BYTES);
	}
	Some(format!("Instructions from: {AGENTS_MD}\n{trimmed}"))
}

#[cfg(test)]
mod tests {
	use super::*;
	use tempfile::tempdir;

	#[tokio::test]
	async fn missing_file_is_none() {
		let dir = tempdir().unwrap();
		let root = Utf8Path::from_path(dir.path()).unwrap();
		assert!(format_agents_md_for_prompt(root).await.is_none());
	}

	#[tokio::test]
	async fn injects_labeled_body() {
		let dir = tempdir().unwrap();
		let root = Utf8Path::from_path(dir.path()).unwrap();
		tokio::fs::write(root.join(AGENTS_MD).as_std_path(), "Use tabs.\n")
			.await
			.unwrap();
		let s = format_agents_md_for_prompt(root).await.unwrap();
		assert!(s.starts_with("Instructions from: AGENTS.md\n"));
		assert!(s.contains("Use tabs."));
	}
}
