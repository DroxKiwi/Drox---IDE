//! Tool `file_edit` — édition structurée par couples (`old_string`, `new_string`).
//!
//! Mode `apply` : applique et écrit sur disque.
//! Mode `propose` : retourne le nouveau contenu + diff unifié.
//!
//! Contraintes appliquées (alignées sur l'outil de l'agent TS d'origine) :
//! - `old_string` doit apparaître **exactement une fois** sauf si
//!   `replace_all = true`.
//! - `old_string` et `new_string` doivent différer.
//! - Le fichier doit exister.

use async_trait::async_trait;
use camino::{Utf8Path, Utf8PathBuf};
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::fs;

use crate::tool_context::ToolContext;
use crate::error::ToolError;
use crate::path_util::resolve_under_workspace;
use crate::tool::Tool;

const MAX_FILE_SIZE: u64 = 512 * 1024;

#[derive(Debug, Deserialize, JsonSchema)]
pub struct FileEditInput {
    /// Chemin (relatif au workspace) du fichier à modifier.
    #[serde(alias = "file_path")]
    pub path: String,
    /// Liste séquentielle d'éditions ; chaque édition s'applique au texte
    /// résultant de la précédente.
    pub edits: Vec<EditOp>,
}

#[derive(Debug, Deserialize, JsonSchema, Clone)]
pub struct EditOp {
    /// Texte exact à remplacer (doit être unique sauf si `replace_all`).
    #[serde(alias = "old", alias = "oldString")]
    pub old_string: String,
    /// Texte de remplacement.
    #[serde(alias = "new", alias = "newString")]
    pub new_string: String,
    /// Si `true`, remplace toutes les occurrences sans contrainte d'unicité.
    #[serde(default)]
    pub replace_all: bool,
}

pub struct FileEditTool;

/// Produit un diff unifié pour une proposition `file_edit` (lecture disque sync).
pub fn preview_file_edit_diff(workspace: &Utf8Path, input: &Value) -> Result<String, ToolError> {
    let args: FileEditInput = serde_json::from_value(input.clone())?;
    if args.edits.is_empty() {
        return Err(ToolError::invalid_args("edits must not be empty"));
    }

    let resolved = resolve_under_workspace(workspace, &args.path, false)?;
    let meta = std::fs::metadata(&resolved).map_err(|e| ToolError::io(resolved.clone(), e))?;
    if !meta.is_file() {
        return Err(ToolError::invalid_args(format!(
            "not a regular file: {resolved}"
        )));
    }
    if meta.len() > MAX_FILE_SIZE {
        return Err(ToolError::edit_failed(format!(
            "file too large ({} bytes > {} bytes limit)",
            meta.len(),
            MAX_FILE_SIZE
        )));
    }

    let bytes = std::fs::read(&resolved).map_err(|e| ToolError::io(resolved.clone(), e))?;
    let original = String::from_utf8_lossy(&bytes).into_owned();
    let updated = apply_edits(&original, &args.edits)?;
    if updated == original {
        return Err(ToolError::edit_failed("edits produced no change"));
    }
    Ok(unified_diff(&resolved, &original, &updated))
}

#[async_trait]
impl Tool for FileEditTool {
    fn name(&self) -> &str {
        "file_edit"
    }

    fn description(&self) -> &str {
        drox_prompts::FILE_EDIT_TOOL_DESCRIPTION
    }

    fn input_schema(&self) -> Value {
        serde_json::to_value(schemars::schema_for!(FileEditInput)).unwrap_or(Value::Null)
    }

