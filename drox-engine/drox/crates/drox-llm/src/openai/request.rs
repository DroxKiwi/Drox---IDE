//! Mapping messages / tools → payload OpenAI Chat Completions.

use drox_types::{Content, Message, Role};
use serde_json::{json, Value};

use crate::llm_client::ChatOptions;
use crate::openai::dialect::OpenAiCompatDialect;
use crate::openai::wire::{
    ChatCompletionRequest, OpenAiFunctionCallOut, OpenAiMessage, OpenAiToolCallOut,
    OpenAiToolFunction, OpenAiToolSpec,
};

pub(crate) fn build_request<'a>(
    model: &'a str,
    messages: &[Message],
    options: &'a ChatOptions,
    top_p: Option<f32>,
    presence_penalty: Option<f32>,
    frequency_penalty: Option<f32>,
    seed: Option<i64>,
    num_predict: i64,
    reasoning_effort: Option<&'a str>,
    thinking_budget: Option<u32>,
    dialect: OpenAiCompatDialect,
) -> ChatCompletionRequest<'a> {
    let max_tokens = options
        .max_tokens
        .or_else(|| (num_predict > 0).then_some(num_predict as u32));
    let top_p = dialect.sanitize_top_p(top_p);
    let (seed, random_seed) = dialect.seed_wire_fields(seed);
    ChatCompletionRequest {
        model,
        messages: messages_to_openai(messages),
        stream: true,
        temperature: options.temperature,
        max_tokens,
        stop: options.stop_sequences.clone(),
        tools: options
            .tools
            .iter()
            .map(|t| OpenAiToolSpec {
                kind: "function",
                function: OpenAiToolFunction {
                    name: &t.name,
                    description: &t.description,
                    parameters: &t.parameters,
                },
            })
            .collect(),
        top_p,
        presence_penalty,
        frequency_penalty,
        seed,
        random_seed,
        reasoning_effort,
        thinking_budget,
    }
}

fn messages_to_openai(messages: &[Message]) -> Vec<OpenAiMessage> {
    // Qwen / Jinja templates (via LiteLLM): "System message must be at the beginning".
    // Same policy as Ollama — coalesce leading systems, rewrite mid-run nudges to user.
    let normalized = normalize_openai_system_order(messages.iter().map(message_to_openai).collect());
    // LiteLLM / vLLM : la liste ne peut pas finir par deux `assistant` d'affilée.
    // Les nudges sont repliés dans le system, donc deux tours texte sans outil
    // restent consécutifs. On les fusionne avant l'envoi.
    coalesce_consecutive_assistants(normalized)
}

fn coalesce_consecutive_assistants(messages: Vec<OpenAiMessage>) -> Vec<OpenAiMessage> {
    let mut out: Vec<OpenAiMessage> = Vec::with_capacity(messages.len());
    for m in messages {
        let can_merge = m.role == "assistant"
            && out.last().is_some_and(|prev| prev.role == "assistant");
        if can_merge {
            let prev = out.last_mut().expect("checked");
            let prev_text = openai_plain_text(&prev.content);
            let next_text = openai_plain_text(&m.content);
            let merged = match (prev_text.is_empty(), next_text.is_empty()) {
                (true, _) => next_text,
                (_, true) => prev_text,
                _ => format!("{prev_text}\n{next_text}"),
            };
            prev.content = if merged.is_empty() && !prev.tool_calls.is_empty() && m.tool_calls.is_empty() {
                None
            } else if merged.is_empty() {
                None
            } else {
                Some(Value::String(merged))
            };
            prev.tool_calls.extend(m.tool_calls);
            continue;
        }
        out.push(m);
    }
    out
}

fn openai_plain_text(content: &Option<Value>) -> String {
    match content {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Array(parts)) => parts
            .iter()
            .filter_map(|p| p.get("text").and_then(|t| t.as_str()))
            .collect::<Vec<_>>()
            .join(""),
        _ => String::new(),
    }
}

/// Templates Jinja stricts (Qwen3 / LiteLLM) : un seul `system`, en tête.
///
/// - Fusionne tous les `system` **de tête** en un seul message initial.
/// - 1.6.0 L-3 : les `system` mid-run (nudges) sont **repliés** dans ce
///   même bloc system — plus de faux `user` `[System reminder]` (attracteur
///   de boucle chez les modèles locaux / flash).
fn normalize_openai_system_order(messages: Vec<OpenAiMessage>) -> Vec<OpenAiMessage> {
    let mut leading_systems: Vec<String> = Vec::new();
    let mut mid_systems: Vec<String> = Vec::new();
    let mut rest: Vec<OpenAiMessage> = Vec::new();
    let mut seen_non_system = false;

    for m in messages {
        if m.role == "system" {
            let text = openai_plain_text(&m.content);
            if text.is_empty() {
                continue;
            }
            if !seen_non_system {
                leading_systems.push(text);
            } else {
                mid_systems.push(text);
            }
            continue;
        }
        seen_non_system = true;
        rest.push(m);
    }

    if !mid_systems.is_empty() {
        leading_systems.push(format!(
            "[engine nudges — not user messages]\n{}",
            mid_systems.join("\n\n")
        ));
    }

    let mut out = Vec::with_capacity(rest.len() + usize::from(!leading_systems.is_empty()));
    if !leading_systems.is_empty() {
        out.push(OpenAiMessage {
            role: "system".into(),
            content: Some(Value::String(leading_systems.join("\n\n"))),
            reasoning_content: None,
            tool_calls: Vec::new(),
            tool_call_id: None,
        });
    }
    out.extend(rest);
    out
}

