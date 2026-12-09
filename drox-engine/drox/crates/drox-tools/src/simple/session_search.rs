//! Tool `session_search` — recherche **à la demande** dans l’archive de
//! **cette** discussion (`*.history.jsonl`), y compris après compaction.

use async_trait::async_trait;
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{json, Value};

use drox_session::{search_session_transcript, transcript_path};
use drox_types::SessionId;

use crate::error::ToolError;
use crate::tool::Tool;
use crate::tool_context::ToolContext;

/// Arguments de `session_search`.
#[derive(Debug, Deserialize, JsonSchema)]
pub struct SessionSearchInput {
    /// Requête en langage naturel (souvent la question utilisateur ou des mots-clés).
    pub query: String,
    /// Nombre max de résultats (défaut 8).
    #[serde(default)]
    pub limit: Option<u32>,
}

/// Tool `session_search`.
pub struct SessionSearchTool;

#[async_trait]
impl Tool for SessionSearchTool {
    fn name(&self) -> &str {
        "session_search"
    }

    fn description(&self) -> &str {
        drox_prompts::SESSION_SEARCH_TOOL_DESCRIPTION
    }

    fn input_schema(&self) -> Value {
        serde_json::to_value(schemars::schema_for!(SessionSearchInput)).unwrap_or(Value::Null)
    }

    fn is_read_only(&self) -> bool {
        true
    }

    async fn execute(&self, ctx: &ToolContext, input: Value) -> Result<Value, ToolError> {
        let SessionSearchInput { query, limit } = serde_json::from_value(input).map_err(|e| {
            ToolError::invalid_args(format!(
                "session_search: invalid JSON ({e}). Expected: {{ \"query\": \"…\", \"limit\"?: N }}."
            ))
        })?;
        let query = query.trim();
        if query.is_empty() {
            return Err(ToolError::invalid_args("session_search: `query` cannot be empty."));
        }
        let Some(sid) = ctx.chat_session_id.as_deref() else {
            return Err(ToolError::invalid_args(
                "session_search: no active session id — send a message in this thread first.",
            ));
        };
        let session_id = SessionId::from_string(sid.to_string());
        let sessions_dir = ctx.workspace_root.join(".drox").join("sessions");
        let jsonl = transcript_path(&sessions_dir, &session_id);
        let cap = limit.unwrap_or(8).clamp(1, 20) as usize;
        let hits = search_session_transcript(&jsonl, query, cap)
            .await
            .map_err(|e| ToolError::invalid_args(format!("session_search: {e}")))?;
        Ok(json!({
            "query": query,
            "source": "this_session",
            "hitCount": hits.len(),
            "hits": hits,
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use camino::Utf8PathBuf;
    use serde_json::json;

    #[tokio::test]
    async fn rejects_empty_query() {
        let t = SessionSearchTool;
        let r = t
            .execute(
                &ToolContext::new(Utf8PathBuf::from("/tmp"), false),
                json!({ "query": "  " }),
            )
            .await;
        assert!(r.is_err());
    }
}
