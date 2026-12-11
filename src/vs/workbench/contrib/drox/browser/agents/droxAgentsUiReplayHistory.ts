/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { MarkdownString } from '../../../../../base/common/htmlContent.js';
import { localize } from '../../../../../nls.js';
import { IChatDroxPlanGatePart, IChatProgress } from '../../../chat/common/chatService/chatService.js';
import { IChatRequestVariableData } from '../../../chat/common/model/chatModel.js';
import { IChatSessionHistoryItem } from '../../../chat/common/chatSessionsService.js';
import { DroxHostToWebviewMessage } from '../droxChatBridge.js';
import {
	buildAgentsShellTerminalToolSpecificData,
	buildShellToolFinishWire,
	buildShellToolStartWire,
	formatShellToolDisplayLabel,
	resolveDroxShellKind,
	type IDroxShellToolOutputWire,
	type IDroxShellToolStartWire,
} from '../../common/chat/droxShellToolWire.js';
import {
	buildExploreSubagentToolSpecificData,
	buildExploreToolFinishWire,
	buildExploreToolStartWire,
} from '../../common/chat/droxExploreToolWire.js';
import { fileChangeResolutionToChatProgress } from '../../common/droxFileChangeProgress.js';
import { DroxFileChangeHostMessage } from '../../common/droxFileChange.js';
import { uiReplayImagesToVariableData } from '../../common/droxNativeChatRequestAttachments.js';
import { isFileMutationToolName } from '../../common/droxFileMutation.js';
import { describeToolCall, previewJson } from '../../common/droxToolPreview.js';
import { extractTodosFromToolOutput, isTodoWriteOutput } from '../../common/droxTodoExtract.js';
import { DROX_AGENT_ID } from '../../common/droxAgentsSession.js';
import { IDroxTranscriptMessage, transcriptMessageToReplayAppends } from '../../common/droxSession.js';
import {
	extractDroxAgentsAnsweringOnlyText,
	sanitizeDroxAgentsChatDeltaChunk,
	shouldPreferDroxAgentsStreamOverCanonicalReply,
} from './droxAgentsChatSink.js';
import { isDroxThinkingRoute } from '../../common/droxPhaseRoute.js';
import { droxPlanChatIntro } from '../../common/droxChatModes.js';

const SKIP_TOOL_UI = new Set(['scope_defer', 'delegate_executor']);

type DroxAgentsReplayToolMessage = Extract<DroxHostToWebviewMessage, { kind: 'tool' }>;

function resolveShellOutputFromReplayMessage(
	message: DroxAgentsReplayToolMessage,
	name: string | undefined,
	output: unknown,
	isError: boolean,
): IDroxShellToolOutputWire | undefined {
	if (message.shellOutput) {
		return message.shellOutput;
	}
	let parsed: unknown = output;
	if (typeof output === 'string') {
		try {
			parsed = JSON.parse(output);
		} catch {
			parsed = output;
		}
	}
	return buildShellToolFinishWire(name, parsed, isError);
}

class DroxAgentsUiReplayCollector {

	private _phase: string | null = null;
	private _answerText = '';
	private readonly _pendingShellStarts = new Map<string, IDroxShellToolStartWire>();
	private readonly _parts: IChatProgress[];

	constructor(parts: IChatProgress[]) {
		this._parts = parts;
	}

	get answerText(): string {
		return this._answerText;
	}

	reset(): void {
		this._phase = null;
		this._answerText = '';
		this._pendingShellStarts.clear();
	}

	apply(message: DroxHostToWebviewMessage): void {
		switch (message.kind) {
			case 'phase':
				if (message.close) {
					this._phase = null;
				} else if (message.phase) {
					this._phase = message.phase;
				}
				break;
			case 'delta':
				this._pushTextDelta(message.text);
				break;
			case 'userFacingReply':
				this._applyUserFacingReply(message.text);
				break;
			case 'clearAssistant':
				this._answerText = '';
				break;
			case 'tool':
				this._applyTool(message);
				break;
			case 'fileChange':
				this._applyFileChange(message);
				break;
			case 'append':
				if (message.role === 'assistant') {
					this._pushMarkdown(message.text);
				} else if (message.role === 'error') {
					this._pushMarkdown(`**${localize('droxAgents.replayError', 'Error')}:** ${message.text}`);
				}
				break;
			default:
				break;
		}
	}