pub(crate) fn message_to_openai(m: &Message) -> OpenAiMessage {
    match m.role {
        Role::Tool => {
            let mut text = String::new();
            let mut tool_call_id = None;
            for block in &m.content {
                if let Content::ToolResult {
                    tool_use_id,
                    content,
                    ..
                } = block
                {
                    tool_call_id = Some(tool_use_id.as_str().to_owned());
                    if !text.is_empty() {
                        text.push('\n');
                    }
                    text.push_str(content);
                } else if let Content::Text { text: t } = block {
                    text.push_str(t);
                }
            }
            OpenAiMessage {
                role: "tool".into(),
                content: Some(Value::String(text)),
                reasoning_content: None,
                tool_calls: Vec::new(),
                tool_call_id,
            }
        }
        Role::Assistant => {
            let mut text = String::new();
            let mut reasoning = String::new();
            let mut tool_calls = Vec::new();
            let mut parts: Vec<Value> = Vec::new();
            for block in &m.content {
                match block {
                    Content::Reasoning { text: t } => reasoning.push_str(t),
                    Content::Text { text: t } => {
                        text.push_str(t);
                        parts.push(json!({ "type": "text", "text": t }));
                    }
                    Content::ToolUse { id, name, input } => {
                        tool_calls.push(OpenAiToolCallOut {
                            id: id.as_str().to_owned(),
                            kind: "function",
                            function: OpenAiFunctionCallOut {
                                name: name.clone(),
                                arguments: input.to_string(),
                            },
                        });
                    }
                    Content::Image { mime, data } => {
                        parts.push(json!({
                            "type": "image_url",
                            "image_url": {
                                "url": format!("data:{mime};base64,{data}")
                            }
                        }));
                    }
                    _ => {}
                }
            }
            let content = if parts.iter().any(|p| p.get("type") == Some(&json!("image_url"))) {
                Some(Value::Array(parts))
            } else if text.is_empty() && !tool_calls.is_empty() {
                None
            } else {
                Some(Value::String(text))
            };
            OpenAiMessage {
                role: "assistant".into(),
                content,
                reasoning_content: if reasoning.is_empty() {
                    None
                } else {
                    Some(reasoning)
                },
                tool_calls,
                tool_call_id: None,
            }
        }
        Role::User => {
            let mut text = String::new();
            let mut parts: Vec<Value> = Vec::new();
            let mut has_image = false;
            for block in &m.content {
                match block {
                    Content::Text { text: t } => {
                        text.push_str(t);
                        parts.push(json!({ "type": "text", "text": t }));
                    }
                    Content::Image { mime, data } => {
                        has_image = true;
                        parts.push(json!({
                            "type": "image_url",
                            "image_url": {
                                "url": format!("data:{mime};base64,{data}")
                            }
                        }));
                    }
                    _ => {}
                }
            }
            OpenAiMessage {
                role: "user".into(),
                content: Some(if has_image {
                    Value::Array(parts)
                } else {
                    Value::String(text)
                }),
                reasoning_content: None,
                tool_calls: Vec::new(),
                tool_call_id: None,
            }
        }
        Role::System => OpenAiMessage {
            role: "system".into(),
            content: Some(Value::String(Content::collapse_text(&m.content))),
            reasoning_content: None,
            tool_calls: Vec::new(),
            tool_call_id: None,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::llm_client::ToolSpec;
    use drox_types::ToolUseId;
    use serde_json::json;

    #[test]
    fn message_assistant_tool_use_round_trip_fields() {
        let id = ToolUseId::from_string("call_abc".into());
        let msg = Message::new(
            Role::Assistant,
            vec![
                Content::text("reading"),
                Content::ToolUse {
                    id: id.clone(),
                    name: "file_read".into(),
                    input: json!({ "path": "a.rs" }),
                },
            ],
        );
        let wire = message_to_openai(&msg);
        assert_eq!(wire.role, "assistant");
        assert_eq!(wire.tool_calls.len(), 1);
        assert_eq!(wire.tool_calls[0].id, "call_abc");
        assert_eq!(wire.tool_calls[0].function.name, "file_read");
    }

    #[test]
    fn message_assistant_replays_reasoning_content() {
        let msg = Message::new(
            Role::Assistant,
            vec![
                Content::reasoning("hidden plan"),
                Content::text("ok"),
            ],
        );
        let wire = message_to_openai(&msg);
        assert_eq!(wire.reasoning_content.as_deref(), Some("hidden plan"));
        assert_eq!(wire.content, Some(Value::String("ok".into())));
    }

    #[test]
    fn message_tool_result_keeps_call_id() {
        let id = ToolUseId::from_string("call_abc".into());
        let msg = Message::tool_result(id, "ok", false);
        let wire = message_to_openai(&msg);
        assert_eq!(wire.role, "tool");
        assert_eq!(wire.tool_call_id.as_deref(), Some("call_abc"));
        assert_eq!(wire.content, Some(Value::String("ok".into())));
    }

    #[test]
    fn build_request_includes_tools() {
        let msgs = vec![Message::user("hi")];
        let opts = ChatOptions::default().with_tools(vec![ToolSpec {
            name: "bash".into(),
            description: "run".into(),
            parameters: json!({ "type": "object" }),
        }]);
        let req = build_request(
            "m",
            &msgs,
            &opts,
            None,
            None,
            None,
            None,
            0,
            None,
            None,
            OpenAiCompatDialect::OpenAi,
        );
        assert_eq!(req.tools.len(), 1);
        assert!(req.stream);
    }

    #[test]
    fn mistral_dialect_maps_seed_and_drops_zero_top_p() {
        let msgs = vec![Message::user("hi")];
        let opts = ChatOptions::default();
        let req = build_request(
            "ministral-14b-latest",
            &msgs,
            &opts,
            Some(0.0),
            None,
            None,
            Some(0),
            0,
            None,
            None,
            OpenAiCompatDialect::Mistral,
        );
        assert!(req.top_p.is_none(), "Mistral rejects top_p<=0");
        assert!(req.seed.is_none(), "Mistral rejects OpenAI `seed`");
        assert_eq!(req.random_seed, Some(0));
        let json = serde_json::to_value(&req).unwrap();
        assert!(json.get("seed").is_none());
        assert_eq!(json.get("random_seed"), Some(&serde_json::json!(0)));
        assert!(json.get("top_p").is_none());
    }

    #[test]
    fn openai_coalesce_leading_systems_and_fold_mid_conversation_system() {
        let messages = vec![
            Message::system("Tu es Drox."),
            Message::system("Objectif: tester."),
            Message::user("Salut"),
            Message::assistant("…thinking…"),
            Message::system("Continue — des to-dos sont ouvertes."),
        ];
        let opts = ChatOptions::default();
        let req = build_request(
            "m",
            &messages,
            &opts,
            None,
            None,
            None,
            None,
            0,
            None,
            None,
            OpenAiCompatDialect::OpenAi,
        );
        assert_eq!(req.messages.len(), 3);
        assert_eq!(req.messages[0].role, "system");
        let sys = req.messages[0]
            .content
            .as_ref()
            .and_then(|v| v.as_str())
            .unwrap_or("");
        assert!(sys.contains("Tu es Drox."));
        assert!(sys.contains("Objectif: tester."));
        assert!(
            sys.contains("Continue — des to-dos sont ouvertes."),
            "mid-run nudge must fold into system, got {sys:?}"
        );
        assert!(
            !sys.contains("[System reminder]"),
            "L-3: no fake System reminder prefix"
        );
        assert_eq!(req.messages[1].role, "user");
        assert_eq!(req.messages[2].role, "assistant");
        assert_eq!(
            req.messages.iter().filter(|m| m.role == "system").count(),
            1,
            "exactly one system message, at the beginning"
        );
        assert!(
            !req.messages.iter().any(|m| {
                m.role == "user"
                    && m.content
                        .as_ref()
                        .and_then(|v| v.as_str())
                        .is_some_and(|s| s.contains("[System reminder]"))
            }),
            "no fake user System reminder"
        );
    }

    #[test]
    fn consecutive_text_assistants_are_merged_for_litellm() {
        let messages = vec![
            Message::system("Tu es Drox."),
            Message::user("Salut"),
            Message::assistant("Premier accusé."),
            Message::system("Continue avec un outil."),
            Message::assistant("Premier accusé.\n"),
        ];
        let opts = ChatOptions::default();
        let req = build_request(
            "ornith",
            &messages,
            &opts,
            None,
            None,
            None,
            None,
            0,
            None,
            None,
            OpenAiCompatDialect::OpenAi,
        );
        let assistants: Vec<_> = req
            .messages
            .iter()
            .filter(|m| m.role == "assistant")
            .collect();
        assert_eq!(assistants.len(), 1, "LiteLLM rejects two trailing assistants");
        let text = assistants[0]
            .content
            .as_ref()
            .and_then(|v| v.as_str())
            .unwrap_or("");
        assert!(text.contains("Premier accusé."));
        assert_eq!(req.messages.last().map(|m| m.role.as_str()), Some("assistant"));
    }
}
