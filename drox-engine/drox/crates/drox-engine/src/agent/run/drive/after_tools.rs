//! Boucle différée après outils et rappel step-by-step.

#![allow(unused_imports)]
#![allow(clippy::too_many_lines)]

use super::super::super::loop_detect::TurnOutcome;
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

use super::super::super::config::EngineProfile;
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
    MICRO_ACT_WRITE_NUDGE, MISSING_ANSWERING_PROMPT, NUDGE_PROMPT, PARENT_HEAVY_READ_NUDGE,
    PARENT_HEAVY_READ_NUDGE_THRESHOLD, PARENT_HEAVY_READ_PREFIX, POST_ASK_ACTING_NUDGE,
    POST_EXPLORE_STALL_ACT_NUDGE, POST_EXPLORE_STALL_READ_THRESHOLD, POST_MERGE_CLOSURE_NUDGE,
    REPEATED_FILE_READ_NUDGE, REPEATED_FILE_READ_NUDGE_THRESHOLD, ROTATING_FILE_READ_NUDGE,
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
    ExploreCoveredPaths, SituationSnapshot, advance_transcript_cursor_for_insert,
    clear_rotating_file_read_window, completed_todos_hint, counts_as_parent_heavy_read,
    explore_deliverable_empty, first_in_progress_todo_id, forget_file_read_after_mutation,
    next_todo_from_output, note_rotating_file_read, note_successful_file_read,
    note_task_tool_success, path_from_file_tool, repeated_file_read_stub_value,
    rotating_file_read_should_nudge, should_stub_repeated_file_read, task_outcome_telemetry,
    upsert_situation_card,
};
use super::super::super::todo_text_salvage::salvage_inline_todo_write;

impl Agent {
    pub(super) async fn after_tools(
        &self,
        st: &mut DriveState,
        tx: &mpsc::Sender<Result<AgentEvent, EngineError>>,
        outcome: &TurnOutcome,
    ) -> Turn {
        if let Some(decision) = st.deferred_pre_tool_loop {
            match decision {
                LoopDecision::Ok => {}
                LoopDecision::Warn { kind } => {
                    debug!(kind, "boucle — Warn après résultats d'outils");
                    let nudge = if kind == "tool_family" {
                        LOOP_TOOL_FAMILY_NUDGE_PROMPT
                    } else {
                        LOOP_DETECTED_NUDGE_PROMPT
                    };
                    st.queue_ephemeral(nudge);
                    return Turn::Next;
                }
                LoopDecision::ForceConclude { kind } => {
                    debug!(kind, "boucle — ForceConclude après résultats d'outils");
                    st.queue_ephemeral(LOOP_FORCE_CONCLUDE_PROMPT);
                    st.loop_tools_disabled = true;
                    return Turn::Next;
                }
                LoopDecision::SyntheticDone { kind, turns } => {
                    debug!(
                        kind,
                        turns, "boucle — SyntheticDone après résultats d'outils"
                    );
                    emit_synthetic_done(&tx, &mut st.messages, kind, turns).await;
                    self.maybe_persist_session(&st.messages, &st.memory_tracker, &tx)
                        .await;
                    let _ = tx
                        .send(Ok(AgentEvent::Stop {
                            reason: outcome.reason,
                            usage: Usage::default(),
                        }))
                        .await;
                    return Turn::Stop;
                }
            }
        }

        // 1.6.0 L-tools — même (tool, args) + même output → escalade clôture.
        match st
            .loop_detector
            .observe_tool_outputs(&outcome.tool_calls, &st.round_tool_outputs)
        {
            LoopDecision::Ok => {}
            LoopDecision::Warn { kind } => {
                debug!(kind, "boucle tools — Warn");
                st.queue_ephemeral(LOOP_DETECTED_NUDGE_PROMPT);
                return Turn::Next;
            }
            LoopDecision::ForceConclude { kind } => {
                debug!(kind, "boucle tools — ForceConclude");
                st.queue_ephemeral(LOOP_FORCE_CONCLUDE_PROMPT);
                st.loop_tools_disabled = true;
                return Turn::Next;
            }
            LoopDecision::SyntheticDone { kind, turns } => {
                debug!(kind, turns, "boucle tools — SyntheticDone");
                emit_synthetic_done(&tx, &mut st.messages, kind, turns).await;
                self.maybe_persist_session(&st.messages, &st.memory_tracker, &tx)
                    .await;
                let _ = tx
                    .send(Ok(AgentEvent::Stop {
                        reason: StopReason::EndTurn,
                        usage: Usage::default(),
                    }))
                    .await;
                return Turn::Stop;
            }
        }

        if st.consecutive_ask_user_question_failures >= MAX_CONSECUTIVE_ASK_USER_QUESTION_FAILURES {
            debug!(
                consecutive_ask_user_question_failures = st.consecutive_ask_user_question_failures,
                "ask_user_question — anti-boucle JSON (§2.21)"
            );
            st.queue_ephemeral(ask_user_question_loop_nudge());
            st.consecutive_ask_user_question_failures = 0;
            st.loop_detector.reset();
        }

        Turn::Proceed
    }
}
