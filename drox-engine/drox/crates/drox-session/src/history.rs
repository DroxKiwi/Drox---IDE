//! Archive append-only du transcript (`*.history.jsonl`) pour recherche
//! après compaction (la vue LLM `*.jsonl` peut être réécrite).

use camino::{Utf8Path, Utf8PathBuf};
use drox_types::{Content, Message, Role};
use serde::Serialize;

use crate::error::SessionError;
use crate::record::ChatMessageRecord;
use crate::transcript::read_transcript;

const SNIPPET_MAX: usize = 400;
const TEXT_SCORE_CAP: usize = 8_192;

/// Chemin `{id}.history.jsonl` à côté du JSONL de session.
#[must_use]
pub fn history_path_for_transcript(jsonl: &Utf8Path) -> Utf8PathBuf {
    let stem = jsonl.file_stem().unwrap_or("session");
    match jsonl.parent() {
        Some(parent) => parent.join(format!("{stem}.history.jsonl")),
        None => Utf8PathBuf::from(format!("{stem}.history.jsonl")),
    }
}

/// Si l’archive n’existe pas encore, copie le JSONL courant (sessions anciennes).
pub async fn seed_history_if_missing(jsonl: &Utf8Path) -> Result<(), SessionError> {
    let hist = history_path_for_transcript(jsonl);
    if tokio::fs::try_exists(hist.as_std_path()).await.unwrap_or(false) {
        return Ok(());
    }
    if !tokio::fs::try_exists(jsonl.as_std_path()).await.unwrap_or(false) {
        return Ok(());
    }
    if let Some(parent) = hist.parent() {
        tokio::fs::create_dir_all(parent.as_std_path()).await?;
    }
    tokio::fs::copy(jsonl.as_std_path(), hist.as_std_path()).await?;
    Ok(())
}

/// Ajoute une ligne à l’archive (indépendant de la réécriture du JSONL LLM).
pub async fn append_history_record(
    jsonl: &Utf8Path,
    record: &ChatMessageRecord,
) -> Result<(), SessionError> {
    let hist = history_path_for_transcript(jsonl);
    if let Some(parent) = hist.parent() {
        tokio::fs::create_dir_all(parent.as_std_path()).await?;
    }
    let mut line = serde_json::to_string(record)?;
    line.push('\n');
    use tokio::fs::OpenOptions;
    use tokio::io::AsyncWriteExt;
    let mut f = OpenOptions::new()
        .create(true)
        .append(true)
        .open(hist.as_std_path())
        .await?;
    f.write_all(line.as_bytes()).await?;
    f.flush().await?;
    Ok(())
}

/// Hit lexical dans le transcript persistant de **cette** session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TranscriptSearchHit {
    pub role: String,
    pub score: u32,
    pub snippet: String,
}

/// Recherche dans `*.history.jsonl` si présent, sinon le JSONL courant.
pub async fn search_session_transcript(
    jsonl: &Utf8Path,
    query: &str,
    limit: usize,
) -> Result<Vec<TranscriptSearchHit>, SessionError> {
    let terms: Vec<String> = query
        .split_whitespace()
        .map(|w| w.to_ascii_lowercase())
        .filter(|w| w.len() >= 2)
        .collect();
    if terms.is_empty() {
        return Ok(Vec::new());
    }
    let limit = limit.clamp(1, 20);
    let hist = history_path_for_transcript(jsonl);
    let path = if tokio::fs::try_exists(hist.as_std_path()).await.unwrap_or(false) {
        hist
    } else {
        jsonl.to_path_buf()
    };
    let messages = match read_transcript(&path).await {
        Ok(m) => m,
        Err(SessionError::NotFound(_)) => return Ok(Vec::new()),
        Err(e) => return Err(e),
    };
    let mut hits: Vec<TranscriptSearchHit> = Vec::new();
    for msg in messages {
        let text = message_search_text(&msg);
        if text.is_empty() {
            continue;
        }
        let lower = text.to_ascii_lowercase();
        let scored = if lower.len() > TEXT_SCORE_CAP {
            &lower[..floor_char_boundary(&lower, TEXT_SCORE_CAP)]
        } else {
            &lower
        };
        let mut score = 0u32;
        for term in &terms {
            if scored.contains(term.as_str()) {
                score = score.saturating_add(1);
            }
        }
        if score == 0 {
            continue;
        }
        hits.push(TranscriptSearchHit {
            role: role_label(msg.role).into(),
            score,
            snippet: snippet_around(&text, &terms[0]),
        });
    }
    hits.sort_by(|a, b| b.score.cmp(&a.score));
    hits.truncate(limit);
    Ok(hits)
}

fn role_label(role: Role) -> &'static str {
    match role {
        Role::System => "system",
        Role::User => "user",
        Role::Assistant => "assistant",
        Role::Tool => "tool",
    }
}

fn message_search_text(msg: &Message) -> String {
    Content::collapse_text(&msg.content)
}

fn snippet_around(text: &str, term: &str) -> String {
    let lower = text.to_ascii_lowercase();
    let idx = lower.find(term).unwrap_or(0);
    let start = floor_char_boundary(text, idx.saturating_sub(80));
    let end = ceil_char_boundary(text, (idx + term.len() + 240).min(text.len()));
    let mut s = text[start..end].trim().to_string();
    if s.len() > SNIPPET_MAX {
        s.truncate(floor_char_boundary(&s, SNIPPET_MAX));
    }
    s
}

fn floor_char_boundary(s: &str, mut i: usize) -> usize {
    if i >= s.len() {
        return s.len();
    }
    while i > 0 && !s.is_char_boundary(i) {
        i -= 1;
    }
    i
}

fn ceil_char_boundary(s: &str, mut i: usize) -> usize {
    if i >= s.len() {
        return s.len();
    }
    while i < s.len() && !s.is_char_boundary(i) {
        i += 1;
    }
    i
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::record::ChatMessageRecord;
    use crate::transcript::{write_transcript, JsonlTranscriptSink, TranscriptSink};
    use drox_types::Message;
    use tempfile::tempdir;

    #[tokio::test]
    async fn history_survives_jsonl_rewrite() {
        let dir = tempdir().unwrap();
        let jsonl = Utf8PathBuf::from_path_buf(dir.path().join("ses_x.jsonl")).unwrap();
        let sink = JsonlTranscriptSink::new(jsonl.clone());
        sink.append_record(&ChatMessageRecord::new(&Message::user(
            "on avait parlé du refresh token JWT",
        )))
        .await
        .unwrap();
        write_transcript(&jsonl, &[Message::user("checkpoint compact")])
            .await
            .unwrap();
        let hits = search_session_transcript(&jsonl, "refresh token", 5)
            .await
            .unwrap();
        assert_eq!(hits.len(), 1);
        assert!(hits[0].snippet.contains("refresh token"));
    }
}
