/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { IFileService } from '../../../../../platform/files/common/files.js';
import { localize } from '../../../../../nls.js';
import { IChatProgress } from '../../../chat/common/chatService/chatService.js';
import {
	buildAgentsShellTerminalToolSpecificData,
	buildShellToolFinishWire,
	buildShellToolStartWire,
	formatShellToolDisplayLabel,
} from '../../common/chat/droxShellToolWire.js';
import {
	buildExploreSubagentToolSpecificData,
	buildExploreToolFinishWire,
	buildExploreToolStartWire,
} from '../../common/chat/droxExploreToolWire.js';
import { extractTodosFromToolOutput, isTodoWriteOutput } from '../../common/droxTodoExtract.js';
import { isFileMutationToolName } from '../../common/droxFileMutation.js';
import {
	captureFileMutationBeforeFromArgs,
	fileChangeResolutionToChatProgress,
	resolveDroxFileChangeAfterToolFinish,
} from '../../common/droxFileChangeProgress.js';
import { IDroxFileChangePayload } from '../../common/droxFileChange.js';
import { IDroxRunRevertService } from '../../common/droxRunRevertService.js';
import { MarkdownString } from '../../../../../base/common/htmlContent.js';
import { describeToolCall, previewJson } from '../../common/droxToolPreview.js';
import { IDroxAgentEventSink } from '../../common/droxAgentEventSink.js';
import { pickDroxWarmupPhrase } from '../../common/droxWarmupPhrase.js';
import { droxPlanChatIntro } from '../../common/droxChatModes.js';
import { formatDroxAgentsLoopAbortMessage } from '../../common/droxLoopAbort.js';
import { isDroxThinkingRoute } from '../../common/droxPhaseRoute.js';
import { asFileChangeHostMessage } from '../../common/droxFileChange.js';
import { DroxHostToWebviewMessage } from '../droxChatBridge.js';
import { extractAgentNotificationRunId } from '../droxChatAgentEvents.js';
import { readDroxContextGauge } from '../../common/droxChatUiStatsFormat.js';

const SKIP_TOOL_UI = new Set(['scope_defer', 'delegate_executor']);

export interface IDroxAgentsChatProgressSink {
	(parts: IChatProgress[]): void;
}

export interface IDroxAgentsChatSink extends IDroxAgentEventSink {
	readonly assistantText: string;
	offerPlanGate(): void;
}

interface IPendingTool {
	readonly name: string;
	readonly args: unknown;
}

/** Strip moteur / protocole — aligné webview `stripProtocolMarkers`. */
export function stripDroxAgentsProtocolMarkers(text: string): string {
	return String(text || '')
		.replace(/\[discussion:\s*reply\]\s*/gi, '')
		.replace(/\[discussion:\s*done\]\s*/gi, '')
		.replace(/\[phase:\s*(?:answering|done)\]\s*/gi, '')
		.replace(/\{[^{}]*"(?:gate|open)"\s*:\s*[^}]+\}/gi, '');
}

export function sanitizeDroxAgentsChatDeltaChunk(text: string): string {
	const stripped = stripDroxAgentsProtocolMarkers(text);
	// Keep whitespace-only deltas (`\n`, ` `). Token streaming splits them
	// from the words; dropping them glues `##` headings into the previous line.
	return stripped.length > 0 ? stripped : '';
}

/** Corps réponse après le dernier `[phase: answering]` — aligné webview `extractAnsweringOnlyText`. */
export function extractDroxAgentsAnsweringOnlyText(text: string): string {
	const raw = String(text || '');
	const lines = raw.split('\n');
	let lastAnsweringIdx = -1;
	for (let i = 0; i < lines.length; i++) {
		if (/^\s*\[phase:\s*answering\]\s*$/i.test(lines[i])) {
			lastAnsweringIdx = i;
		}
	}
	if (lastAnsweringIdx >= 0) {
		let body = lines.slice(lastAnsweringIdx + 1);
		const doneIdx = body.findIndex(line => /^\s*\[phase:\s*done\]\s*$/i.test(line));
		if (doneIdx >= 0) {
			body = body.slice(0, doneIdx);
		}
		return stripDroxAgentsProtocolMarkers(body.join('\n')).trim();
	}
	return stripDroxAgentsProtocolMarkers(raw).trim();
}

