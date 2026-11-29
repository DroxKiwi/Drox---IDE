//! Tool `file_read` — lit un fichier texte sous le workspace (entier ou plage de lignes).

use async_trait::async_trait;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::fs::File;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::fs;

use crate::tool_context::ToolContext;
use crate::error::ToolError;
use crate::path_util::resolve_under_workspace;
use crate::tool::Tool;

/// Borne sur le nombre de lignes renvoyées (fenêtre par défaut et mode plage).
const MAX_RANGE_LINES: u32 = 2_000;
/// Même plafond qu'OpenCode et Pi : 50 Ko, ou 2 000 lignes, selon ce qui arrive avant.
const MAX_RANGE_OUTPUT_BYTES: usize = 50 * 1024;
/// Plusieurs chemins dans un seul appel. Au-delà, le modèle découpe.
const MAX_PATHS: usize = 8;

#[derive(Debug, Deserialize, JsonSchema)]
pub struct FileReadInput {
    /// Un chemin. Pour plusieurs fichiers, utiliser `paths` (max 8). Lecture seule, y compris hors workspace.
    #[serde(default)]
    pub path: Option<String>,
    /// Plusieurs chemins dans le même appel. Chaque fichier suit la fenêtre par défaut (pas de plage).
    #[serde(default)]
    pub paths: Vec<String>,
    /// Première ligne à inclure (**1-based**). Si renseignée, `end_line` doit l’être aussi.
    #[serde(default)]
    pub start_line: Option<u32>,
    /// Dernière ligne incluse (**1-based**), ≥ `start_line`. Fenêtre max. `MAX_RANGE_LINES` lignes.
    #[serde(default)]
    pub end_line: Option<u32>,
}

#[derive(Debug, Serialize)]
struct FileReadOutput {
    path: String,
    content: String,
    truncated: bool,
    size_bytes: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    start_line: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    end_line: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    lines_returned: Option<u32>,
    /// Prochaine ligne 1-based si le fichier continue après cette fenêtre.
    #[serde(skip_serializing_if = "Option::is_none")]
    next_start_line: Option<u32>,
}

pub struct FileReadTool;

#[async_trait]
impl Tool for FileReadTool {
    fn name(&self) -> &str {
        "file_read"
    }

    fn description(&self) -> &str {
        drox_prompts::FILE_READ_TOOL_DESCRIPTION
    }

    fn input_schema(&self) -> Value {
        serde_json::to_value(schemars::schema_for!(FileReadInput)).unwrap_or(Value::Null)
    }

    fn is_read_only(&self) -> bool {
        true
    }

    async fn execute(&self, ctx: &ToolContext, input: Value) -> Result<Value, ToolError> {
        let args: FileReadInput = serde_json::from_value(input)?;
        let mut requested: Vec<String> = Vec::new();
        if let Some(path) = args.path.as_ref().map(|p| p.trim()).filter(|p| !p.is_empty()) {
            requested.push(path.to_string());
        }
        for path in &args.paths {
            let trimmed = path.trim();
            if !trimmed.is_empty() && !requested.iter().any(|p| p == trimmed) {
                requested.push(trimmed.to_string());
            }
        }
        if requested.is_empty() {
            return Err(ToolError::invalid_args(
                "file_read: fournir `path` ou `paths`.",
            ));
        }
        if requested.len() > MAX_PATHS {
            return Err(ToolError::invalid_args(format!(
                "file_read: {MAX_PATHS} chemins maximum par appel.",
            )));
        }
        if requested.len() > 1 && (args.start_line.is_some() || args.end_line.is_some()) {
            return Err(ToolError::invalid_args(
                "file_read: `start_line` / `end_line` seulement pour un seul chemin.",
            ));
        }
        if requested.len() == 1 {
            return read_one(ctx, &requested[0], args.start_line, args.end_line).await;
        }
        let mut files = Vec::with_capacity(requested.len());
        for path in &requested {
            match read_one(ctx, path, None, None).await {
                Ok(value) => files.push(value),
                Err(err) => files.push(serde_json::json!({
                    "path": path,
                    "error": err.to_string(),
                })),
            }
        }
        Ok(serde_json::json!({ "files": files }))
    }
}