    async fn execute(&self, ctx: &ToolContext, input: Value) -> Result<Value, ToolError> {
        let args: FileEditInput = serde_json::from_value(input)?;
        if args.edits.is_empty() {
            return Err(ToolError::invalid_args("edits must not be empty"));
        }

        let resolved = resolve_under_workspace(
            &ctx.effective_workspace(),
            &args.path,
            ctx.allow_outside_workspace_write,
        )?;
        let meta = fs::metadata(&resolved)
            .await
            .map_err(|e| ToolError::io(resolved.clone(), e))?;
        if !meta.is_file() {
            return Err(ToolError::invalid_args(format!(
                "not a regular file: {resolved}"
            )));
        }
        if meta.len() > MAX_FILE_SIZE {
            return Err(ToolError::edit_failed(format!(
                "file too large ({} bytes > {} bytes limit)",
                meta.len(),
                MAX_FILE_SIZE
            )));
        }

        let bytes = fs::read(&resolved)
            .await
            .map_err(|e| ToolError::io(resolved.clone(), e))?;
        let original = String::from_utf8_lossy(&bytes).into_owned();
        let updated = apply_edits(&original, &args.edits)?;

        if updated == original {
            return Err(ToolError::edit_failed(
                "edits produced no change".to_string(),
            ));
        }

        let diff = unified_diff(&resolved, &original, &updated);

        if ctx.plan_mode {
            return Err(ToolError::plan_violation("file_edit"));
        }

        if ctx.apply_fs_writes {
            fs::write(&resolved, updated.as_bytes())
                .await
                .map_err(|e| ToolError::io(resolved.clone(), e))?;
            Ok(json!({
                "applied": true,
                "path": resolved.as_str(),
                "edits_applied": args.edits.len(),
                "diff": diff,
                "before_content": original,
            }))
        } else {
            Ok(json!({
                "applied": false,
                "proposed": true,
                "path": resolved.as_str(),
                "new_content": updated,
                "diff": diff,
            }))
        }
    }
}

/// Applique les éditions séquentiellement. Erreur si une `old_string` est
/// introuvable ou ambiguë.
///
/// Exposé au module `notebook_edit` pour réutiliser la même sémantique.
pub(super) fn apply_edits(original: &str, edits: &[EditOp]) -> Result<String, ToolError> {
    let mut current = original.to_string();
    for (idx, edit) in edits.iter().enumerate() {
        if edit.old_string == edit.new_string {
            return Err(ToolError::edit_failed(format!(
                "edit #{idx}: old_string == new_string"
            )));
        }
        if edit.old_string.is_empty() {
            return Err(ToolError::edit_failed(format!(
                "edit #{idx}: old_string is empty"
            )));
        }
        if edit.replace_all {
            if current.contains(&edit.old_string) {
                current = current.replace(&edit.old_string, &edit.new_string);
            } else {
                current = fuzzy_replace(&current, &edit.old_string, &edit.new_string, true, idx)?;
            }
        } else {
            let count = current.matches(&edit.old_string).count();
            match count {
                0 => {
                    current = fuzzy_replace(&current, &edit.old_string, &edit.new_string, false, idx)?;
                }
                1 => {
                    current = current.replacen(&edit.old_string, &edit.new_string, 1);
                }
                n => {
                    return Err(ToolError::edit_failed(format!(
                        "edit #{idx}: old_string found {n} times (need unique or replace_all=true)"
                    )));
                }
            }
        }
    }
    Ok(current)
}

/// Remplace quand l'extrait exact est absent, après avoir aligné les fins de ligne,
/// les espaces en fin de ligne, les guillemets et les tirets. Les octets hors du
/// passage trouvé restent ceux du fichier.
fn fuzzy_replace(
    current: &str,
    old: &str,
    new: &str,
    replace_all: bool,
    idx: usize,
) -> Result<String, ToolError> {
    let (hay, bounds) = fuzzy_view(current);
    let (needle, _) = fuzzy_view(old);
    if needle.is_empty() {
        return Err(ToolError::edit_failed(format!(
            "edit #{idx}: old_string not found"
        )));
    }
    let mut hits = Vec::new();
    let mut from = 0;
    while let Some(pos) = hay[from..].find(&needle) {
        hits.push(from + pos);
        from += pos + needle.len();
    }
    if hits.is_empty() {
        return Err(ToolError::edit_failed(format!(
            "edit #{idx}: old_string not found"
        )));
    }
    if !replace_all && hits.len() != 1 {
        let n = hits.len();
        return Err(ToolError::edit_failed(format!(
            "edit #{idx}: old_string found {n} times (need unique or replace_all=true)"
        )));
    }
    let mut spans: Vec<(usize, usize)> = hits
        .into_iter()
        .map(|at| {
            let start = bounds[at];
            let end = bounds[at + needle.len()];
            (start, end)
        })
        .collect();
    spans.sort_by_key(|span| span.0);
    let mut out = current.to_string();
    for (start, end) in spans.into_iter().rev() {
        if start > end || end > out.len() {
            return Err(ToolError::edit_failed(format!(
                "edit #{idx}: old_string not found"
            )));
        }
        out.replace_range(start..end, new);
    }
    Ok(out)
}

