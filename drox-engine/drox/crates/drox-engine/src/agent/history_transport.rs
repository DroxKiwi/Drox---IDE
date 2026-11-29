//! Copie envoyée au modèle. Le transcript et l'UI gardent le détail.

use std::collections::HashMap;

use drox_types::{Content, Message, Role, ToolUseId};
use serde_json::Value;

const DROP_CALL_KEYS: &[&str] = &[
    "old_string",
    "new_string",
    "content",
    "edits",
    "old_text",
    "new_text",
];

/// Historique allégé pour l'appel LLM suivant.
///
/// Un `file_edit` / `file_write` / `notebook_edit` ne perd son corps que si
/// son résultat confirme `applied: true` et qu'un appel plus récent existe.
/// Un échec (`old_string not found`, chemin invalide) garde `edits` pour
/// que le modèle puisse corriger. Les résultats `file_read`, `bash`, `glob`
/// et `task` restent entiers. Deux messages user identiques à la suite n'en font qu'un.
pub(crate) fn for_model(messages: &[Message]) -> Vec<Message> {
    let mut out = dedupe_consecutive_users(messages);
    slim_old_payloads(&mut out);
    out
}

fn dedupe_consecutive_users(messages: &[Message]) -> Vec<Message> {
    let mut out: Vec<Message> = Vec::with_capacity(messages.len());
    for message in messages {
        if message.role == Role::User {
            if let Some(prev) = out.last() {
                if prev.role == Role::User
                    && Content::collapse_text(&prev.content)
                        == Content::collapse_text(&message.content)
                {
                    continue;
                }
            }
        }
        out.push(message.clone());
    }
    out
}

fn slim_old_payloads(messages: &mut [Message]) {
    let mut tool_names: HashMap<ToolUseId, String> = HashMap::new();
    let mut applied: HashMap<ToolUseId, bool> = HashMap::new();
    let mut last_body_call: Option<usize> = None;
    let mut calls: Vec<(usize, usize)> = Vec::new();

    for (mi, message) in messages.iter().enumerate() {
        for (bi, block) in message.content.iter().enumerate() {
            match block {
                Content::ToolUse { id, name, .. } => {
                    tool_names.insert(id.clone(), name.clone());
                    if is_body_call(name) {
                        last_body_call = Some(calls.len());
                        calls.push((mi, bi));
                    }
                }
                Content::ToolResult { tool_use_id, content, .. } => {
                    let Some(name) = tool_names.get(tool_use_id).cloned() else {
                        continue;
                    };
                    if is_body_call(&name) {
                        applied.insert(tool_use_id.clone(), result_confirms_apply(content));
                    }
                }
                _ => {}
            }
        }
    }

    for (idx, (mi, bi)) in calls.iter().enumerate() {
        if Some(idx) == last_body_call {
            continue;
        }
        let id = match &messages[*mi].content[*bi] {
            Content::ToolUse { id, .. } => id.clone(),
            _ => continue,
        };
        // Pas de résultat, ou résultat non appliqué : le corps sert au retry.
        if applied.get(&id) != Some(&true) {
            continue;
        }
        slim_call_input(&mut messages[*mi].content[*bi]);
    }
}

fn is_body_call(name: &str) -> bool {
    matches!(name, "file_edit" | "file_write" | "notebook_edit")
}

fn slim_call_input(block: &mut Content) {
    let Content::ToolUse { input, .. } = block else {
        return;
    };
    let Some(obj) = input.as_object() else {
        return;
    };
    let mut dropped = 0usize;
    let mut slim = obj.clone();
    for key in DROP_CALL_KEYS {
        if let Some(value) = slim.remove(*key) {
            dropped += value.to_string().len();
        }
    }
    // Un objet réduit à `path` ressemble à un nouvel appel. Le marqueur
    // dit que le corps a déjà été appliqué.
    slim.insert(
        "edit_body".into(),
        Value::String(format!("omitted after apply ({dropped} chars)")),
    );
    *input = Value::Object(slim);
}

