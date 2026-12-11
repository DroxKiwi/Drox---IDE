/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { raceTimeout } from '../../../../../base/common/async.js';
import { CancellationToken } from '../../../../../base/common/cancellation.js';
import { CancellationError, isCancellationError } from '../../../../../base/common/errors.js';
import { Emitter } from '../../../../../base/common/event.js';
import { Disposable, DisposableStore } from '../../../../../base/common/lifecycle.js';
import { join } from '../../../../../base/common/path.js';
import { observableValue } from '../../../../../base/common/observable.js';
import { URI } from '../../../../../base/common/uri.js';
import { localize } from '../../../../../nls.js';
import { ExtensionIdentifier } from '../../../../../platform/extensions/common/extensions.js';
import { ILogService } from '../../../../../platform/log/common/log.js';
import { IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { INotificationService } from '../../../../../platform/notification/common/notification.js';
import { IFileService } from '../../../../../platform/files/common/files.js';
import { IWorkspaceContextService } from '../../../../../platform/workspace/common/workspace.js';
import { IChatProgress, IChatService } from '../../../chat/common/chatService/chatService.js';
import { IChatSession, IChatSessionContentProvider, IChatSessionHistoryItem } from '../../../chat/common/chatSessionsService.js';
import { ChatAgentLocation, ChatModeKind } from '../../../chat/common/constants.js';
import {
	IChatAgentData,
	IChatAgentImplementation,
	IChatAgentRequest,
	IChatAgentResult,
	IChatAgentService,
} from '../../../chat/common/participants/chatAgents.js';
import {
	cancelDroxAgentRun,
	IDroxAgentRunBridgeDeps,
	startDroxAgentRun,
} from '../../common/droxAgentRunBridge.js';
import { formatDroxAgentsLoopAbortMessage } from '../../common/droxLoopAbort.js';
import { markDroxPlanArchivedForNextRun } from '../../common/droxPlanArchiveNote.js';
import { DROX_AGENT_ID, DROX_PRODUCT_ICON_URI, DroxChatSessionUri } from '../../common/droxAgentsSession.js';
import { registerDroxAgentsWindowRun, unregisterDroxAgentsWindowRun } from '../../common/droxAgentsActiveRuns.js';
import { IDroxChatSessionService } from '../../common/droxChatSessionService.js';
import { IDroxClientToolsService } from '../../common/droxClientToolsService.js';
import { IDroxCodebaseContextService } from '../../common/codebase/droxCodebaseContextService.js';
import { IDroxEngineService } from '../../common/droxEngineService.js';
import { IDroxRegulationService } from '../../common/regulation/droxRegulationServiceContract.js';
import { IDroxRunSettingsService } from '../../common/droxRunSettingsService.js';
import { IDroxRunRevertService } from '../../common/droxRunRevertService.js';
import { IDroxUserAskService } from '../../common/droxUserAskService.js';
import { extractAgentNotificationRunId } from '../droxChatAgentEvents.js';
import { parseDroxAgentsModelIdentifier } from '../../common/droxAgentsModels.js';
import { IDroxSessionService } from '../../common/droxSessionService.js';
import { lastContextGaugeFromUiReplay } from '../../common/droxChatUiStatsFormat.js';
import { isListableDroxSessionId } from '../../common/droxSession.js';
import { IDroxAttachmentsService } from '../../common/droxAttachmentsService.js';
import { IDroxAgentRunImage } from '../../common/droxAttachments.js';
import { prepareDroxNativeChatRunPrompt, extractImageAttachmentPayloads } from '../../common/droxNativeChatRequestAttachments.js';
import { buildUserPromptStickyPayload } from '../../common/droxUserPromptSticky.js';
import { generateUuid } from '../../../../../base/common/uuid.js';
import { createDroxAgentsChatSink, shouldHandleDroxAgentsEngineNotification } from './droxAgentsChatSink.js';
import { DroxNativeUiReplayRecorder } from './droxNativeUiReplayRecorder.js';
import { IDroxAgentsChatUiStatsService } from './droxAgentsChatUiStatsService.js';
import { readDroxSessionUiStatsFile } from './droxAgentsChatStatusBar.js';
import { IDroxSessionChangesBridge } from '../../common/droxSessionChangesBridge.js';
import { buildDroxAgentsHistoryFromTranscript, buildDroxAgentsHistoryFromUiReplay } from './droxAgentsUiReplayHistory.js';
import { IChatTodoListService } from '../../../chat/common/tools/chatTodoListService.js';
import { getDroxSessionsProviderInstance } from '../../../../../sessions/contrib/providers/drox/browser/droxSessionsProviderAccessor.js';
import { IDroxSessionBackgroundService } from '../../../../../sessions/contrib/drox/common/droxSessionBackgroundService.js';
import { DROX_SESSION_HISTORY_LOAD_TIMEOUT_MS, DROX_SESSION_HISTORY_TRANSCRIPT_TIMEOUT_MS } from '../droxLoadingConstants.js';
import { droxWorkspaceSessionsDir } from '../../common/droxWorkspacePaths.js';
import { IEditorService } from '../../../../services/editor/common/editorService.js';
import { extractDroxPlanBlock } from '../../common/droxChatModes.js';
import { normalizeDroxPermissionMode } from '../../common/droxPermissionAsk.js';
import { cancelDroxDebugPermissionChoice, waitForDroxDebugPermissionChoice } from '../droxDebugPermissionChoice.js';
import { closeDroxPlanAfterRun, openDroxPlanDraft } from '../droxPlanDraft.js';
import { IPathService } from '../../../../services/path/common/pathService.js';
import { resolveDroxCodebaseForcePathPrefixesFromEditor } from '../codebase/droxCodebaseForceEditorPath.js';
import { resolveDroxRulesContextPathsFromEditor } from '../rules/droxRulesContextFromEditor.js';
import { resolveDroxAllowOutsideWorkspaceForRun } from '../chat/droxChatGeneralSettings.js';
import { shouldAutoOpenModifiedFilePath } from '../../common/droxOpenModified.js';

/** Derniers tours user chargés à l'ouverture (évite un modèle chat géant en prod). */
const DROX_AGENTS_SESSION_INITIAL_TAIL_TURNS = 25;

const DROX_AGENTS_RETRY_DATA = { droxAgentsRetry: true as const };

interface IDroxAgentsLastRunContext {
	readonly prompt: string;
	readonly images?: readonly IDroxAgentRunImage[];
	readonly mode: string;
	readonly workspacePath: string;
	readonly engineSessionId: string;
	readonly debugPermission?: 'trustEdit' | 'imNotCrazy';
}

class DroxAgentsChatSession implements IChatSession {

	private readonly _onWillDispose = new Emitter<void>();
	readonly onWillDispose = this._onWillDispose.event;

	/** Historique rechargé depuis disque : les réponses doivent être marquées complètes (cf. AgentHost). */
	readonly isCompleteObs = observableValue<boolean>('droxAgentsComplete', true);

	constructor(
		readonly sessionResource: URI,
		readonly history: readonly IChatSessionHistoryItem[],
	) { }

	dispose(): void {
		this._onWillDispose.fire();
		this._onWillDispose.dispose();
	}
}

export class DroxAgentsSessionHandler extends Disposable implements IChatSessionContentProvider {

	private readonly _lastRunBySession = new Map<string, IDroxAgentsLastRunContext>();
	/** Un invoke à la fois par session (évite run_1 + run_2 / stale run id). */
	private readonly _activeInvokes = new Set<string>();

	constructor(
		@IChatAgentService private readonly chatAgentService: IChatAgentService,
		@IChatService private readonly chatService: IChatService,
		@IDroxEngineService private readonly droxEngineService: IDroxEngineService,
		@IDroxRunSettingsService private readonly runSettingsService: IDroxRunSettingsService,
		@IDroxUserAskService private readonly userAskService: IDroxUserAskService,
		@IDroxClientToolsService private readonly clientToolsService: IDroxClientToolsService,
		@IDroxCodebaseContextService private readonly codebaseContextService: IDroxCodebaseContextService,
		@IDroxRegulationService private readonly regulationService: IDroxRegulationService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@ILogService private readonly logService: ILogService,
		@IFileService private readonly fileService: IFileService,
		@IWorkspaceContextService private readonly workspaceContextService: IWorkspaceContextService,
		@IDroxRunRevertService private readonly runRevertService: IDroxRunRevertService,
		@IDroxAgentsChatUiStatsService private readonly agentsUiStatsService: IDroxAgentsChatUiStatsService,
		@IDroxSessionService private readonly sessionService: IDroxSessionService,
		@IDroxChatSessionService private readonly chatSessionService: IDroxChatSessionService,
		@IDroxAttachmentsService private readonly attachmentsService: IDroxAttachmentsService,
		@INotificationService private readonly notificationService: INotificationService,
		@IDroxSessionChangesBridge private readonly sessionChangesBridge: IDroxSessionChangesBridge,
		@IDroxSessionBackgroundService private readonly sessionBackgroundService: IDroxSessionBackgroundService,
		@IChatTodoListService private readonly chatTodoListService: IChatTodoListService,
		@IEditorService private readonly editorService: IEditorService,
		@IPathService private readonly pathService: IPathService,
	) {
		super();
		this._registerAgent();
	}

	private async _openPlanDraftIfNeeded(mode: string, text: string): Promise<boolean> {
		if (normalizeDroxPermissionMode(mode) !== 'analyze') {
			return false;
		}
		const plan = extractDroxPlanBlock(text);
		if (!plan) {
			return false;
		}
		await openDroxPlanDraft(this.editorService, plan);
		return true;
	}

	async provideChatSessionContent(sessionResource: URI, _token: CancellationToken): Promise<IChatSession> {
		const t0 = Date.now();
		const history = await raceTimeout(
			this._loadSessionHistory(sessionResource),
			DROX_SESSION_HISTORY_LOAD_TIMEOUT_MS,
			() => this.logService.warn(
				`[Drox Agents] session history load timed out after ${DROX_SESSION_HISTORY_LOAD_TIMEOUT_MS}ms resource=${sessionResource.toString()}`,
			),
		) ?? [];
		this.logService.info(
			`[Drox Agents] history ready items=${history.length} (+${Date.now() - t0}ms) resource=${sessionResource.toString()}`,
		);
		return new DroxAgentsChatSession(sessionResource, history);
	}

	/**
	 * Prefer the Agents-window session workspace (multi-root / recent picks), then fall
	 * back to the IDE workbench folder so native chat can reload history without
	 * `DroxSessionsProvider` (IDE-only process).
	 */
	private async _resolveWorkspacePath(sessionResource: URI): Promise<string | undefined> {
		const provider = getDroxSessionsProviderInstance();
		if (provider) {
			const fromProvider = await raceTimeout(
				provider.ensureSessionWorkspacePath(sessionResource),
				2_000,
			);
			if (fromProvider) {
				return fromProvider;
			}
		}
		return this.workspaceContextService.getWorkspace().folders[0]?.uri.fsPath;
	}

	private async _loadSessionHistory(sessionResource: URI): Promise<IChatSessionHistoryItem[]> {
		const started = Date.now();
		const engineSessionId = DroxChatSessionUri.parseSessionId(sessionResource);
		const workspacePath = await this._resolveWorkspacePath(sessionResource);
		if (!engineSessionId || !workspacePath || !isListableDroxSessionId(engineSessionId)) {
			if (engineSessionId) {
				this.logService.warn(
					`[Drox Agents] session history skipped sessionId=${engineSessionId} workspacePath=${workspacePath ?? '(missing)'}`,
				);
			}
			return [];
		}

		try {
			const tail = await this.sessionService.readUiReplayTail(
				engineSessionId,
				workspacePath,
				{ maxTurns: DROX_AGENTS_SESSION_INITIAL_TAIL_TURNS },
			);
			let gauge = lastContextGaugeFromUiReplay(tail.messages);
			if (!gauge && tail.hasOlder) {
				const all = await this.sessionService.readUiReplay(engineSessionId, workspacePath);
				gauge = lastContextGaugeFromUiReplay(all);
			}
			const persisted = await readDroxSessionUiStatsFile(this.fileService, workspacePath, engineSessionId);
			const used = persisted && persisted.ctx > 0 ? persisted.ctx : (gauge?.used ?? 0);
			this.agentsUiStatsService.setContextGauge(used, gauge?.max ?? 0);
			if (tail.messages.length > 0) {
				const history = buildDroxAgentsHistoryFromUiReplay(tail.messages);
				if (history.length > 0) {
					this.logService.info(
						`[Drox Agents] session history loaded sessionId=${engineSessionId} items=${history.length} events=${tail.messages.length}/${tail.totalEventCount} loadMs=${Date.now() - started}`,
					);
					return history;
				}
				this.logService.warn(
					`[Drox Agents] session history empty after ui replay sessionId=${engineSessionId} workspacePath=${workspacePath} events=${tail.messages.length} — reading transcript`,
				);
			}
			// `session.read` starts drox.exe — skip when no transcript on disk (new chat / cold IDE).
			const transcriptUri = URI.file(join(droxWorkspaceSessionsDir(workspacePath), `${engineSessionId}.jsonl`));
			if (!(await this.fileService.exists(transcriptUri))) {
				this.logService.info(
					`[Drox Agents] session history empty (no ui-replay/transcript) sessionId=${engineSessionId} loadMs=${Date.now() - started}`,
				);
				return [];
			}
			const read = await raceTimeout(
				this.sessionService.readSession(engineSessionId, workspacePath),
				DROX_SESSION_HISTORY_TRANSCRIPT_TIMEOUT_MS,
				() => this.logService.warn(
					`[Drox Agents] session.read timed out after ${DROX_SESSION_HISTORY_TRANSCRIPT_TIMEOUT_MS}ms sessionId=${engineSessionId}`,
				),
			);
			if (!read) {
				return [];
			}
			const history = buildDroxAgentsHistoryFromTranscript(read.messages);
			this.logService.info(
				`[Drox Agents] session history from transcript sessionId=${engineSessionId} items=${history.length} loadMs=${Date.now() - started}`,
			);
			return history;
		} catch (e) {
			this.logService.warn('[Drox Agents] failed to load session history for replay', e);
			return [];
		}
	}

	private _registerAgent(): void {
		const agentData: IChatAgentData = {
			id: DROX_AGENT_ID,
			name: DROX_AGENT_ID,
			fullName: localize('droxAgents.agentName', 'Drox'),
			description: localize('droxAgents.agentDescription', 'Local Drox agent (drox.exe)'),
			extensionId: new ExtensionIdentifier('drox.agents'),
			extensionVersion: undefined,
			extensionPublisherId: 'drox',
			extensionDisplayName: 'Drox',
			isDefault: true,
			isDynamic: true,
			isCore: true,
			metadata: { icon: DROX_PRODUCT_ICON_URI, iconDark: DROX_PRODUCT_ICON_URI },
			slashCommands: [],
			locations: [ChatAgentLocation.Chat],
			modes: [ChatModeKind.Agent],
			disambiguation: [],
		};

		const agentImpl: IChatAgentImplementation = {
			invoke: (request, progress, _history, token) => this._invokeAgent(request, progress, token),
		};

		this._register(this.chatAgentService.registerDynamicAgent(agentData, agentImpl));
	}

	private async _invokeAgent(
		request: IChatAgentRequest,
		progress: (parts: IChatProgress[]) => void,
		token: CancellationToken,
	): Promise<IChatAgentResult> {
		const sessionKey = request.sessionResource.toString();
		if (this._activeInvokes.has(sessionKey)) {
			this.logService.warn('[Drox Agents] send ignored — run already active');
			return {};
		}
		this._activeInvokes.add(sessionKey);
		try {
			return await this._invokeAgentLocked(request, progress, token);
		} finally {
			this._activeInvokes.delete(sessionKey);
		}
	}

	private async _invokeAgentLocked(
		request: IChatAgentRequest,
		progress: (parts: IChatProgress[]) => void,
		token: CancellationToken,
	): Promise<IChatAgentResult> {
		const workspacePath = request.workingDirectory?.fsPath
			?? await this._resolveWorkspacePath(request.sessionResource);
		if (!workspacePath) {
			return {
				errorDetails: {
					message: localize('droxAgents.noWorkspace', 'Open a workspace folder before using Drox Agents.'),
				},
			};
		}

		const engineSessionId = DroxChatSessionUri.parseSessionId(request.sessionResource);
		if (!engineSessionId) {
			return {
				errorDetails: {
					message: localize('droxAgents.invalidSession', 'Invalid Drox session resource.'),
				},
			};
		}

		const sessionKey = request.sessionResource.toString();
		const isRetry = (request.acceptedConfirmationData ?? []).some(d =>
			!!d && typeof d === 'object' && (d as { droxAgentsRetry?: boolean }).droxAgentsRetry === true
		);
		const lastRun = this._lastRunBySession.get(sessionKey);

		const mode = this.runSettingsService.getPermissionMode();
		let debugPermission: 'trustEdit' | 'imNotCrazy' | undefined;
		if (mode === 'debug' && isRetry && lastRun?.debugPermission) {
			debugPermission = lastRun.debugPermission;
		} else if (mode === 'debug') {
			progress([{ kind: 'droxDebugPermission' }]);
			debugPermission = await waitForDroxDebugPermissionChoice();
			if (!debugPermission || token.isCancellationRequested) {
				cancelDroxDebugPermissionChoice();
				return {
					errorDetails: {
						message: localize('droxAgents.debugPermissionCancelled', 'Debug run cancelled before a permission choice.'),
					},
				};
			}
		}
		this.userAskService.setActivePermissionMode(debugPermission ?? mode);
		this.userAskService.attachAgentsProgress(progress);

		let runPrompt: string;
		let runImages: readonly IDroxAgentRunImage[] | undefined;
		let skipUserTurn = false;

		if (isRetry) {
			if (!lastRun) {
				return {
					errorDetails: {
						message: localize('droxAgents.retryUnavailable', 'Cannot retry — no previous run to restore.'),
					},
				};
			}
			runPrompt = lastRun.prompt;
			runImages = lastRun.images;
			skipUserTurn = true;
			try {
				await this.droxEngineService.request('session.truncateAfterLastUser', {
					id: engineSessionId,
					dir: droxWorkspaceSessionsDir(workspacePath),
				});
			} catch (e) {
				this.logService.warn('[Drox Agents] truncateAfterLastUser before retry failed', e);
			}
		} else {
			const modelName = request.userSelectedModelId
				? parseDroxAgentsModelIdentifier(request.userSelectedModelId)
				: undefined;
			const preparedPrompt = await prepareDroxNativeChatRunPrompt(this.attachmentsService, this.fileService, {
				message: request.message,
				variables: request.variables,
				workspaceRoot: workspacePath,
				modelName,
			});
			if (!preparedPrompt.ok) {
				this.notificationService.error(preparedPrompt.message);
				return { errorDetails: { message: preparedPrompt.message } };
			}
			runPrompt = preparedPrompt.prompt;
			runImages = preparedPrompt.images;
		}

		const uiReplayRecorder = new DroxNativeUiReplayRecorder(this.sessionService, engineSessionId, workspacePath);
		if (!isRetry) {
			const keptTurns = Math.max(0, (this.chatService.getSession(request.sessionResource)?.getRequests().length ?? 1) - 1);
			try {
				await this.sessionService.truncateHistoryBeforeReplay(engineSessionId, workspacePath, keptTurns);
			} catch (e) {
				this.logService.warn('[Drox Agents] truncateHistoryBeforeReplay failed', e);
			}
			const imagePayloads = extractImageAttachmentPayloads(request.variables);
			const wireImages = imagePayloads.length > 0
				? imagePayloads.map(img => ({
					relPath: img.name ?? 'image',
					dataUrl: img.dataUrl ?? '',
				})).filter(img => img.dataUrl.length > 0)
				: undefined;
			const displayed = request.message;
			const trimmed = displayed.trim();
			uiReplayRecorder.record({
				kind: 'userPromptSticky',
				...buildUserPromptStickyPayload(displayed, trimmed, imagePayloads.length),
			});
			uiReplayRecorder.record({ kind: 'clearAssistant' });
			uiReplayRecorder.record({
				kind: 'append',
				role: 'user',
				text: displayed,
				messageId: `msg_${generateUuid()}`,
				images: wireImages,
			});
		} else {
			uiReplayRecorder.record({ kind: 'clearAssistant' });
		}

		const sink = createDroxAgentsChatSink(progress, {
			quietPlanAnswer: normalizeDroxPermissionMode(mode) === 'analyze',
			workspaceRoot: workspacePath,
			fileService: this.fileService,
			runRevertService: this.runRevertService,
			recordUiReplay: message => uiReplayRecorder.record(message),
			onFileChangeApplied: change => {
				this.sessionChangesBridge.notifyFileChange(request.sessionResource, change);
				if (!change.applied || !shouldAutoOpenModifiedFilePath(
					this.configurationService,
					change.path,
					workspacePath,
				)) {
					return;
				}
				void this.editorService.openEditor({
					resource: URI.file(change.path),
					options: {
						pinned: true,
						preserveFocus: true,
					},
				});
			},
			// 1.5.17 — contrat TUI run-centric : fin de run = plus de plan session actif.
			onAgentRunEnded: () => {
				markDroxPlanArchivedForNextRun(engineSessionId);
				this.chatTodoListService.setTodos(request.sessionResource, []);
			},
			// Pendant le run : alimenter le widget plan (sinon invisible — update tardif Copilot).
			onTodosUpdated: todoList => {
				this.chatTodoListService.setTodos(
					request.sessionResource,
					todoList.map((t, index) => {
						const parsedId = parseInt(t.id, 10);
						return {
							id: Number.isNaN(parsedId) ? index + 1 : parsedId,
							title: t.title,
							status: t.status,
						};
					}),
				);
			},
		});
		this.agentsUiStatsService.resetCycleTimer();
		const bridgeDeps: IDroxAgentRunBridgeDeps = {
			clientToolsService: this.clientToolsService,
			runSettingsService: this.runSettingsService,
			droxEngineService: this.droxEngineService,
			logService: this.logService,
			fileService: this.fileService,
			codebaseContextService: this.codebaseContextService,
			regulationService: this.regulationService,
			configurationService: this.configurationService,
			userHomeFsPath: this.pathService.userHome({ preferLocal: true }).fsPath,
			resolveCodebaseForcePathPrefixes: ws =>
				resolveDroxCodebaseForcePathPrefixesFromEditor(this.editorService, ws),
			resolveRulesContextPaths: ws =>
				resolveDroxRulesContextPathsFromEditor(this.editorService, ws),
		};

		this._lastRunBySession.set(sessionKey, {
			prompt: runPrompt,
			images: runImages,
			mode,
			workspacePath,
			engineSessionId,
			debugPermission,
		});

		let activeRunId: string | undefined;
		const notificationStore = new DisposableStore();
		notificationStore.add(this.chatService.onDidReceiveQuestionCarouselAnswer(e => {
			this.userAskService.handleQuestionCarouselAnswer(e.resolveId, e.answers);
		}));
		notificationStore.add(this.droxEngineService.onNotification(async e => {
			if (!shouldHandleDroxAgentsEngineNotification(activeRunId, e.method, e.params)) {
				return;
			}
			if (e.method === 'agent/event') {
				sink.handleAgentEvent(e.params);
				this.agentsUiStatsService.handleAgentEvent(e.params);
			} else if (e.method === 'agent/done') {
				closeDroxPlanAfterRun();
				sink.handleAgentDone(e.params);
				this.agentsUiStatsService.freezeCycleTimer();
				const status = (e.params as { status?: string } | undefined)?.status;
				if (status !== 'error' && status !== 'cancelled') {
					await this._openPlanDraftIfNeeded(mode, sink.assistantText);
				}
			}
		}));
		notificationStore.add(token.onCancellationRequested(() => {
			cancelDroxDebugPermissionChoice();
			this.userAskService.resolvePendingAsSkipped();
			if (activeRunId) {
				void cancelDroxAgentRun(
					{ droxEngineService: this.droxEngineService, logService: this.logService },
					activeRunId,
					'agent.cancel (agents window)',
				);
			}
			// Ne pas attendre agent/done (race dispose) — fermer les cartes tool orphelines tout de suite.
			closeDroxPlanAfterRun();
			sink.handleAgentDone({ status: 'cancelled', runId: activeRunId });
			this.agentsUiStatsService.freezeCycleTimer();
		}));

		try {
			const runId = await startDroxAgentRun(bridgeDeps, {
				prompt: runPrompt,
				workspace: workspacePath,
				mode,
				debugPermission,
				sessionId: engineSessionId,
				images: runImages,
				skipUserTurn: skipUserTurn || undefined,
				...resolveDroxAllowOutsideWorkspaceForRun(
					this.configurationService,
					this.runSettingsService.getWorkspaceResource(),
					this.sessionBackgroundService,
					engineSessionId,
				),
			});
			if (!runId) {
				return this._retryableError(localize('droxAgents.runStartFailed', 'Drox could not start an agent run.'));
			}
			activeRunId = runId;
			registerDroxAgentsWindowRun(runId);
			this.chatSessionService.setSessionId(engineSessionId);
			this.chatSessionService.setRunId(runId);
			this.chatSessionService.beginSessionRun(engineSessionId, runId);
			this.runRevertService.beginRun(runId, workspacePath, engineSessionId);

			const done = await this._waitForRunDone(runId, token);
			if (done.status === 'error' && done.error) {
				return this._retryableError(formatDroxAgentsLoopAbortMessage(done.error));
			}
			return {};
		} catch (e) {
			if (isCancellationError(e)) {
				return {};
			}
			const message = e instanceof Error ? e.message : String(e);
			this.logService.error('[Drox Agents] invoke failed', e);
			return this._retryableError(formatDroxAgentsLoopAbortMessage(message));
		} finally {
			notificationStore.dispose();
			this.userAskService.attachAgentsProgress(undefined);
			if (activeRunId) {
				unregisterDroxAgentsWindowRun(activeRunId);
				this.chatSessionService.endSessionRun(engineSessionId, activeRunId);
				if (this.chatSessionService.getRunId() === activeRunId) {
					this.chatSessionService.setRunId(undefined);
				}
				this.runRevertService.finalizeRun(activeRunId);
			}
			this.userAskService.setActivePermissionMode(undefined);
		}
	}

	private _retryableError(message: string): IChatAgentResult {
		return {
			errorDetails: {
				message,
				isExpectedError: true,
				confirmationButtons: [{
					label: localize('droxAgents.retry', "Retry"),
					data: DROX_AGENTS_RETRY_DATA,
				}],
			},
		};
	}

	private _waitForRunDone(runId: string, token: CancellationToken): Promise<{ status?: string; error?: string }> {
		return new Promise((resolve, reject) => {
			const store = new DisposableStore();
			store.add(token.onCancellationRequested(() => {
				store.dispose();
				reject(new CancellationError());
			}));
			store.add(this.droxEngineService.onNotification(e => {
				if (e.method !== 'agent/done') {
					return;
				}
				const doneRunId = extractAgentNotificationRunId(e.params);
				if (doneRunId !== runId) {
					return;
				}
				const p = e.params as { status?: string; error?: string };
				store.dispose();
				resolve(p);
			}));
		});
	}
}
