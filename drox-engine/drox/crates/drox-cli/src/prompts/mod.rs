//! API publique des prompts session (CLI / TUI / JSON-RPC).
//!
//! **Rédaction** : crate [`drox_prompts`]. Ici : re-exports + [`prepend_core_system_prompt`].

#[cfg(test)]
mod tests;

use drox_engine::EngineProfile;

pub use drox_prompts::{
	ALLOW_OUTSIDE_WORKSPACE_READ_SUPPLEMENT, ALLOW_OUTSIDE_WORKSPACE_SUPPLEMENT,
	ALLOW_OUTSIDE_WORKSPACE_WRITE_SUPPLEMENT, COMPACTION_PROMPT,
	CORE_SYSTEM_PROMPT,
	CLOUD_FULL_SAME_MESSAGE_SUPPLEMENT, NATIVE_THINKING_CLOUD_FULL_SUPPLEMENT,
	EXPLORE_SUPPLEMENT, SUBAGENTS_EXPLORE_SUPPLEMENT,
};

/// Préfixe le prompt user / memdir / langue par le CORE court. Si
/// `existing` est non vide (ex. CLI a passé `--system` avec un override
/// complet), on l'append après le core.
#[must_use]
pub fn prepend_core_system_prompt(existing: Option<String>) -> String {
	prepend_core_system_prompt_for_profile(existing, EngineProfile::CloudFull)
}

/// Comme [`prepend_core_system_prompt`], CORE choisi par profil moteur.
/// `cloud-full` est le seul profil. Le professeur garde ses gates de cours.
#[must_use]
pub fn prepend_core_system_prompt_for_profile(
	existing: Option<String>,
	profile: EngineProfile,
) -> String {
	let core = core_system_prompt_for_profile(profile);
	match existing {
		Some(s) if !s.trim().is_empty() => format!("{core}\n{s}"),
		_ => core.to_string(),
	}
}

#[must_use]
pub fn core_system_prompt_for_profile(profile: EngineProfile) -> &'static str {
	let _ = profile;
	// Un seul CORE parent. Le CORE de phases reste réservé au mode professeur.
	CORE_SYSTEM_PROMPT
}

#[must_use]
pub fn subagents_explore_supplement_for_profile(profile: EngineProfile) -> &'static str {
	let _ = profile;
	EXPLORE_SUPPLEMENT
}

/// Supplément thinking du parent.
#[must_use]
pub fn native_thinking_supplement_for_profile(profile: EngineProfile) -> &'static str {
	let _ = profile;
	NATIVE_THINKING_CLOUD_FULL_SUPPLEMENT
}
