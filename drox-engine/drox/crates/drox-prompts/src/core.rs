//! Fiche catalogue du prompt parent. Le texte vit dans `local::CORE_SYSTEM_PROMPT`.

use crate::entry::{PromptAudience, PromptEntry, PromptIntent, PromptStrength};

/// Fiche catalogue. Le corps est le CORE court.
pub const CORE_SYSTEM_ENTRY: PromptEntry = PromptEntry {
	id: "session.core",
	intent: PromptIntent::Procedure,
	strength: PromptStrength::MustText,
	audience: PromptAudience::Parent,
	when: "always",
	topics: &["closure", "tools", "explore"],
	claims: &[],
	body: crate::local::CORE_SYSTEM_PROMPT,
};