	private _push(parts: IChatProgress[]): void {
		this._parts.push(...parts);
	}

	private _pushMarkdown(text: string): void {
		const chunk = sanitizeDroxAgentsChatDeltaChunk(text);
		if (!chunk) {
			return;
		}
		this._answerText += chunk;
		this._push([{ kind: 'markdownContent', content: new MarkdownString(chunk) }]);
	}

	private _pushTextDelta(text: string): void {
		const chunk = sanitizeDroxAgentsChatDeltaChunk(text);
		if (!chunk) {
			return;
		}
		if (isDroxThinkingRoute(this._phase)) {
			this._push([{ kind: 'thinking', value: chunk }]);
			return;
		}
		this._answerText += chunk;
		this._push([{ kind: 'markdownContent', content: new MarkdownString(chunk) }]);
	}

	private _applyUserFacingReply(raw: string): void {
		const reply = extractDroxAgentsAnsweringOnlyText(raw);
		if (!reply || shouldPreferDroxAgentsStreamOverCanonicalReply(this._answerText, reply)) {
			return;
		}
		const trimmedAnswer = this._answerText.trim();
		if (trimmedAnswer === reply || trimmedAnswer.endsWith(reply)) {
			return;
		}
		if (reply.startsWith(this._answerText)) {
			const suffix = reply.slice(this._answerText.length);
			if (suffix) {
				this._answerText = reply;
				this._push([{ kind: 'markdownContent', content: new MarkdownString(suffix) }]);
			}
			return;
		}
		if (!trimmedAnswer) {
			this._answerText = reply;
			this._push([{ kind: 'markdownContent', content: new MarkdownString(reply) }]);
		}
	}