/// Vue normalisée et, pour chaque octet de cette vue, l'index d'origine juste après.
fn fuzzy_view(src: &str) -> (String, Vec<usize>) {
    let bytes = src.as_bytes();
    let mut i = 0;
    let mut out = String::new();
    let mut bounds = vec![0usize];
    while i < bytes.len() {
        if bytes[i] == b'\r' && i + 1 < bytes.len() && bytes[i + 1] == b'\n' {
            out.push('\n');
            i += 2;
            bounds.push(i);
            continue;
        }
        if bytes[i] == b' ' || bytes[i] == b'\t' {
            let mut j = i;
            while j < bytes.len() && (bytes[j] == b' ' || bytes[j] == b'\t') {
                j += 1;
            }
            let at_eol = j == bytes.len() || bytes[j] == b'\n' || bytes[j] == b'\r';
            if at_eol {
                i = j;
                continue;
            }
        }
        let ch = src[i..].chars().next().unwrap_or('\u{FFFD}');
        let next = i + ch.len_utf8();
        match map_fuzzy_char(ch) {
            Some(mapped) => {
                out.push_str(mapped);
                i = next;
                for _ in 0..mapped.len() {
                    bounds.push(i);
                }
            }
            None => {
                out.push(ch);
                i = next;
                for _ in 0..ch.len_utf8() {
                    bounds.push(i);
                }
            }
        }
    }
    (out, bounds)
}