fn result_confirms_apply(content: &str) -> bool {
    let Some(start) = content.find('{') else {
        return false;
    };
    let Ok(value) = serde_json::from_str::<Value>(&content[start..]) else {
        return false;
    };
    value.get("applied").and_then(Value::as_bool) == Some(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use drox_types::ToolUseId;
    use serde_json::json;

    fn call(name: &str, input: Value) -> (ToolUseId, Content) {
        let id = ToolUseId::new();
        (
            id.clone(),
            Content::ToolUse {
                id,
                name: name.into(),
                input,
            },
        )
    }

    fn result(id: ToolUseId, content: &str) -> Content {
        Content::ToolResult {
            tool_use_id: id,
            content: content.into(),
            is_error: false,
        }
    }

    #[test]
    fn drops_old_file_edit_body_keeps_last() {
        let old = json!({"path": "a.py", "old_string": "x".repeat(50), "new_string": "y".repeat(50)});
        let recent = json!({"path": "b.py", "old_string": "keep", "new_string": "me"});
        let (id1, use1) = call("file_edit", old);
        let (id2, use2) = call("file_edit", recent);
        let messages = vec![
            Message::new(Role::Assistant, vec![use1]),
            Message::new(Role::Tool, vec![result(id1, r#"{"applied":true,"edits_applied":1}"#)]),
            Message::new(Role::Assistant, vec![use2]),
            Message::new(Role::Tool, vec![result(id2, r#"{"applied":true,"edits_applied":1}"#)]),
        ];
        let out = for_model(&messages);
        match &out[0].content[0] {
            Content::ToolUse { input, .. } => {
                assert_eq!(input["path"], "a.py");
                assert!(input.get("old_string").is_none());
                assert!(input.get("new_string").is_none());
                assert!(input["edit_body"].as_str().unwrap().starts_with("omitted after apply"));
            }
            _ => panic!("tool use"),
        }
        match &out[2].content[0] {
            Content::ToolUse { input, .. } => assert_eq!(input["new_string"], "me"),
            _ => panic!("tool use"),
        }
    }

    #[test]
    fn keeps_file_edit_body_when_apply_failed() {
        let failed = json!({"path": "a.py", "old_string": "anchor", "new_string": "next"});
        let later = json!({"path": "a.py", "old_string": "other", "new_string": "try"});
        let (id1, use1) = call("file_edit", failed);
        let (_id2, use2) = call("file_edit", later);
        let messages = vec![
            Message::new(Role::Assistant, vec![use1]),
            Message::new(
                Role::Tool,
                vec![result(id1, "edit failed: edit #0: old_string not found")],
            ),
            Message::new(Role::Assistant, vec![use2]),
        ];
        let out = for_model(&messages);
        match &out[0].content[0] {
            Content::ToolUse { input, .. } => assert_eq!(input["old_string"], "anchor"),
            _ => panic!("tool use"),
        }
        match &out[2].content[0] {
            Content::ToolUse { input, .. } => assert_eq!(input["new_string"], "try"),
            _ => panic!("tool use"),
        }
    }

    #[test]
    fn keeps_latest_file_read_of_same_path() {
        let big = "x".repeat(500);
        let (a1, use1) = call("file_read", json!({"path": "atelier/pricing.py"}));
        let (a2, use2) = call("file_read", json!({"path": "atelier/pricing.py"}));
        let (b, use_b) = call("file_read", json!({"path": "main.py"}));
        let messages = vec![
            Message::new(Role::Assistant, vec![use1]),
            Message::new(Role::Tool, vec![result(a1, &big)]),
            Message::new(Role::Assistant, vec![use_b]),
            Message::new(Role::Tool, vec![result(b, &big)]),
            Message::new(Role::Assistant, vec![use2]),
            Message::new(Role::Tool, vec![result(a2, &big)]),
        ];
        let out = for_model(&messages);
        match &out[1].content[0] {
            Content::ToolResult { content, .. } => assert_eq!(content.len(), 500),
            _ => panic!("result"),
        }
        match &out[3].content[0] {
            Content::ToolResult { content, .. } => assert_eq!(content.len(), 500),
            _ => panic!("result"),
        }
        match &out[5].content[0] {
            Content::ToolResult { content, .. } => assert_eq!(content.len(), 500),
            _ => panic!("result"),
        }
    }

    #[test]
    fn keeps_file_reads_of_different_windows() {
        let early = format!(r#"{{"content":"{}"}}"#, "A".repeat(500));
        let later = format!(r#"{{"content":"{}"}}"#, "B".repeat(500));
        let (id1, use1) = call(
            "file_read",
            json!({"path": "src/app/globals.css", "start_line": 1, "end_line": 40}),
        );
        let (id2, use2) = call(
            "file_read",
            json!({"path": "src/app/globals.css", "start_line": 380, "end_line": 420}),
        );
        let messages = vec![
            Message::new(Role::Assistant, vec![use1]),
            Message::new(Role::Tool, vec![result(id1, &early)]),
            Message::new(Role::Assistant, vec![use2]),
            Message::new(Role::Tool, vec![result(id2, &later)]),
        ];
        let out = for_model(&messages);
        match &out[1].content[0] {
            Content::ToolResult { content, .. } => {
                assert!(content.contains(&"A".repeat(500)));
                assert!(!content.contains("Earlier file_read"));
            }
            _ => panic!("early window"),
        }
        match &out[3].content[0] {
            Content::ToolResult { content, .. } => assert!(content.contains(&"B".repeat(500))),
            _ => panic!("later window"),
        }
    }

    #[test]
    fn drops_old_large_glob_keeps_last() {
        let big = "p".repeat(500);
        let (g1, use1) = call("glob", json!({"pattern": "*"}));
        let (g2, use2) = call("glob", json!({"pattern": "*.py"}));
        let messages = vec![
            Message::new(Role::Assistant, vec![use1]),
            Message::new(Role::Tool, vec![result(g1, &big)]),
            Message::new(Role::Assistant, vec![use2]),
            Message::new(Role::Tool, vec![result(g2, &big)]),
        ];
        let out = for_model(&messages);
        match &out[1].content[0] {
            Content::ToolResult { content, .. } => assert_eq!(content.len(), 500),
            _ => panic!("result"),
        }
        match &out[3].content[0] {
            Content::ToolResult { content, .. } => assert_eq!(content.len(), 500),
            _ => panic!("result"),
        }
    }

    #[test]
    fn write_supersedes_earlier_file_read_and_old_bash_is_one_line() {
        let big = "x".repeat(500);
        let (read_id, read_use) = call("file_read", json!({"path": "atelier_rust/src/json.rs"}));
        let (write_id, write_use) = call(
            "file_write",
            json!({"path": "atelier_rust/src/json.rs", "content": "new"}),
        );
        let (bash1, bash_use1) = call("bash", json!({"command": "atelier.exe devis PL-04"}));
        let (bash2, bash_use2) = call("bash", json!({"command": "atelier.exe devis PL-11"}));
        let err = r#"remote tool error: {"command":"atelier.exe devis PL-04","exit_code":1,"stdout":"erreur : pièce sans code\n"}"#;
        let messages = vec![
            Message::new(Role::Assistant, vec![read_use]),
            Message::new(Role::Tool, vec![result(read_id, &big)]),
            Message::new(Role::Assistant, vec![write_use]),
            Message::new(
                Role::Tool,
                vec![result(write_id, r#"{"applied":true,"bytes_written":3}"#)],
            ),
            Message::new(Role::Assistant, vec![bash_use1]),
            Message::new(Role::Tool, vec![result(bash1, err)]),
            Message::new(Role::Assistant, vec![bash_use2]),
            Message::new(Role::Tool, vec![result(bash2, err)]),
        ];
        let out = for_model(&messages);
        match &out[1].content[0] {
            Content::ToolResult { content, .. } => assert_eq!(content.len(), 500),
            _ => panic!("read"),
        }
        match &out[5].content[0] {
            Content::ToolResult { content, .. } => {
                assert!(content.contains("remote tool error"));
                assert!(content.contains("PL-04"));
            }
            _ => panic!("bash1"),
        }
        match &out[7].content[0] {
            Content::ToolResult { content, .. } => assert!(content.contains("remote tool error")),
            _ => panic!("bash2"),
        }
    }

    #[test]
    fn drops_consecutive_duplicate_user() {
        let messages = vec![
            Message::user("Salut"),
            Message::user("Salut"),
            Message::user("suite"),
        ];
        let out = for_model(&messages);
        assert_eq!(out.len(), 2);
        assert_eq!(Content::collapse_text(&out[0].content), "Salut");
        assert_eq!(Content::collapse_text(&out[1].content), "suite");
    }

    #[test]
    fn for_model_does_not_replay_unpersisted_system_updates() {
        let messages = vec![Message::user("hi"), Message::assistant("ok")];
        let out = for_model(&messages);
        for m in &out {
            let t = Content::collapse_text(&m.content);
            assert!(!t.contains("<system-update>"), "{t}");
            assert!(!t.contains("LOOP_DETECTED"), "{t}");
        }
    }
}