	private _applyTool(message: Extract<DroxHostToWebviewMessage, { kind: 'tool' }>): void {
		const id = message.id;
		if (message.phase === 'start') {
			const name = message.name ?? 'tool';
			if (SKIP_TOOL_UI.has(name) || isFileMutationToolName(name)) {
				return;
			}
			const argsPreview = message.argsPreview;
			let args: unknown = argsPreview;
			if (typeof argsPreview === 'string') {
				try {
					args = JSON.parse(argsPreview);
				} catch {
					args = argsPreview;
				}
			}
			const { verb, target } = describeToolCall(name, args);
			const shellStart = buildShellToolStartWire(name, args);
			const exploreStart = message.exploreTitle || message.exploreDescription
				? {
					exploreTitle: message.exploreTitle
						|| (message.exploreDescription
							? message.exploreDescription.split(/\r?\n/).map(l => l.trim()).find(Boolean) || message.exploreDescription
							: 'Explore'),
					exploreDescription: message.exploreDescription || message.exploreTitle || 'Explore',
					exploreThoroughness: message.exploreThoroughness,
					exploreSubagentType: message.exploreSubagentType,
					exploreReturnKinds: message.exploreReturnKinds,
				}
				: buildExploreToolStartWire(name, args);
			const label = exploreStart?.exploreTitle
				?? (shellStart
					? formatShellToolDisplayLabel(shellStart.shellCommand, shellStart.shellDescription)
					: (target ? `${verb} ${target}` : verb));
			const toolSpecificData = shellStart
				? buildAgentsShellTerminalToolSpecificData(shellStart)
				: exploreStart
					? buildExploreSubagentToolSpecificData(exploreStart)
					: undefined;
			if (shellStart) {
				this._pendingShellStarts.set(id, shellStart);
			}
			this._push([{
				kind: 'externalToolInvocationUpdate',
				toolCallId: id,
				toolName: name,
				isComplete: false,
				invocationMessage: label,
				toolSpecificData,
			}]);
			return;
		}
		if (message.phase !== 'finish') {
			return;
		}
		const name = message.name;
		const output = message.outputPreview ?? '';
		const isError = Boolean(message.isError);
		if (name === 'todo_write' || (!name && isTodoWriteOutput(output))) {
			if (!isError) {
				const todos = extractTodosFromToolOutput(output);
				if (todos) {
					this._push([{
						kind: 'externalToolInvocationUpdate',
						toolCallId: id,
						toolName: 'todo_write',
						isComplete: true,
						toolSpecificData: {
							kind: 'todoList',
							todoList: todos.map(t => ({
								id: t.id,
								title: t.content,
								status: t.status === 'completed' ? 'completed' as const
									: t.status === 'in_progress' ? 'in-progress' as const
										: 'not-started' as const,
							})),
						},
					}]);
				}
			}
			return;
		}
		if (!name || SKIP_TOOL_UI.has(name) || isFileMutationToolName(name)) {
			return;
		}
		const preview = previewJson(output);
		const pendingShell = this._pendingShellStarts.get(id);
		this._pendingShellStarts.delete(id);
		const shellStart: IDroxShellToolStartWire | undefined = message.shellCommand?.trim()
			? {
				shellKind: message.shellKind ?? pendingShell?.shellKind ?? resolveDroxShellKind(),
				shellCommand: message.shellCommand.trim(),
				shellDescription: message.shellDescription ?? pendingShell?.shellDescription,
			}
			: pendingShell;
		const shellOutput = resolveShellOutputFromReplayMessage(message, name, output, isError);
		if (shellStart) {
			const label = formatShellToolDisplayLabel(shellStart.shellCommand, shellStart.shellDescription);
			const skipped = Boolean(shellOutput?.skipped);
			this._push([{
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
			return;
		}
		const exploreStart = message.exploreTitle || message.exploreDescription
			? {
				exploreTitle: message.exploreTitle
					|| (message.exploreDescription
						? message.exploreDescription.split(/\r?\n/).map(l => l.trim()).find(Boolean) || message.exploreDescription
						: localize('droxAgents.exploreDefault', 'Explore')),
				exploreDescription: message.exploreDescription || message.exploreTitle || localize('droxAgents.exploreDefault', 'Explore'),
				exploreThoroughness: message.exploreThoroughness,
				exploreSubagentType: message.exploreSubagentType,
				exploreReturnKinds: message.exploreReturnKinds,
			}
			: buildExploreToolStartWire(name, undefined);
		const exploreOutput = message.exploreOutput ?? buildExploreToolFinishWire(name, output, isError);
		if (exploreStart?.exploreDescription || exploreOutput) {
			const start = exploreStart?.exploreDescription
				? exploreStart
				: {
					exploreTitle: localize('droxAgents.exploreDefault', 'Explore'),
					exploreDescription: localize('droxAgents.exploreDefault', 'Explore'),
				};
			const report = exploreOutput?.exploreReport || exploreOutput?.exploreError || preview;
			this._push([{
				kind: 'externalToolInvocationUpdate',
				toolCallId: id,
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
			return;
		}
		this._push([{
			kind: 'externalToolInvocationUpdate',
			toolCallId: id,
			toolName: name,
			isComplete: true,
			errorMessage: isError ? (preview || localize('droxAgents.toolFailed', 'Tool failed')) : undefined,
			pastTenseMessage: isError
				? localize('droxAgents.toolError', 'Tool error: {0}', preview || name)
				: localize('droxAgents.toolDone', 'Tool result: {0}', preview || name),
		}]);
	}

	private _applyFileChange(message: DroxFileChangeHostMessage): void {
		const change = {
			op: message.op,
			path: message.path,
			relPath: message.relPath,
			added: message.added,
			removed: message.removed,
			diff: message.diff,
			content: message.content,
			language: message.language,
			applied: message.applied,
			cancelled: message.cancelled,
			proposed: message.proposed,
			toolId: message.toolId,
			canUndo: message.canUndo,
		};
		this._push(fileChangeResolutionToChatProgress({
			change,
			canUndo: Boolean(message.canUndo && message.toolId),
		}));
	}
}

function looksLikeDroxPlanDump(text: string): boolean {
	return /```drox-plan\b/i.test(text)
		|| (/^##\s+Objectif\b/im.test(text) && /##\s+(Approche|Tâches)\b/i.test(text));
}

/** Historique rouvert : même affichage que le run, phrase d'intro et encart, pas le markdown du plan. */
function collapseReplayedPlanAnswer(
	parts: IChatProgress[],
	answer: string,
	gate: { current?: IChatDroxPlanGatePart },
	settled?: 'build' | 'abandon',
): boolean {
	if (!looksLikeDroxPlanDump(answer)) {
		return false;
	}
	const kept = parts.filter(part => part.kind !== 'markdownContent');
	parts.length = 0;
	parts.push(...kept);
	const intro = droxPlanChatIntro(answer);
	if (intro) {
		parts.push({ kind: 'markdownContent', content: new MarkdownString(intro) });
	}
	const card: IChatDroxPlanGatePart = { kind: 'droxPlanGate', settled };
	parts.push(card);
	gate.current = card;
	return true;
}

/**
 * Rebuilds VS Code Agents chat history from a Drox UI replay journal.
 */
export function buildDroxAgentsHistoryFromUiReplay(
	journal: readonly DroxHostToWebviewMessage[],
	participant: string = DROX_AGENT_ID,
): IChatSessionHistoryItem[] {
	const history: IChatSessionHistoryItem[] = [];
	const responseParts: IChatProgress[] = [];
	const collector = new DroxAgentsUiReplayCollector(responseParts);
	const planGate: { current?: IChatDroxPlanGatePart } = {};
	let pendingPlanSettled: 'build' | 'abandon' | undefined;
	let pendingUserPrompt: string | undefined;

	const flushResponse = (): void => {
		if (collapseReplayedPlanAnswer(responseParts, collector.answerText, planGate, pendingPlanSettled)) {
			pendingPlanSettled = undefined;
		}
		if (responseParts.length > 0) {
			history.push({ type: 'response', parts: [...responseParts], participant });
			responseParts.length = 0;
			collector.reset();
		}
	};

	const flushRequest = (prompt: string, variableData?: IChatRequestVariableData): void => {
		flushResponse();
		const trimmed = prompt.trim();
		if (trimmed || (variableData?.variables.length ?? 0) > 0) {
			history.push({
				type: 'request',
				prompt: trimmed,
				participant,
				variableData,
			});
		}
	};

	for (const message of journal) {
		if (message.kind === 'replayPrepare') {
			flushResponse();
			collector.reset();
			pendingUserPrompt = undefined;
			continue;
		}
		if (message.kind === 'planGateSettled') {
			const settled = message.settled === 'build' || message.settled === 'abandon' ? message.settled : undefined;
			if (settled) {
				if (planGate.current && planGate.current.settled === undefined) {
					planGate.current.settled = settled;
				} else if (!planGate.current) {
					pendingPlanSettled = settled;
				}
			}
			continue;
		}
		if (message.kind === 'userPromptSticky') {
			pendingUserPrompt = message.fullText || message.text;
			continue;
		}
		if (message.kind === 'append' && message.role === 'user') {
			const prompt = pendingUserPrompt ?? message.text ?? '';
			pendingUserPrompt = undefined;
			const variableData = message.images?.length
				? uiReplayImagesToVariableData(message.images)
				: undefined;
			flushRequest(prompt, variableData);
			continue;
		}
		collector.apply(message);
	}

	flushResponse();
	return history;
}

/**
 * Fallback when no `.ui-replay.jsonl` exists — light transcript user/assistant pairs.
 */
export function buildDroxAgentsHistoryFromTranscript(
	messages: readonly IDroxTranscriptMessage[],
	participant: string = DROX_AGENT_ID,
): IChatSessionHistoryItem[] {
	const history: IChatSessionHistoryItem[] = [];
	let responseParts: IChatProgress[] = [];

	const flushResponse = (): void => {
		collapseReplayedPlanAnswer(responseParts, responseParts.filter(part => part.kind === 'markdownContent').map(part => part.content.value).join(''), {});
		if (responseParts.length > 0) {
			history.push({ type: 'response', parts: responseParts, participant });
			responseParts = [];
		}
	};

	for (const message of messages) {
		for (const append of transcriptMessageToReplayAppends(message)) {
			if (append.role === 'user') {
				flushResponse();
				history.push({ type: 'request', prompt: append.text, participant });
			} else if (append.role === 'assistant') {
				const text = sanitizeDroxAgentsChatDeltaChunk(append.text);
				if (text) {
					responseParts.push({ kind: 'markdownContent', content: new MarkdownString(text) });
				}
			}
		}
	}

	flushResponse();
	return history;
}
