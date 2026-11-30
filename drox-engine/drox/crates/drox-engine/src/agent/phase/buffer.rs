//! Buffer ligne pour retirer les marqueurs de phase du flux texte.

use crate::event::Phase;

use super::markers::{legacy_removed_phase_marker_line, parse_phase_marker};

/// Buffer pour extraire les marqueurs `[phase: ...]` d'un stream texte
/// fragmenté, sans attendre la fin de ligne pour la prose.
///
/// Les marqueurs occupent une ligne entière. On ne retient le reliquat
/// que s'il peut encore devenir `[phase: …]` ; le reste est émis tout de
/// suite (même fluidité que le thinking natif).
pub(crate) struct PhaseLineBuffer {
    pending: String,
}

impl PhaseLineBuffer {
    pub(crate) const fn new() -> Self {
        Self {
            pending: String::new(),
        }
    }

    /// Consomme un fragment : lignes closes, puis reliquat s'il n'est pas
    /// un préfixe de marqueur de phase.
    pub(crate) fn push_chunk<TextSink, PhaseSink>(
        &mut self,
        delta: &str,
        mut on_text: TextSink,
        mut on_phase: PhaseSink,
    ) where
        TextSink: FnMut(String),
        PhaseSink: FnMut(Phase),
    {
        self.pending.push_str(delta);
        while let Some(idx) = self.pending.find('\n') {
            let line: String = self.pending.drain(..=idx).collect();
            // `line` se termine par `\n` ; on parse la ligne SANS ce
            // séparateur pour reconnaître le marqueur.
            let body = line.trim_end_matches('\n');
            if legacy_removed_phase_marker_line(body) {
                continue;
            }
            if let Some(phase) = parse_phase_marker(body) {
                on_phase(phase);
            } else {
                on_text(line);
            }
        }
        if !self.pending.is_empty() && !looks_like_incomplete_phase_marker(&self.pending) {
            on_text(std::mem::take(&mut self.pending));
        }
    }

    /// À appeler en fin de stream : flush le reliquat. Si c'est exactement
    /// un marqueur (sans `\n` final), on l'interprète aussi.
    pub(crate) fn finish<TextSink, PhaseSink>(self, mut on_text: TextSink, mut on_phase: PhaseSink)
    where
        TextSink: FnMut(String),
        PhaseSink: FnMut(Phase),
    {
        if self.pending.is_empty() {
            return;
        }
        if legacy_removed_phase_marker_line(self.pending.trim()) {
            return;
        }
        if let Some(phase) = parse_phase_marker(&self.pending) {
            on_phase(phase);
        } else {
            on_text(self.pending);
        }
    }
}

/// `true` si `line` (sans `\n`) peut encore se terminer en marqueur `[phase: …]`.
fn looks_like_incomplete_phase_marker(line: &str) -> bool {
    let trimmed = line.trim_start();
    if trimmed.is_empty() {
        return false;
    }
    if parse_phase_marker(trimmed).is_some() || legacy_removed_phase_marker_line(trimmed) {
        return true;
    }
    if !trimmed.starts_with('[') {
        return false;
    }
    let inner = trimmed[1..].trim_start().to_ascii_lowercase();
    if inner.is_empty() {
        return true;
    }
    if "phase".starts_with(&inner) {
        return true;
    }
    if let Some(after) = inner.strip_prefix("phase") {
        return after.trim_start().is_empty() || after.trim_start().starts_with(':');
    }
    false
}

