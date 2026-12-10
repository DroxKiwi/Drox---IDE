//! Nudges et snip avant l'appel LLM.

#![allow(unused_imports)]
#![allow(clippy::too_many_lines)]

use super::super::Agent;
use super::Turn;
use super::helpers::{bash_stopped_if_requested, history_probe_snapshot, tool_apply_failed};
use super::state::DriveState;

use std::collections::{HashMap, VecDeque};

use drox_hooks::{PostHookOutcome, PreHookOutcome, ToolHookContext};
use drox_tools::ToolError;
use drox_types::{Content, Message, Role, StopReason, ToolUseId, Usage};
use futures::{StreamExt, stream};
use serde_json::Value;
use tokio::sync::mpsc;
use tracing::debug;

use crate::error::EngineError;
use crate::event::{AgentEvent, HistoryProbeEntry, Phase};
use crate::memory::MemoryTracker;
use crate::tool_orchestration::{ToolCallBatch, partition_tool_calls, serial_tool_call_batches};
use crate::tool_progress::ToolProgressBridge;

use super::super::super::consume_llm_stream::{consume_stream, push_assistant_message};
use super::super::super::context_load::{
    ContextLoadSnapshot, score as score_context_load, should_inject as should_inject_context_load,
    snapshot_from_glob_value,
};
use super::super::super::dispatch::{
    build_tool_specs, format_tool_result_for_llm_with_profile, mirror_workspace_map_from_tool,
    push_tool_error_tracked,
};
use super::super::super::gates::{
    counts_as_mutating_for_step_tracking, plan_write_gate_satisfied, record_counts_as_code_mutation,
};
use super::super::super::loop_close::{
    ENGINE_CLOSURE_EMPTY_REPLY, ENGINE_CLOSURE_TEXTUAL_TOOL_REPLY, emit_engine_closure,
    emit_synthetic_done,
};
use super::super::super::loop_detect::{LoopDecision, LoopDetector, PendingToolCall};
use super::super::super::nudges::{
    DOC_INGESTION_EXPLORE_ANNEX, DONE_ONLY_NUDGE_PROMPT, EXPLORE_ARTIFACT_READ_FAIL_NUDGE,
    EXPLORE_COVERED_REREAD_NUDGE, EXPLORE_RESCUE_PARENT_READ_NUDGE,
    INTENT_ONLY_WRITE_EXAMPLE_NUDGE_PROMPT, INTENT_ONLY_WRITE_MAX_NUDGES,
    INTENT_ONLY_WRITE_NUDGE_PROMPT, EMPTY_TURN_NUDGE,
    FINAL_ANSWER_PROMPT, SOFT_CLOSE_CHECK_NUDGE, TEXTUAL_TOOL_NUDGE,
    TEXTUAL_TOOL_TOOLS_OFF_NUDGE, LOOP_DETECTED_NUDGE_PROMPT, LOOP_FORCE_CONCLUDE_PROMPT,
    LOOP_TOOL_FAMILY_NUDGE_PROMPT, MAX_CONSECUTIVE_ASK_USER_QUESTION_FAILURES,
    MICRO_ACT_WRITE_NUDGE, MISSING_ANSWERING_PROMPT, NUDGE_PROMPT,
    PARENT_HEAVY_READ_NUDGE_THRESHOLD, PARENT_HEAVY_READ_PREFIX, POST_ASK_ACTING_NUDGE,
    POST_EXPLORE_STALL_ACT_NUDGE, POST_EXPLORE_STALL_READ_THRESHOLD, POST_MERGE_CLOSURE_NUDGE,
    ROTATING_FILE_READ_NUDGE,
    ROTATING_FILE_READ_REINJECT_EVERY, STEP_WITHOUT_EXPLORE_NUDGE_THRESHOLD, WORK_PLAN_FRAME_NUDGE,
    WORK_WITHOUT_PLAN_NUDGE, WORK_WITHOUT_PLAN_NUDGE_THRESHOLD, WORK_WITHOUT_PLAN_PREFIX,
    ask_user_question_loop_nudge, context_load_nudge, drop_stale_step_explore_reminders,
    drop_step_by_step_heads_up, drop_system_with_prefix, explore_incomplete_nudge,
    reply_has_textual_tool_call, run_objective_done_nudge, run_objective_system_block,
    step_by_step_todo_nudge, step_explore_kickoff_nudge, step_skips_explore_kickoff,
    step_without_explore_nudge, unfinished_todos_prompt,
};
use super::super::super::phase::{counts_as_pre_plan_activity, user_blocks_plain_text};
use super::super::super::session_intent::{SessionFrames, classify_session_user_intent};
use super::super::super::situation::{
    ExploreCoveredPaths, SituationSnapshot,
    clear_rotating_file_read_window, completed_todos_hint, counts_as_parent_heavy_read,
    explore_deliverable_empty, first_in_progress_todo_id, forget_file_read_after_mutation,
    next_todo_from_output, note_rotating_file_read, note_successful_file_read,
    note_task_tool_success, path_from_file_tool, repeated_file_read_stub_value,
    rotating_file_read_should_nudge, should_stub_repeated_file_read, task_outcome_telemetry,
    upsert_situation_card,
};
use super::super::super::todo_text_salvage::salvage_inline_todo_write;