async fn read_one(
    ctx: &ToolContext,
    path: &str,
    start_line: Option<u32>,
    end_line: Option<u32>,
) -> Result<Value, ToolError> {
    let resolved = resolve_under_workspace(&ctx.effective_workspace(), path, true)?;
    ctx.deny_if_drox_ignored(&resolved)?;
    let meta = fs::metadata(&resolved)
        .await
        .map_err(|e| ToolError::io(resolved.clone(), e))?;
    if !meta.is_file() {
        return Err(ToolError::invalid_args(format!(
            "not a regular file: {resolved}",
        )));
    }
    let len = meta.len();
    if let Some(media_type) = crate::media::media_type_for_path(resolved.as_str()) {
        return Ok(crate::media::media_fiche(&resolved, len, media_type));
    }

    match (start_line, end_line) {
        (None, None) => read_default_window(&resolved, len).await,
        (Some(start), Some(end)) => {
            if start == 0 {
                return Err(ToolError::invalid_args(
                    "file_read: `start_line` doit être ≥ 1 (numérotation 1-based).",
                ));
            }
            if end < start {
                return Err(ToolError::invalid_args(
                    "file_read: `end_line` doit être ≥ `start_line`.",
                ));
            }
            let n_lines = end - start + 1;
            if n_lines > MAX_RANGE_LINES {
                return Err(ToolError::invalid_args(format!(
                    "file_read: fenêtre trop large ({n_lines} lignes, max {MAX_RANGE_LINES}). \
                     Réduis la plage ou découpe en plusieurs appels.",
                )));
            }
            read_line_range(&resolved, len, start, end).await
        }
        _ => Err(ToolError::invalid_args(
            "file_read: fournir **les deux** `start_line` et `end_line`, ou aucun des deux.",
        )),
    }
}

/// Sans plage : les `MAX_RANGE_LINES` premières lignes, numérotées `N|texte`.
async fn read_default_window(resolved: &camino::Utf8Path, len: u64) -> Result<Value, ToolError> {
    let file = File::open(resolved.as_std_path())
        .await
        .map_err(|e| ToolError::io(resolved.to_owned(), e))?;
    let reader = BufReader::new(file);
    let mut lines = reader.lines();

    let mut current: u32 = 0;
    let mut out = String::new();
    let mut truncated = false;
    let mut count_returned: u32 = 0;
    let mut next_start_line = None;

    while let Some(line) = lines
        .next_line()
        .await
        .map_err(|e| ToolError::io(resolved.to_owned(), e))?
    {
        current += 1;
        if count_returned >= MAX_RANGE_LINES {
            truncated = true;
            next_start_line = Some(current);
            break;
        }
        let addition = format!("{current}|{line}\n");
        if out.len() + addition.len() > MAX_RANGE_OUTPUT_BYTES {
            truncated = true;
            next_start_line = Some(current);
            break;
        }
        out.push_str(&addition);
        count_returned += 1;
    }

    let out = FileReadOutput {
        path: resolved.to_string(),
        content: out,
        truncated,
        size_bytes: len,
        start_line: (count_returned > 0).then_some(1),
        end_line: (count_returned > 0).then_some(count_returned),
        lines_returned: Some(count_returned),
        next_start_line,
    };
    Ok(serde_json::to_value(out)?)
}

