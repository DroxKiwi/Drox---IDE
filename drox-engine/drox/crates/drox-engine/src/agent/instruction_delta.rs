//! Deltas d'instructions (OpenCode `initial` / `changed`) — one-shot, pas d'historique.

use std::collections::HashMap;

/// Clés suivies pour n'envoyer le plein texte qu'une fois.
#[derive(Debug, Default)]
pub struct InstructionDelta {
	sent_initial: bool,
	last_hash: HashMap<&'static str, u64>,
}

impl InstructionDelta {
	#[must_use]
	pub fn new() -> Self {
		Self::default()
	}

	/// Premier tour du run : date UTC (env / AGENTS restent dans le system de setup).
	pub fn take_initial(&mut self) -> Option<String> {
		if self.sent_initial {
			return None;
		}
		self.sent_initial = true;
		let date = chrono::Utc::now().date_naive();
		Some(format!("Today's date: {date}"))
	}

	/// Corps AGENTS.md seulement si le hash change (rejeu run ou fichier édité).
	#[allow(dead_code)]
	pub fn take_agents_changed(&mut self, body: &str) -> Option<String> {
		let h = hash_text(body);
		match self.last_hash.insert("agents_md", h) {
			None => None,
			Some(prev) if prev == h => None,
			Some(_) => Some(body.to_string()),
		}
	}
}

fn hash_text(s: &str) -> u64 {
	use std::hash::{Hash, Hasher};
	let mut h = std::collections::hash_map::DefaultHasher::new();
	s.hash(&mut h);
	h.finish()
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn initial_only_once() {
		let mut d = InstructionDelta::new();
		assert!(d.take_initial().unwrap().contains("Today's date"));
		assert!(d.take_initial().is_none());
	}

	#[test]
	fn agents_changed_only_on_hash_change() {
		let mut d = InstructionDelta::new();
		assert!(d.take_agents_changed("a").is_none());
		assert!(d.take_agents_changed("a").is_none());
		assert_eq!(d.take_agents_changed("b").as_deref(), Some("b"));
	}
}