fn map_fuzzy_char(ch: char) -> Option<&'static str> {
    Some(match ch {
        '\u{2018}' | '\u{2019}' | '\u{201A}' | '\u{201B}' => "'",
        '\u{201C}' | '\u{201D}' | '\u{201E}' | '\u{201F}' => "\"",
        '\u{2010}' | '\u{2011}' | '\u{2012}' | '\u{2013}' | '\u{2014}' | '\u{2015}' | '\u{2212}' => "-",
        '\u{00A0}' | '\u{2002}' | '\u{2003}' | '\u{2004}' | '\u{2005}' | '\u{2006}' | '\u{2007}'
        | '\u{2008}' | '\u{2009}' | '\u{200A}' | '\u{202F}' | '\u{205F}' | '\u{3000}' => " ",
        _ => return None,
    })
}
fn unified_diff(path: &Utf8PathBuf, before: &str, after: &str) -> String {
    crate::diff_util::unified_line_diff(path.as_str(), before, after)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::registry::ToolRegistry;

    fn make_ctx(root: &camino::Utf8Path, apply: bool, plan: bool) -> ToolContext {
        ToolContext::new(root.to_owned(), apply).with_plan_mode(plan)
    }

    async fn write_file(root: &camino::Utf8Path, name: &str, content: &str) {
        let path = root.join(name);
        if let Some(parent) = path.parent() {
            tokio::fs::create_dir_all(parent).await.unwrap();
        }
        tokio::fs::write(&path, content).await.unwrap();
    }

    #[tokio::test]
    async fn edit_accepts_old_new_aliases() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        write_file(&root, "alias.txt", "one two\n").await;
        let ctx = make_ctx(&root, true, false);
        let reg = ToolRegistry::with_simple_tools();
        let out = reg
            .execute_named(
                "file_edit",
                &ctx,
                json!({
                    "file_path": "alias.txt",
                    "edits": [{ "old": "two", "new": "deux" }],
                }),
            )
            .await
            .unwrap();
        assert_eq!(out["applied"], true);
        let after = tokio::fs::read_to_string(root.join("alias.txt")).await.unwrap();
        assert_eq!(after, "one deux\n");
    }

    #[tokio::test]
    async fn unique_replace_applies() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        write_file(&root, "a.txt", "hello world\n").await;
        let ctx = make_ctx(&root, true, false);
        let reg = ToolRegistry::with_simple_tools();
        let out = reg
            .execute_named(
                "file_edit",
                &ctx,
                json!({
                    "path": "a.txt",
                    "edits": [{ "old_string": "world", "new_string": "drox" }],
                }),
            )
            .await
            .unwrap();
        assert_eq!(out["applied"], true);
        let after = tokio::fs::read_to_string(root.join("a.txt")).await.unwrap();
        assert_eq!(after, "hello drox\n");
        assert!(out["diff"].as_str().unwrap().contains("-hello world"));
    }

    #[tokio::test]
    async fn propose_mode_does_not_write() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        write_file(&root, "b.txt", "alpha beta\n").await;
        let ctx = make_ctx(&root, false, false);
        let reg = ToolRegistry::with_simple_tools();
        let out = reg
            .execute_named(
                "file_edit",
                &ctx,
                json!({
                    "path": "b.txt",
                    "edits": [{ "old_string": "beta", "new_string": "gamma" }],
                }),
            )
            .await
            .unwrap();
        assert_eq!(out["applied"], false);
        assert_eq!(out["proposed"], true);
        let on_disk = tokio::fs::read_to_string(root.join("b.txt")).await.unwrap();
        assert_eq!(on_disk, "alpha beta\n");
    }

    #[tokio::test]
    async fn duplicate_old_string_rejected() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        write_file(&root, "c.txt", "x\nx\n").await;
        let ctx = make_ctx(&root, true, false);
        let reg = ToolRegistry::with_simple_tools();
        let err = reg
            .execute_named(
                "file_edit",
                &ctx,
                json!({
                    "path": "c.txt",
                    "edits": [{ "old_string": "x", "new_string": "y" }],
                }),
            )
            .await
            .unwrap_err();
        assert!(matches!(err, ToolError::EditFailed(_)));
    }

    #[tokio::test]
    async fn replace_all_works() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        write_file(&root, "d.txt", "ab\nab\n").await;
        let ctx = make_ctx(&root, true, false);
        let reg = ToolRegistry::with_simple_tools();
        let out = reg
            .execute_named(
                "file_edit",
                &ctx,
                json!({
                    "path": "d.txt",
                    "edits": [{ "old_string": "ab", "new_string": "Z", "replace_all": true }],
                }),
            )
            .await
            .unwrap();
        assert_eq!(out["applied"], true);
        let after = tokio::fs::read_to_string(root.join("d.txt")).await.unwrap();
        assert_eq!(after, "Z\nZ\n");
    }

    #[tokio::test]
    async fn plan_mode_blocks_edit() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        write_file(&root, "e.txt", "foo\n").await;
        let ctx = make_ctx(&root, true, true);
        let reg = ToolRegistry::with_simple_tools();
        let err = reg
            .execute_named(
                "file_edit",
                &ctx,
                json!({
                    "path": "e.txt",
                    "edits": [{ "old_string": "foo", "new_string": "bar" }],
                }),
            )
            .await
            .unwrap_err();
        assert!(matches!(err, ToolError::PlanModeViolation(_)));
    }

    #[test]
    fn preview_diff_shows_changes() {
        let tmp = tempfile::tempdir().unwrap();
        let root = camino::Utf8PathBuf::from_path_buf(tmp.path().to_path_buf()).unwrap();
        std::fs::write(root.join("p.txt"), "alpha\nbeta\n").unwrap();
        let diff = preview_file_edit_diff(
            &root,
            &json!({
                "path": "p.txt",
                "edits": [{ "old_string": "beta", "new_string": "gamma" }],
            }),
        )
        .unwrap();
        assert!(diff.contains("-beta"));
        assert!(diff.contains("+gamma"));
    }

    #[test]
    fn crlf_and_trailing_space_still_match() {
        let updated = apply_edits("a\r\nhello \r\nb\r\n", &[EditOp {
            old_string: "hello\n".to_string(),
            new_string: "world\n".to_string(),
            replace_all: false,
        }])
        .unwrap();
        assert_eq!(updated, "a\r\nworld\nb\r\n");
    }
}