impl Agent {
    pub(super) async fn pre_turn(
        &self,
        iter: usize,
        st: &mut DriveState,
        tx: &mpsc::Sender<Result<AgentEvent, EngineError>>,
    ) -> Turn {
        debug!(
            iter,
            seen_answering_in_run = st.seen_answering_in_run,
            saw_successful_todo_write_in_run = st.saw_successful_todo_write_in_run,
            last_todo_pending = st.last_todo_pending,
            last_todo_in_progress = st.last_todo_in_progress,
            mutating_tools_since_last_todo = st.mutating_tools_since_last_todo,
            "tour LLM (todo_write obligatoire AVANT tout autre outil, optionnel pour conversation pure)"
        );

        // S-1 — rafraîchir la situation card avant shrink (charge requête inclut la card).
        let situation = SituationSnapshot {
            objective: self.config.run_objective.clone(),
            todos_pending: st.last_todo_pending,
            todos_in_progress: st.last_todo_in_progress,
            todos_completed_hint: st.last_todo_completed_hint,
            next_todo: st.last_todo_next.clone(),
            files_touched: st.files_touched_in_run.clone(),
            last_tool_error: st.last_tool_error.clone(),
            permission_mode: st.permission_mode_label.clone(),
        };
        if upsert_situation_card(&mut st.messages, &situation) {
            debug!(
                marker = "c4.situation_card",
                inserted = true,
                "dogfood: situation card inserted (bounded)"
            );
        } else {
            debug!(
                marker = "c4.situation_card",
                inserted = false,
                "dogfood: situation card refreshed (bounded)"
            );
        }

        let tool_specs_for_load = if st.loop_tools_disabled {
            &[] as &[_]
        } else {
            st.tool_specs.as_slice()
        };
        match self
            .run_shrink_phase(
                &mut st.messages,
                tool_specs_for_load,
                &tx,
                &mut st.live_compaction_seq,
                &mut st.transcript_cursor,
                st.leading_injected_systems,
                st.last_turn_input_tokens,
                st.last_token_ratio,
            )
            .await
        {
            Err(()) => return Turn::Stop,
            Ok(outcome) if outcome.blocked => {
                let _ = tx
                    .send(Err(crate::error::EngineError::Memory(format!(
                        "Contexte toujours saturé après compaction (~{} tokens). Relance /compact ou démarre un nouveau fil.",
                        outcome.tokens_after
                    ))))
                    .await;
                return Turn::Stop;
            }
            Ok(_) => {}
        }

        // Les nudges de plan, de phases et de « stop reading » ne sont plus injectés.

        // Soft D4 — user a répondu → agir.

        if st.pending_post_ask_acting_nudge {
            st.queue_ephemeral(POST_ASK_ACTING_NUDGE);
            st.pending_post_ask_acting_nudge = false;
        }

        Turn::Proceed
    }
}