async fn read_line_range(
    resolved: &camino::Utf8Path,
    len: u64,
    start: u32,
    end: u32,
) -> Result<Value, ToolError> {
    let file = File::open(resolved.as_std_path())
        .await
        .map_err(|e| ToolError::io(resolved.to_owned(), e))?;
    let reader = BufReader::new(file);
    let mut lines = reader.lines();

    let mut current: u32 = 0;
    let mut out = String::new();
    let mut truncated = false;
    let mut count_returned: u32 = 0;
    let mut last_included: Option<u32> = None;
    let mut next_start_line = None;

    while let Some(line) = lines
        .next_line()
        .await
        .map_err(|e| ToolError::io(resolved.to_owned(), e))?
    {
        current += 1;
        if current < start {
            continue;
        }
        if current > end {
            next_start_line = Some(current);
            break;
        }
        if count_returned >= MAX_RANGE_LINES {
            truncated = true;
            next_start_line = Some(current);
            break;
        }
        let addition = format!("{current}|{line}\n");
        if out.len() + addition.len() > MAX_RANGE_OUTPUT_BYTES {
            truncated = true;
            next_start_line = Some(current);
            break;
        }
        out.push_str(&addition);
        count_returned += 1;
        last_included = Some(current);
    }

    if current < start {
        return Err(ToolError::invalid_args(format!(
            "file_read: `start_line` ({start}) dépasse la fin du fichier ({current} lignes).",
        )));
    }

    let out = FileReadOutput {
        path: resolved.to_string(),
        content: out,
        truncated,
        size_bytes: len,
        start_line: Some(start),
        end_line: last_included,
        lines_returned: Some(count_returned),
        next_start_line,
    };
    Ok(serde_json::to_value(out)?)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::registry::ToolRegistry;

    #[tokio::test]
    async fn reads_utf8_file() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        let p = root.join("hello.txt");
        tokio::fs::write(&p, "world").await.unwrap();
        let ctx = ToolContext::new(root.clone(), false);
        let reg = ToolRegistry::with_simple_tools();
        let out = reg
            .execute_named("file_read", &ctx, json!({ "path": "hello.txt" }))
            .await
            .unwrap();
        assert_eq!(out["content"], "1|world\n");
        assert_eq!(out["truncated"], false);
        assert_eq!(out["start_line"], 1);
        assert_eq!(out["end_line"], 1);
        assert!(out.get("next_start_line").is_none());
    }

    #[tokio::test]
    async fn reads_line_range() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        let body = "L1\nL2\nL3\nL4\n";
        tokio::fs::write(root.join("x.txt"), body).await.unwrap();
        let ctx = ToolContext::new(root.clone(), false);
        let reg = ToolRegistry::with_simple_tools();
        let out = reg
            .execute_named(
                "file_read",
                &ctx,
                json!({ "path": "x.txt", "start_line": 2, "end_line": 3 }),
            )
            .await
            .unwrap();
        assert_eq!(out["content"], "2|L2\n3|L3\n");
        assert_eq!(out["start_line"], 2);
        assert_eq!(out["end_line"], 3);
        assert_eq!(out["lines_returned"], 2);
        assert_eq!(out["truncated"], false);
        assert_eq!(out["next_start_line"], 4);
        let tail = reg
            .execute_named(
                "file_read",
                &ctx,
                json!({ "path": "x.txt", "start_line": 3, "end_line": 4 }),
            )
            .await
            .unwrap();
        assert_eq!(tail["content"], "3|L3\n4|L4\n");
        assert_eq!(tail["truncated"], false);
        assert!(tail.get("next_start_line").is_none());
    }

    #[tokio::test]
    async fn rejects_partial_range_args() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        tokio::fs::write(root.join("a.txt"), "x\n").await.unwrap();
        let ctx = ToolContext::new(root, false);
        let reg = ToolRegistry::with_simple_tools();
        let err = reg
            .execute_named(
                "file_read",
                &ctx,
                json!({ "path": "a.txt", "start_line": 1 }),
            )
            .await
            .unwrap_err();
        assert!(matches!(err, ToolError::InvalidArgs(_)), "{err:?}");
    }

    #[tokio::test]
    async fn droxignore_blocks_file_read() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        tokio::fs::write(root.join(".env"), "SECRET=1").await.unwrap();
        let ignore = drox_session::DroxIgnoreMatcher::load_or_create(root.clone())
            .await
            .unwrap();
        let ctx = ToolContext::new(root, false).with_drox_ignore(ignore);
        let reg = ToolRegistry::with_simple_tools();
        let err = reg
            .execute_named("file_read", &ctx, json!({ "path": ".env" }))
            .await
            .unwrap_err();
        assert!(matches!(err, ToolError::DroxIgnore { .. }), "{err:?}");
    }

    #[tokio::test]
    async fn rejects_start_beyond_eof() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        tokio::fs::write(root.join("b.txt"), "one\n").await.unwrap();
        let ctx = ToolContext::new(root, false);
        let reg = ToolRegistry::with_simple_tools();
        let err = reg
            .execute_named(
                "file_read",
                &ctx,
                json!({ "path": "b.txt", "start_line": 5, "end_line": 10 }),
            )
            .await
            .unwrap_err();
        assert!(matches!(err, ToolError::InvalidArgs(_)), "{err:?}");
    }

    /// P1 — lecture hors workspace sans toggle `allow_outside` (read-only always).
    #[tokio::test]
    async fn reads_absolute_path_outside_workspace() {
        let ws = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(ws.path().to_path_buf()).unwrap();
        let external = camino::Utf8PathBuf::from_path_buf(outside.path().to_path_buf()).unwrap();
        let external_file = external.join("external.md");
        tokio::fs::write(&external_file, "from outside").await.unwrap();
        let ctx = ToolContext::new(root, false); // allow_outside_workspace = false
        let reg = ToolRegistry::with_simple_tools();
        let out = reg
            .execute_named(
                "file_read",
                &ctx,
                json!({ "path": external_file.as_str() }),
            )
            .await
            .unwrap();
        assert_eq!(out["content"], "1|from outside\n");
    }

    #[tokio::test]
    async fn media_file_returns_a_fiche_without_the_body() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        let bytes = b"GIF89a\0\0\0\0binary-body-should-not-appear";
        tokio::fs::write(root.join("clip.gif"), bytes).await.unwrap();
        tokio::fs::write(root.join("icon.svg"), "<svg>mark</svg>").await.unwrap();
        let ctx = ToolContext::new(root.clone(), false);
        let reg = ToolRegistry::with_simple_tools();
        let gif = reg
            .execute_named("file_read", &ctx, json!({ "path": "clip.gif" }))
            .await
            .unwrap();
        assert_eq!(gif["name"], "clip.gif");
        assert_eq!(gif["media_type"], "image/gif");
        assert_eq!(gif["size_bytes"], bytes.len() as u64);
        assert_eq!(gif["body_inlined"], false);
        assert!(gif.get("content").is_none());
        let rendered = gif.to_string();
        assert!(!rendered.contains("binary-body-should-not-appear"));

        let svg = reg
            .execute_named("file_read", &ctx, json!({ "path": "icon.svg" }))
            .await
            .unwrap();
        assert_eq!(svg["content"], "1|<svg>mark</svg>\n");
    }

    #[tokio::test]
    async fn default_window_stops_after_2000_lines() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        let body = (1..=2_001).map(|n| format!("L{n}")).collect::<Vec<_>>().join("\n");
        tokio::fs::write(root.join("long.txt"), body).await.unwrap();
        let ctx = ToolContext::new(root, false);
        let reg = ToolRegistry::with_simple_tools();
        let out = reg
            .execute_named("file_read", &ctx, json!({ "path": "long.txt" }))
            .await
            .unwrap();
        assert_eq!(out["truncated"], true);
        assert_eq!(out["lines_returned"], 2_000);
        assert_eq!(out["start_line"], 1);
        assert_eq!(out["end_line"], 2_000);
        assert_eq!(out["next_start_line"], 2_001);
        let content = out["content"].as_str().unwrap();
        assert!(content.starts_with("1|L1\n"));
        assert!(content.contains("\n2000|L2000\n"));
        assert!(!content.contains("2001|"));
    }

    #[tokio::test]
    async fn reads_several_paths_in_one_call() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        tokio::fs::write(root.join("a.txt"), "alpha").await.unwrap();
        tokio::fs::write(root.join("b.txt"), "beta").await.unwrap();
        let ctx = ToolContext::new(root, false);
        let reg = ToolRegistry::with_simple_tools();
        let out = reg
            .execute_named(
                "file_read",
                &ctx,
                json!({ "paths": ["a.txt", "missing.txt", "b.txt"] }),
            )
            .await
            .unwrap();
        let files = out["files"].as_array().unwrap();
        assert_eq!(files.len(), 3);
        assert_eq!(files[0]["content"], "1|alpha\n");
        assert!(files[1]["error"].as_str().unwrap().contains("missing.txt"));
        assert_eq!(files[2]["content"], "1|beta\n");
    }
}
