//! Tests unitaires des prompts système.

use super::*;

#[test]
fn cloud_full_same_message_directs_independent_calls() {
    let txt = CLOUD_FULL_SAME_MESSAGE_SUPPLEMENT;
    assert!(txt.contains("this message"));
    assert!(txt.contains("separate areas"));
    assert!(txt.contains("one `task`"));
    assert!(txt.contains("`ask_user_question` is alone"));
    assert!(!txt.contains("todo_write"));
    assert!(!txt.contains("[phase:"));
    assert!(NATIVE_THINKING_CLOUD_FULL_SUPPLEMENT.contains("tool calls of that step"));
    assert!(NATIVE_THINKING_CLOUD_FULL_SUPPLEMENT.contains("no phase marker"));
}

#[test]
fn prepend_with_none_returns_core() {
    let out = prepend_core_system_prompt(None);
    assert_eq!(out, CORE_SYSTEM_PROMPT);
}

#[test]
fn prepend_with_empty_returns_core() {
    let out = prepend_core_system_prompt(Some(String::new()));
    assert_eq!(out, CORE_SYSTEM_PROMPT);
}

#[test]
fn prepend_with_existing_keeps_both() {
    let custom = "Use British English.".to_string();
    let out = prepend_core_system_prompt(Some(custom.clone()));
    assert!(out.starts_with(CORE_SYSTEM_PROMPT));
    assert!(out.contains(&custom));
}
/// Sprint M1 — le `COMPACTION_PROMPT` doit imposer un format markdown
/// stable avec les sections que `extract_metadata` parse (`Objective`,
/// `Files touched`). Anti-régression : si quelqu'un renomme une section
/// uniquement dans le prompt, le parsing renverra des champs vides sans
/// crasher, et le front-matter sera vide. Ce test ferme ce trou.
#[test]
fn compaction_prompt_keeps_canonical_section_names() {
    let txt = COMPACTION_PROMPT;
    assert!(
        txt.contains("## Objective") || txt.contains("## Goal"),
        "compaction prompt must mandate the `## Objective` / `## Goal` section"
    );
    assert!(
        txt.contains("## Decisions"),
        "compaction prompt must mandate the `## Decisions` section"
    );
    assert!(
        txt.contains("## Files touched") || txt.contains("## Files"),
        "compaction prompt must mandate the `## Files` section"
    );
    assert!(
        txt.contains("## What's in progress") || txt.contains("## Next"),
        "compaction prompt must mandate the `## Next` / progress section"
    );
    assert!(
        txt.contains("## Done"),
        "compaction prompt must mandate the `## Done` section (S-3)"
    );
    assert!(
        txt.contains("## Blockers"),
        "compaction prompt must mandate the `## Blockers` section (S-3)"
    );
    assert!(
        txt.contains("## Pinned notes"),
        "compaction prompt must mandate the `## Pinned notes` section"
    );
}

/// Sprint M1 — la compaction est lectrice, jamais agentique. Le prompt
/// doit interdire toute tentative d'invention de faits ou de code, et
/// ne PAS suggérer l'usage de `tool_calls` (le tour LLM de compaction
/// n'expose aucun outil).
#[test]
fn compaction_prompt_forbids_invention_and_tool_use() {
    let txt = COMPACTION_PROMPT;
    assert!(
        txt.contains("Do not** invent"),
        "compaction prompt must forbid inventing facts"
    );
    assert!(
        txt.contains("better empty than wrong") || txt.contains("Better empty than wrong"),
        "compaction prompt must prefer empty sections over fabricated ones"
    );
    assert!(
        !txt.to_lowercase().contains("call a tool"),
        "compaction prompt must not invite tool_calls (no tools exposed during compaction)"
    );
}