export function shouldPreferDroxAgentsStreamOverCanonicalReply(existingText: string, reply: string): boolean {
	const existing = String(existingText || '').trim();
	const canon = String(reply || '').trim();
	if (!existing || !canon) {
		return false;
	}
	if (isBrokenDroxAgentsCanonicalReply(canon)) {
		return existing.length > canon.length;
	}
	if (existing.length > canon.length && existing.includes(canon)) {
		return true;
	}
	if (canon.length < existing.length * 0.6) {
		return true;
	}
	return false;
}

function isBrokenDroxAgentsCanonicalReply(text: string): boolean {
	const t = String(text || '').trim();
	if (!t) {
		return true;
	}
	if (t.length < 8 && /[`'"]/.test(t)) {
		return true;
	}
	if (/^\d+\.\s+Then\s*`?$/i.test(t)) {
		return true;
	}
	return false;
}

export interface IDroxAgentsChatTodoListItem {
	readonly id: string;
	readonly title: string;
	readonly status: 'not-started' | 'in-progress' | 'completed';
}

export interface IDroxAgentsChatSinkContext {
	readonly workspaceRoot?: string;
	readonly fileService?: IFileService;
	readonly runRevertService?: IDroxRunRevertService;
	readonly recordUiReplay?: (message: DroxHostToWebviewMessage) => void;
	readonly onFileChangeApplied?: (change: IDroxFileChangePayload) => void;
	/**
	 * 1.5.17 — fin de `agent.run` (contrat TUI run-centric) : l’enveloppe IDE
	 * doit arrêter le plan session « vivant » (clear force), quel que soit le status.
	 */
	readonly onAgentRunEnded?: () => void;
	/**
	 * Pendant le run : chaque `todo_write` réussi doit alimenter le widget plan
	 * (IChatTodoListService) — le constructeur Copilot ne re-lit pas un update tardif.
	 */
	readonly onTodosUpdated?: (todoList: readonly IDroxAgentsChatTodoListItem[]) => void;
	/** Mode Plan : le texte assistant n'est pas affiché. Une ligne courte remplace le plan. */
	readonly quietPlanAnswer?: boolean;
}

/** Mappe le payload moteur vers le format widget Copilot (`todoList` toolSpecificData). */
export function mapDroxTodosToAgentsChatTodoList(
	todos: readonly { id: string; content: string; status: string }[],
): IDroxAgentsChatTodoListItem[] {
	return todos.map(t => {
		// Copilot n’a pas de statut `cancelled` (AMB-03) — on le surface dans le titre.
		const cancelled = t.status === 'cancelled';
		return {
			id: t.id,
			title: cancelled ? `${t.content} · cancelled` : t.content,
			status: t.status === 'completed' ? 'completed' as const
				: t.status === 'in_progress' ? 'in-progress' as const
					: 'not-started' as const,
		};
	});
}

export function createDroxAgentsChatSink(
	progress: IDroxAgentsChatProgressSink,
	context?: IDroxAgentsChatSinkContext,
): IDroxAgentsChatSink {
	let currentPhase: string | null = null;
	let answerText = '';
	let runEnded = false;
	let planNotePushed = false;
	const quietPlan = context?.quietPlanAnswer === true;
	const pendingTools = new Map<string, IPendingTool>();
	const pendingBeforeCaptures = new Map<string, Promise<void>>();
	/** Child Explore tools → parent `task` toolCallId. */
	const nestedChildParents = new Map<string, string>();
	/** Accumulated Explore thinking notes per parent `task` id. */
	const nestedChildNotes = new Map<string, string>();
	const nestedChildNotesLastPush = new Map<string, number>();
	/**
	 * After an Explore error, a model retry gets a new toolCallId — map it to the
	 * first frame so Agents keeps one visual card for the same mission.
	 */
	const exploreRetryAlias = new Map<string, string>();
	/** Mission key → canonical toolCallId while that Explore is failed / retrying. */
	const exploreFailedMissionCanonical = new Map<string, string>();
	const record = context?.recordUiReplay;

	const exploreMissionKey = (title: string | undefined): string =>
		String(title || '').toLowerCase().replace(/\s+/g, ' ').trim();

	const resolveExploreDisplayId = (id: string): string =>
		exploreRetryAlias.get(id) || id;

	const recordWire = (message: DroxHostToWebviewMessage): void => {
		record?.(message);
	};

	const push = (parts: IChatProgress[]): void => {
		progress(parts);
	};

	const pushRunWarmup = (): void => {
		push([{
			kind: 'droxWarmup',
			phrase: pickDroxWarmupPhrase(),
		}]);
	};

	pushRunWarmup();

	const pushMarkdownDelta = (text: string): void => {
		const chunk = sanitizeDroxAgentsChatDeltaChunk(text);
		if (!chunk) {
			return;
		}
		push([{
			kind: 'markdownContent',
			content: new MarkdownString(chunk),
		}]);
	};

	const pushThinkingDelta = (text: string): void => {
		const chunk = sanitizeDroxAgentsChatDeltaChunk(text);
		if (!chunk) {
			return;
		}
		push([{
			kind: 'thinking',
			value: chunk,
		}]);
	};

	const pushTextDelta = (text: string): void => {
		const chunk = sanitizeDroxAgentsChatDeltaChunk(text);
		if (!chunk) {
			return;
		}
		if (isDroxThinkingRoute(currentPhase)) {
			pushThinkingDelta(chunk);
			recordWire({ kind: 'delta', text: chunk });
			return;
		}
		answerText += chunk;
		if (!quietPlan) {
			pushMarkdownDelta(chunk);
		}
		recordWire({ kind: 'delta', text: chunk });
	};

	const revealPlanNote = (): void => {
		if (!quietPlan || planNotePushed || !answerText.trim()) {
			return;
		}
		planNotePushed = true;
		const intro = droxPlanChatIntro(answerText);
		if (!intro) {
			return;
		}
		push([{
			kind: 'markdownContent',
			content: new MarkdownString(intro),
		}]);
	};

	const applyUserFacingReply = (raw: string): void => {
		const reply = extractDroxAgentsAnsweringOnlyText(raw);
		if (!reply) {
			return;
		}
		recordWire({ kind: 'userFacingReply', text: raw });
		if (shouldPreferDroxAgentsStreamOverCanonicalReply(answerText, reply)) {
			return;
		}
		const trimmedAnswer = answerText.trim();
		if (trimmedAnswer === reply || trimmedAnswer.endsWith(reply)) {
			return;
		}
		if (reply.startsWith(answerText)) {
			const suffix = reply.slice(answerText.length);
			if (suffix) {
				answerText = reply;
				if (!quietPlan) {
					pushMarkdownDelta(suffix);
				}
			}
			return;
		}
		if (!trimmedAnswer) {
			answerText = reply;
			if (!quietPlan) {
				pushMarkdownDelta(reply);
			}
		}
	};

	const pushToolStart = (id: string, name: string, args: unknown): void => {
		if (SKIP_TOOL_UI.has(name) || isFileMutationToolName(name)) {
			return;
		}
		const { verb, target } = describeToolCall(name, args);
		const shellStart = buildShellToolStartWire(name, args);
		const exploreStart = buildExploreToolStartWire(name, args);
		let displayId = id;
		if (exploreStart) {
			const mission = exploreMissionKey(exploreStart.exploreTitle);
			const canonical = mission ? exploreFailedMissionCanonical.get(mission) : undefined;
			if (canonical && canonical !== id) {
				exploreRetryAlias.set(id, canonical);
				displayId = canonical;
			}
		}
		const label = exploreStart?.exploreTitle
			?? (shellStart
				? formatShellToolDisplayLabel(shellStart.shellCommand, shellStart.shellDescription)
				: (target ? `${verb} ${target}` : verb));
		const toolSpecificData = shellStart
			? buildAgentsShellTerminalToolSpecificData(shellStart)
			: exploreStart
				? buildExploreSubagentToolSpecificData(exploreStart)
				: undefined;
		push([{
			kind: 'externalToolInvocationUpdate',
			toolCallId: displayId,
			toolName: name,
			isComplete: false,
			invocationMessage: label,
			toolSpecificData,
		}]);
		const argsPreview = previewJson(args);
		recordWire({
			kind: 'tool',
			phase: 'start',
			id,
			name,
			verb,
			target,
			argsPreview,
			...shellStart,
			...exploreStart,
		});
	};

	const pushToolProgress = (id: string, name: string | undefined, outputPreview: string, elapsedMs: number): void => {
		const pending = pendingTools.get(id);
		const toolName = name || pending?.name;
		if (!toolName) {
			return;
		}
		// Bash: stream stdout into the terminal card while Running (engine ToolProgress).
		if (toolName === 'bash') {
			const shellStart = buildShellToolStartWire(toolName, pending?.args);
			if (!shellStart) {
				return;
			}
			const live = String(outputPreview || '').trimEnd();
			if (!live) {
				return;
			}
			const sec = elapsedMs > 0 ? ` · ${(elapsedMs / 1000).toFixed(1)}s` : '';
			const label = formatShellToolDisplayLabel(shellStart.shellCommand, shellStart.shellDescription);
			push([{
				kind: 'externalToolInvocationUpdate',
				toolCallId: id,
				toolName,
				isComplete: false,
				invocationMessage: localize('droxAgents.shellRunning', 'Running {0}{1}', label, sec),
				toolSpecificData: {
					...buildAgentsShellTerminalToolSpecificData(shellStart),
					terminalCommandOutput: {
						text: live,
						lineCount: live.split('\n').length,
					},
				},
			}]);
			recordWire({
				kind: 'tool',
				phase: 'progress',
				id,
				name: toolName,
				outputPreview: live,
				elapsedMs,
				shellKind: shellStart.shellKind,
				shellCommand: shellStart.shellCommand,
				shellDescription: shellStart.shellDescription,
			});
			return;
		}
		if (toolName !== 'task') {
			return;
		}
		const exploreStart = buildExploreToolStartWire(toolName, pending?.args);
		if (!exploreStart) {
			return;
		}
		const live = String(outputPreview || '').trimEnd();
		if (!live) {
			return;
		}
		const notes = nestedChildNotes.get(id);
		const liveResult = notes
			? ((live.includes('--- notes ---') || live.includes('--- report ---'))
				? live
				: `${live}\n--- notes ---\n${notes}`)
			: live;
		const sec = elapsedMs > 0 ? ` · ${(elapsedMs / 1000).toFixed(1)}s` : '';
		const displayId = resolveExploreDisplayId(id);
		push([{
			kind: 'externalToolInvocationUpdate',
			toolCallId: displayId,
			toolName,
			isComplete: false,
			invocationMessage: localize('droxAgents.exploreRunning', 'Explore{0}', sec),
			toolSpecificData: buildExploreSubagentToolSpecificData(exploreStart, undefined, liveResult),
		}]);
		recordWire({
			kind: 'tool',
			phase: 'progress',
			id,
			name: toolName,
			outputPreview: liveResult,
			elapsedMs,
			exploreTitle: exploreStart.exploreTitle,
			exploreDescription: exploreStart.exploreDescription,
			exploreThoroughness: exploreStart.exploreThoroughness,
			exploreSubagentType: exploreStart.exploreSubagentType,
			exploreReturnKinds: exploreStart.exploreReturnKinds,
		});
	};

	const pushNestedChildToolStart = (parentId: string, childId: string, name: string, args: unknown): void => {
		const displayParent = resolveExploreDisplayId(parentId);
		const parent = pendingTools.get(parentId) || pendingTools.get(displayParent);
		if (!parent || parent.name !== 'task') {
			return;
		}
		nestedChildParents.set(childId, displayParent);
		pendingTools.set(childId, { name, args });
		const { verb, target } = describeToolCall(name, args);
		const label = target ? `${verb} ${target}` : verb;
		push([{
			kind: 'externalToolInvocationUpdate',
			toolCallId: childId,
			toolName: name,
			isComplete: false,
			invocationMessage: label,
			subagentInvocationId: displayParent,
		}]);
		recordWire({
			kind: 'tool',
			phase: 'start',
			id: childId,
			name,
			verb,
			target,
			argsPreview: previewJson(args),
			parentToolId: displayParent,
		});
	};

	const pushNestedChildToolFinish = (parentId: string, childId: string, output: unknown, isError: boolean): void => {
		const displayParent = resolveExploreDisplayId(parentId);
		const pending = pendingTools.get(childId);
		pendingTools.delete(childId);
		nestedChildParents.delete(childId);
		const name = pending?.name || '?';
		const preview = previewJson(output);
		const { verb, target } = describeToolCall(name, pending?.args);
		const label = target ? `${verb} ${target}` : verb;
		push([{
			kind: 'externalToolInvocationUpdate',
			toolCallId: childId,
			toolName: name,
			isComplete: true,
			errorMessage: isError ? (preview || localize('droxAgents.toolFailed', 'Tool failed')) : undefined,
			pastTenseMessage: isError
				? localize('droxAgents.nestedToolError', 'Failed: {0}', label)
				: localize('droxAgents.nestedToolDone', '{0}', label),
			subagentInvocationId: displayParent,
		}]);
		recordWire({
			kind: 'tool',
			phase: 'finish',
			id: childId,
			name,
			outputPreview: preview,
			isError,
			parentToolId: displayParent,
		});
	};

	const pushNestedChildTextDelta = (parentId: string, text: string): void => {
		const displayParent = resolveExploreDisplayId(parentId);
		const parent = pendingTools.get(parentId) || pendingTools.get(displayParent);
		if (!parent || parent.name !== 'task' || !text) {
			return;
		}
		const exploreStart = buildExploreToolStartWire(parent.name, parent.args);
		if (!exploreStart) {
			return;
		}
		const prev = nestedChildNotes.get(displayParent) || '';
		const next = prev + text;
		nestedChildNotes.set(displayParent, next);
		const now = Date.now();
		const last = nestedChildNotesLastPush.get(displayParent) ?? 0;
		if (now - last < 120 && next.length - prev.length < 80) {
			return;
		}
		nestedChildNotesLastPush.set(displayParent, now);
		push([{
			kind: 'externalToolInvocationUpdate',
			toolCallId: displayParent,
			toolName: 'task',
			isComplete: false,
			invocationMessage: localize('droxAgents.exploreRunning', 'Explore{0}', ''),
			toolSpecificData: buildExploreSubagentToolSpecificData(
				exploreStart,
				undefined,
				`--- notes ---\n${next}`,
			),
		}]);
	};

	const pushFileMutationFinish = (
		id: string,
		name: string | undefined,
		output: unknown,
		isError: boolean,
		pendingArgs: unknown | undefined,
	): void => {
		if (!name || !isFileMutationToolName(name) || !context?.fileService || !context.runRevertService) {
			return;
		}
		void (async () => {
			await pendingBeforeCaptures.get(id);
			pendingBeforeCaptures.delete(id);
			const resolution = await resolveDroxFileChangeAfterToolFinish(
				{ fileService: context.fileService!, runRevertService: context.runRevertService! },
				{
					workspaceRoot: context.workspaceRoot,
					pendingName: name,
					output,
					isError,
					toolId: id,
					pendingArgs,
				},
			);
			if (!resolution) {
				return;
			}
			push(fileChangeResolutionToChatProgress(resolution));
			const tid = String(resolution.change.toolId || id).trim();
			recordWire(asFileChangeHostMessage(resolution.change, tid || undefined));
			context?.onFileChangeApplied?.(resolution.change);
		})();
	};

	const pushToolFinish = (id: string, name: string | undefined, output: unknown, isError: boolean, pendingArgs?: unknown): void => {
		if (name === 'todo_write' || (!name && isTodoWriteOutput(output))) {
			if (!isError) {
				const todos = extractTodosFromToolOutput(output);
				if (todos) {
					const todoList = mapDroxTodosToAgentsChatTodoList(todos);
					push([{
						kind: 'externalToolInvocationUpdate',
						toolCallId: id,
						toolName: 'todo_write',
						isComplete: true,
						toolSpecificData: {
							kind: 'todoList',
							todoList,
						},
					}]);
					try {
						context?.onTodosUpdated?.(todoList);
					} catch {
						// Ne pas casser le fil tool si le widget plan échoue.
					}
					recordWire({
						kind: 'tool',
						phase: 'finish',
						id,
						name: 'todo_write',
						outputPreview: previewJson(output),
						isError: false,
					});
				}
			}
			return;
		}
		if (!name || SKIP_TOOL_UI.has(name)) {
			return;
		}
		if (isFileMutationToolName(name)) {
			pushFileMutationFinish(id, name, output, isError, pendingArgs);
			return;
		}
		const preview = previewJson(output);
		const shellStart = buildShellToolStartWire(name, pendingArgs);
		const shellOutput = buildShellToolFinishWire(name, output, isError);
		if (shellStart) {
			const label = formatShellToolDisplayLabel(shellStart.shellCommand, shellStart.shellDescription);
			const skipped = Boolean(shellOutput?.skipped);
			push([{
				kind: 'externalToolInvocationUpdate',
				toolCallId: id,
				toolName: name,
				isComplete: true,
				errorMessage: isError && !skipped
					? (shellOutput?.error || preview || localize('droxAgents.toolFailed', 'Tool failed'))
					: undefined,
				pastTenseMessage: skipped
					? localize('droxAgents.shellSkipped', 'Skipped: {0}', label)
					: isError
						? localize('droxAgents.shellError', 'Failed: {0}', label)
						: localize('droxAgents.shellDone', 'Ran {0}', label),
				toolSpecificData: buildAgentsShellTerminalToolSpecificData(shellStart, shellOutput, isError),
			}]);
			recordWire({
				kind: 'tool',
				phase: 'finish',
				id,
				name,
				outputPreview: preview,
				isError,
				shellKind: shellStart.shellKind,
				shellCommand: shellStart.shellCommand,
				shellDescription: shellStart.shellDescription,
				shellOutput,
			});
			return;
		}
		const exploreStart = buildExploreToolStartWire(name, pendingArgs);
		const exploreOutput = buildExploreToolFinishWire(name, output, isError);
		if (exploreStart || exploreOutput) {
			const start = exploreStart ?? {
				exploreTitle: localize('droxAgents.exploreDefault', 'Explore'),
				exploreDescription: localize('droxAgents.exploreDefault', 'Explore'),
			};
			const report = exploreOutput?.exploreReport || exploreOutput?.exploreError || preview;
			const displayId = resolveExploreDisplayId(id);
			const mission = exploreMissionKey(start.exploreTitle);
			if (isError && mission) {
				if (!exploreFailedMissionCanonical.has(mission)) {
					exploreFailedMissionCanonical.set(mission, displayId);
				}
			} else if (mission) {
				exploreFailedMissionCanonical.delete(mission);
				exploreRetryAlias.delete(id);
			}
			push([{
				kind: 'externalToolInvocationUpdate',
				toolCallId: displayId,
				toolName: name,
				isComplete: true,
				errorMessage: isError
					? (exploreOutput?.exploreError || preview || localize('droxAgents.toolFailed', 'Tool failed'))
					: undefined,
				pastTenseMessage: isError
					? localize('droxAgents.exploreError', 'Explore error: {0}', exploreOutput?.exploreError || preview || name)
					: localize('droxAgents.exploreDone', 'Explore completed'),
				toolSpecificData: buildExploreSubagentToolSpecificData(start, {
					exploreReport: report || undefined,
					exploreReportPath: exploreOutput?.exploreReportPath,
					exploreError: exploreOutput?.exploreError,
					exploreThoroughness: exploreOutput?.exploreThoroughness,
				}),
			}]);
			recordWire({
				kind: 'tool',
				phase: 'finish',
				id,
				name,
				outputPreview: preview,
				isError,
				exploreTitle: start.exploreTitle,
				exploreDescription: start.exploreDescription,
				exploreThoroughness: start.exploreThoroughness ?? exploreOutput?.exploreThoroughness,
				exploreSubagentType: start.exploreSubagentType ?? exploreOutput?.exploreSubagentType,
				exploreReturnKinds: start.exploreReturnKinds ?? exploreOutput?.exploreReturnKinds,
				exploreOutput,
			});
			return;
		}
		push([{
			kind: 'externalToolInvocationUpdate',
			toolCallId: id,
			toolName: name,
			isComplete: true,
			errorMessage: isError ? (preview || localize('droxAgents.toolFailed', 'Tool failed')) : undefined,
			pastTenseMessage: isError
				? localize('droxAgents.toolError', 'Tool error: {0}', preview || name)
				: localize('droxAgents.toolDone', 'Tool result: {0}', preview || name),
		}]);
		recordWire({
			kind: 'tool',
			phase: 'finish',
			id,
			name,
			outputPreview: preview,
			isError,
		});
	};

	let planGateOffered = false;

	return {
		get assistantText() {
			return answerText;
		},
		offerPlanGate(): void {
			if (planGateOffered || runEnded === false) {
				return;
			}
			planGateOffered = true;
			push([{ kind: 'droxPlanGate' }]);
		},
		handleAgentEvent(params: unknown): void {
			const ev = (params as { event?: Record<string, unknown> } | undefined)?.event;
			if (!ev || typeof ev.kind !== 'string') {
				return;
			}
			switch (ev.kind) {
				case 'phase_enter':
					if (typeof ev.phase === 'string') {
						currentPhase = ev.phase === 'done' ? null : ev.phase;
						recordWire({ kind: 'phase', phase: ev.phase });
					}
					return;
				case 'phase_close':
					currentPhase = null;
					recordWire({ kind: 'phase', close: true });
					return;
				case 'text_delta':
					if (typeof ev.text === 'string' && ev.text.length > 0) {
						pushTextDelta(ev.text);
					}
					return;
				case 'user_facing_reply':
					if (typeof ev.text === 'string' && ev.text.length > 0) {
						applyUserFacingReply(ev.text);
					}
					return;
				case 'tool_start': {
					const name = typeof ev.name === 'string' ? ev.name : '?';
					const id = ev.id != null ? String(ev.id) : generateToolId(name);
					const args = 'arguments' in ev ? ev.arguments : undefined;
					if (id) {
						pendingTools.set(id, { name, args });
					}
					if (isFileMutationToolName(name) && context?.fileService && context.runRevertService && id) {
						pendingBeforeCaptures.set(id, captureFileMutationBeforeFromArgs(
							{ fileService: context.fileService, runRevertService: context.runRevertService },
							context.workspaceRoot,
							args,
						));
					}
					pushToolStart(id, name, args);
					return;
				}
				case 'tool_progress': {
					const id = ev.id != null ? String(ev.id) : '?';
					const name = typeof ev.name === 'string' ? ev.name : undefined;
					const full = typeof ev.full_output === 'string'
						? ev.full_output
						: (typeof ev.fullOutput === 'string' ? ev.fullOutput : '');
					const output = typeof ev.output === 'string' ? ev.output : '';
					const elapsedMs = Number(ev.elapsed_ms ?? ev.elapsedMs ?? 0);
					pushToolProgress(id, name, full || output, elapsedMs);
					return;
				}
				case 'subagent_child_tool_start': {
					const parentId = String(ev.parent_id ?? ev.parentId ?? '');
					const childId = ev.id != null ? String(ev.id) : generateToolId(String(ev.name ?? 'tool'));
					const name = typeof ev.name === 'string' ? ev.name : '?';
					const args = 'arguments' in ev ? ev.arguments : undefined;
					if (parentId && childId) {
						pushNestedChildToolStart(parentId, childId, name, args);
					}
					return;
				}
				case 'subagent_child_tool_finish': {
					const parentId = String(ev.parent_id ?? ev.parentId ?? nestedChildParents.get(String(ev.id ?? '')) ?? '');
					const childId = ev.id != null ? String(ev.id) : '?';
					const output = 'output' in ev ? ev.output : undefined;
					const isError = Boolean(ev.is_error ?? ev.isError);
					if (parentId && childId) {
						pushNestedChildToolFinish(parentId, childId, output, isError);
					}
					return;
				}
				case 'subagent_child_text_delta': {
					const parentId = String(ev.parent_id ?? ev.parentId ?? '');
					const text = typeof ev.text === 'string' ? ev.text : '';
					if (parentId && text) {
						pushNestedChildTextDelta(parentId, text);
					}
					return;
				}
				case 'tool_finish': {
					const id = ev.id != null ? String(ev.id) : '?';
					const output = 'output' in ev ? ev.output : undefined;
					const isError = Boolean(ev.is_error ?? ev.isError);
					const pending = pendingTools.get(id);
					pendingTools.delete(id);
					nestedChildNotes.delete(id);
					pushToolFinish(id, pending?.name, output, isError, pending?.args);
					return;
				}
				case 'context_usage': {
					const gauge = readDroxContextGauge(ev);
					if (gauge) {
						recordWire({ kind: 'context', tokensUsed: gauge.used, ctxMax: gauge.max || undefined });
					}
					return;
				}
				default:
					return;
			}
		},
		handleAgentDone(params: unknown): void {
			if (runEnded) {
				return;
			}
			runEnded = true;
			revealPlanNote();
			const p = params as { status?: string; error?: string } | undefined;
			if (quietPlan && p?.status !== 'error' && p?.status !== 'cancelled' && !planGateOffered) {
				planGateOffered = true;
				push([{ kind: 'droxPlanGate' }]);
			}
			const orphanReason = p?.status === 'cancelled'
				? localize('droxAgents.runCancelled', 'Run cancelled')
				: p?.status === 'error'
					? (p.error?.trim() || localize('droxAgents.toolFailed', 'Tool failed'))
					: localize('droxAgents.runEndedOrphan', 'Run ended without tool result');
			// Rescue tool_use orphelins (ex. Sync Explore aborté sans tool_finish).
			for (const [id, pending] of Array.from(pendingTools.entries())) {
				pendingTools.delete(id);
				nestedChildNotes.delete(id);
				pushToolFinish(id, pending.name, orphanReason, true, pending.args);
			}
			if (p?.status === 'error' && p.error) {
				const text = formatDroxAgentsLoopAbortMessage(p.error);
				push([{
					kind: 'markdownContent',
					content: new MarkdownString(text),
				}]);
				recordWire({ kind: 'append', role: 'error', text });
			}
			currentPhase = null;
			pendingTools.clear();
			nestedChildParents.clear();
			nestedChildNotes.clear();
			nestedChildNotesLastPush.clear();
			// Contrat TUI : fin de run = plus de plan UI actif (completed / error / cancel).
			try {
				context?.onAgentRunEnded?.();
			} catch {
				// Ne pas masquer la fin de run si le clear widget échoue.
			}
		},
	};
}

function generateToolId(name: string): string {
	return `drox-tool-${name}-${Date.now()}`;
}

export function shouldHandleDroxAgentsEngineNotification(
	activeRunId: string | undefined,
	method: string,
	params: unknown,
): boolean {
	if (!activeRunId) {
		return false;
	}
	if (method !== 'agent/event' && method !== 'agent/done') {
		return false;
	}
	const runId = extractAgentNotificationRunId(params);
	return runId === activeRunId;
}

