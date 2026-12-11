/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { localize } from '../../../../../nls.js';
import { IClipboardService } from '../../../../../platform/clipboard/common/clipboardService.js';
import { ICommandService } from '../../../../../platform/commands/common/commands.js';
import { IDialogService } from '../../../../../platform/dialogs/common/dialogs.js';
import { IFileService } from '../../../../../platform/files/common/files.js';
import { ILogService } from '../../../../../platform/log/common/log.js';
import { INotificationService } from '../../../../../platform/notification/common/notification.js';
import { IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { IRequestService } from '../../../../../platform/request/common/request.js';
import { IProductService } from '../../../../../platform/product/common/productService.js';
import { IEditorService } from '../../../../services/editor/common/editorService.js';
import { IOutputService } from '../../../../services/output/common/output.js';
import { ITerminalService } from '../../../terminal/browser/terminal.js';
import { DroxCommands } from '../../common/drox.js';
import { isDroxDevFeatureEnabled } from '../../common/droxDevSurface.js';
import { isDroxRunCaptureArmed, setDroxRunCaptureArmed } from '../../common/droxRunCapture.js';
import { setDroxPermissionModeConfiguration } from '../../common/droxAgentsConfiguration.js';
import {
	getProfessorModeRemovedNotificationMessage,
	resolveDroxPermissionMode,
} from '../../common/droxPermissionAsk.js';
import { IDroxAttachmentPayload } from '../../common/droxAttachments.js';
import { IDroxAttachmentsService } from '../../common/droxAttachmentsService.js';
import { IDroxClientToolsService } from '../../common/droxClientToolsService.js';
import { IDroxCodebaseContextService } from '../../common/codebase/droxCodebaseContextService.js';
import { IDroxRegulationService } from '../../common/regulation/droxRegulationServiceContract.js';
import { IDroxEngineService } from '../../common/droxEngineService.js';
import { IDroxRunSettingsService } from '../../common/droxRunSettingsService.js';
import { DroxSlashHostMessage, IDroxSlashCommandService } from '../../common/droxSlashCommandService.js';
import { IDroxUserAskService } from '../../common/droxUserAskService.js';
import { IDroxReleaseNotesService } from '../../common/droxReleaseNotesService.js';
import { DroxWebviewToHostMessage } from '../droxChatBridge.js';
import { DroxChatDragAndDrop } from '../droxChatDragAndDrop.js';
import { refreshDroxChatLlmModels } from './droxChatLlmModels.js';
import {
	setDroxArchitectLlmParamsFromWebview,
	setDroxArchitectModelFromWebview,
} from './droxChatRoleModels.js';
import { IDroxGeneralSettingsPatch, pushGeneralSettingsToWebview, setDroxGeneralSettingsFromWebview } from './droxChatGeneralSettings.js';
import {
	postConnectionTestResult,
	testDroxLlmConnectionDraft,
} from './droxChatConnectionTest.js';
import { IDroxLlmModelsService } from '../../common/droxLlmModelsService.js';
import { IDroxRunRevertService } from '../../common/droxRunRevertService.js';
import { IDroxSessionService } from '../../common/droxSessionService.js';
import { IWorkspaceContextService } from '../../../../../platform/workspace/common/workspace.js';
import { IDroxSessionBackgroundService } from '../../../../../sessions/contrib/drox/common/droxSessionBackgroundService.js';
import { handleDroxRevertLastRun, handleDroxRevertToMessage } from './droxChatRunRevert.js';
import { handleDroxResumeRunAfterError, handleDroxRestartRunAfterError } from './droxChatRunRecovery.js';
import { handleDroxExportTranscript } from './droxChatTranscriptExport.js';
import { cancelDroxChatRun, executeDroxChatSend, IDroxChatSendRunHost } from './droxChatSendRun.js';
import { DroxChatTabsManager } from './droxChatTabsManager.js';
import { confirmAndResetWorkspaceDroxData } from './droxChatWorkspaceReset.js';
import {
	handleDroxPathComplete,
	IDroxChatFileActionsHost,
	openDroxPasteSource,
	openDroxWorkspaceFile,
} from './droxChatFileActions.js';
import { handleDroxRedoFileChange, handleDroxUndoFileChange } from './droxChatFileChangeUndo.js';
import { droxPlanBuildMode, droxPlanBuildPrompt } from '../../common/droxChatModes.js';
import { dismissDroxPlanBuild, noteDroxPlanBuildStarted, openDroxPlanDraft, readDroxPlanDraft } from '../droxPlanDraft.js';

export interface IDroxChatWebviewRouterHost extends IDroxChatSendRunHost, IDroxChatFileActionsHost {
	syncWebviewAfterAttach(): void;
	syncRunRevertState(): void;
	getChatDragDrop(): DroxChatDragAndDrop | undefined;
	getPeekedDropUris(): readonly string[];
	setPeekedDropUris(uris: readonly string[]): void;
	applyDropResult(result: { readonly uris: readonly string[]; readonly attachments: readonly IDroxAttachmentPayload[] }): void;
	getCurrentRunId(): string | undefined;
}

export interface IDroxChatWebviewRouterDeps {
	readonly userAskService: IDroxUserAskService;
	readonly dialogService: IDialogService;
	readonly notificationService: INotificationService;
	readonly attachmentsService: IDroxAttachmentsService;
	readonly fileService: IFileService;
	readonly clientToolsService: IDroxClientToolsService;
	readonly runSettingsService: IDroxRunSettingsService;
	readonly droxEngineService: IDroxEngineService;
	readonly logService: ILogService;
	readonly slashCommandService: IDroxSlashCommandService;
	readonly commandService: ICommandService;
	readonly editorService: IEditorService;
	readonly terminalService: ITerminalService;
	readonly configurationService: IConfigurationService;
	readonly requestService: IRequestService;
	readonly outputService: IOutputService;
	readonly llmModelsService: IDroxLlmModelsService;
	readonly runRevertService: IDroxRunRevertService;
	readonly sessionService: IDroxSessionService;
	readonly clipboardService: IClipboardService;
	readonly workspaceContextService: IWorkspaceContextService;
	readonly productService: IProductService;
	readonly releaseNotesService: IDroxReleaseNotesService;
	/** Flag hors-workspace par session moteur (`ses_*`) — FX-A 1.5.16. */
	readonly sessionBackgroundService: IDroxSessionBackgroundService;
	readonly codebaseContextService: IDroxCodebaseContextService;
	readonly regulationService: IDroxRegulationService;
	readonly userHomeFsPath?: string;
}

export async function routeDroxChatWebviewMessage(
	host: IDroxChatWebviewRouterHost,
	tabs: DroxChatTabsManager,
	deps: IDroxChatWebviewRouterDeps,
	raw: DroxWebviewToHostMessage,
): Promise<void> {
	switch (raw.type) {
		case 'webviewReady':
			host.syncWebviewAfterAttach();
			host.post({ kind: 'runCapture', recording: isDroxRunCaptureArmed() });
			break;
		case 'setRunCapture': {
			const allow = isDroxDevFeatureEnabled('runCapture', deps.productService);
			const recording = allow && raw.recording === true;
			setDroxRunCaptureArmed(recording);
			host.post({ kind: 'runCapture', recording });
			break;
		}
		case 'refreshLlmModels':
			await refreshDroxChatLlmModels(
				host,
				deps.llmModelsService,
				deps.runSettingsService,
				deps.configurationService,
			);
			break;
		case 'probeSavedLlmConnections': {
			await deps.droxEngineService.initialize();
			const connections = Array.isArray(raw.connections) ? raw.connections : [];
			await Promise.all(connections.map(async item => {
				const result = await testDroxLlmConnectionDraft(
					{
						droxEngineService: deps.droxEngineService,
						requestService: deps.requestService,
					},
					item.settings as IDroxGeneralSettingsPatch,
					{ timeoutMs: 8_000, listOnly: true },
				);
				postConnectionTestResult(host, `saved-probe:${item.key}`, result);
			}));
			break;
		}
		case 'testLlmConnection': {
			await deps.droxEngineService.initialize();
			const result = await testDroxLlmConnectionDraft(
				{
					droxEngineService: deps.droxEngineService,
					requestService: deps.requestService,
				},
				raw.settings as IDroxGeneralSettingsPatch,
				{
					...(typeof raw.timeoutMs === 'number' && raw.timeoutMs > 0 ? { timeoutMs: raw.timeoutMs } : {}),
					listOnly: raw.listOnly === true,
				},
			);
			postConnectionTestResult(host, raw.requestId, result);
			break;
		}
		case 'setModel':
		case 'setArchitectModel':
			await setDroxArchitectModelFromWebview(deps, raw.model);
			break;
		case 'setArchitectLlmParams':
			await setDroxArchitectLlmParamsFromWebview(deps, {
				numCtx: raw.numCtx,
				temperature: raw.temperature,
				topP: raw.topP,
				topK: raw.topK,
				repeatPenalty: raw.repeatPenalty,
				minP: raw.minP,
				seed: raw.seed,
				presencePenalty: raw.presencePenalty,
				frequencyPenalty: raw.frequencyPenalty,
				maxTokens: raw.maxTokens,
				keepAlive: raw.keepAlive,
				reasoningEffort: raw.reasoningEffort,
				thinkingBudget: raw.thinkingBudget,
				mutedParams: raw.mutedParams,
			});
			break;
		case 'setGeneralSettings':
			await setDroxGeneralSettingsFromWebview(deps, raw.settings as IDroxGeneralSettingsPatch);
			pushGeneralSettingsToWebview(host, deps.runSettingsService, deps.configurationService);
			break;
		case 'send':
			await executeDroxChatSend(host, tabs, deps, raw.prompt, raw.mode, raw.attachments, raw.references, raw.pastes);
			break;
		case 'openDroxPlan':
			await openDroxPlanDraft(deps.editorService, raw.markdown);
			break;
		case 'dismissPlanBuild':
			dismissDroxPlanBuild();
			break;
		case 'buildPlan': {
			const plan = readDroxPlanDraft();
			if (!plan?.trim()) {
				deps.notificationService.warn(localize('droxChatBuildPlanMissing', 'No editable plan is open.'));
				break;
			}
			const mode = droxPlanBuildMode();
			const workspaceResource = deps.runSettingsService.getWorkspaceResource();
			await setDroxPermissionModeConfiguration(deps.configurationService, mode, workspaceResource);
			host.post({ kind: 'permissionMode', mode });
			noteDroxPlanBuildStarted();
			await executeDroxChatSend(host, tabs, deps, droxPlanBuildPrompt(plan), mode);
			break;
		}
		case 'setPermissionMode': {
			const resolved = resolveDroxPermissionMode(raw.permissionMode);
			if (resolved.downgradedFromProfessor) {
				deps.notificationService.warn(getProfessorModeRemovedNotificationMessage());
			}
			const workspaceResource = deps.runSettingsService.getWorkspaceResource();
			await setDroxPermissionModeConfiguration(deps.configurationService, resolved.mode, workspaceResource);
			host.post({ kind: 'permissionMode', mode: resolved.mode });
			break;
		}
		case 'cancelRun':
			void deps.clientToolsService.skipActiveBash();
			cancelDroxChatRun(host, {
				userAskService: deps.userAskService,
				droxEngineService: deps.droxEngineService,
				logService: deps.logService,
				runRevertService: deps.runRevertService,
			}, tabs.currentSessionId);
			break;
		case 'skipShell': {
			const skipped = await deps.clientToolsService.skipActiveBash();
			if (!skipped) {
				deps.logService.info('[Drox] skipShell: no active bash to interrupt');
			}
			break;
		}
		case 'revertLastRun':
			await handleDroxRevertLastRun(host, deps);
			break;
		case 'revertToMessage':
			if (host.getCurrentRunId()) {
				host.post({
					kind: 'append',
					role: 'system',
					text: localize('drox.revert.busy', 'Stop the current run before restoring to a message.'),
				});
				break;
			}
			await handleDroxRevertToMessage(host, deps, raw.messageId);
			break;
		case 'resumeRunAfterError':
			await handleDroxResumeRunAfterError(host, tabs, {
				userAskService: deps.userAskService,
				notificationService: deps.notificationService,
				clientToolsService: deps.clientToolsService,
				runSettingsService: deps.runSettingsService,
				droxEngineService: deps.droxEngineService,
				logService: deps.logService,
				runRevertService: deps.runRevertService,
				fileService: deps.fileService,
				sessionBackgroundService: deps.sessionBackgroundService,
				codebaseContextService: deps.codebaseContextService,
				editorService: deps.editorService,
				regulationService: deps.regulationService,
				userHomeFsPath: deps.userHomeFsPath,
				configurationService: deps.configurationService,
			}, raw.messageId);
			break;
		case 'restartRunAfterError':
			await handleDroxRestartRunAfterError(host, tabs, {
				userAskService: deps.userAskService,
				notificationService: deps.notificationService,
				clientToolsService: deps.clientToolsService,
				runSettingsService: deps.runSettingsService,
				droxEngineService: deps.droxEngineService,
				logService: deps.logService,
				runRevertService: deps.runRevertService,
				fileService: deps.fileService,
				sessionBackgroundService: deps.sessionBackgroundService,
				codebaseContextService: deps.codebaseContextService,
				editorService: deps.editorService,
				regulationService: deps.regulationService,
				userHomeFsPath: deps.userHomeFsPath,
				configurationService: deps.configurationService,
			}, raw.messageId);
			break;
		case 'undoFileChange':
			await handleDroxUndoFileChange(host, {
				runRevertService: deps.runRevertService,
				notificationService: deps.notificationService,
				logService: deps.logService,
			}, raw.toolId);
			break;
		case 'redoFileChange':
			await handleDroxRedoFileChange(host, {
				runRevertService: deps.runRevertService,
				notificationService: deps.notificationService,
				logService: deps.logService,
			}, raw.toolId);
			break;
		case 'exportTranscript':
			await handleDroxExportTranscript(
				tabs,
				deps.sessionService,
				deps.workspaceContextService,
				deps.clipboardService,
				deps.notificationService,
				deps.productService,
				deps.fileService,
				deps.droxEngineService,
			);
			break;
		case 'showReleaseNotes':
			await deps.releaseNotesService.showReleaseNotes();
			break;
		case 'userAskAnswer':
			deps.userAskService.handleWebviewAnswer(raw);
			break;
		case 'slash':
			await handleDroxSlashMessage(host, tabs, deps, raw);
			break;
		case 'listSessions':
			await tabs.sendSessionsList();
			break;
		case 'resetWorkspace':
			await confirmAndResetWorkspaceDroxData(deps.dialogService, tabs);
			break;
		case 'loadSession':
			await tabs.loadSession(raw.sessionId);
			break;
		case 'loadSessionOlder':
			await tabs.loadOlderSessionHistory(raw.sessionId, raw.beforeIndex);
			break;
		case 'switchTab':
			await tabs.switchChatTab(raw.sessionId);
			break;
		case 'closeTab':
			await tabs.closeChatTab(raw.sessionId);
			break;
		case 'newChat':
			tabs.openNewChatTab();
			host.post({
				kind: 'append',
				role: 'system',
				text: localize('drox.slash.newChat', 'New conversation — local session reset.'),
			});
			break;
		case 'openFile':
			await openDroxWorkspaceFile(
				host,
				deps.editorService,
				deps.notificationService,
				deps.outputService,
				deps.logService,
				raw.filePath,
				typeof raw.startLine === 'number'
					? {
						startLine: raw.startLine,
						...(typeof raw.endLine === 'number' ? { endLine: raw.endLine } : {}),
					}
					: {},
			);
			break;
		case 'revealShellTerminal': {
			const instance = deps.terminalService.getInstanceFromId(raw.terminalInstanceId);
			if (instance && !instance.isDisposed) {
				deps.terminalService.setActiveInstance(instance);
				await deps.terminalService.revealTerminal(instance, false);
			}
			break;
		}
		case 'openSettings':
			await deps.commandService.executeCommand(DroxCommands.OpenSettings);
			break;
		case 'openHfHub':
			await deps.commandService.executeCommand(DroxCommands.OpenHfHub);
			break;
		case 'openToolsPanel':
			await deps.commandService.executeCommand('drox.openToolsSurface');
			break;
		case 'pickReferences':
			await deps.commandService.executeCommand(DroxCommands.AddReferences);
			break;
		case 'openPasteSource':
			await openDroxPasteSource(host, deps.editorService, deps.terminalService, deps.logService, raw);
			break;
		case 'pathComplete':
			await handleDroxPathComplete(host, deps.fileService, raw.requestId, raw.query);
			break;
		case 'composerDrop':
			await handleDroxComposerDropFromWebview(host, deps.logService);
			break;
	}
}

async function handleDroxSlashMessage(
	host: IDroxChatWebviewRouterHost,
	tabs: DroxChatTabsManager,
	deps: IDroxChatWebviewRouterDeps,
	raw: Extract<DroxWebviewToHostMessage, { type: 'slash' }>,
): Promise<void> {
	if (typeof raw.slashInvalid === 'string' && raw.slashInvalid.length > 0) {
		host.post({ kind: 'append', role: 'error', text: raw.slashInvalid });
		return;
	}
	const command = typeof raw.command === 'string' ? raw.command.trim().toLowerCase() : '';
	const args = typeof raw.args === 'string' ? raw.args.trim() : '';
	await deps.slashCommandService.handleSlash({
		post: (msg: DroxSlashHostMessage) => {
			if (msg.kind === 'compact') {
				host.post({ kind: 'compact', active: msg.active });
				return;
			}
			host.post(msg);
		},
		getCurrentSessionId: () => tabs.currentSessionId,
		getCurrentRunId: () => host.getCurrentRunId(),
		startNewChat: () => tabs.openNewChatTab(),
	}, command, args);
}

async function handleDroxComposerDropFromWebview(
	host: IDroxChatWebviewRouterHost,
	logService: ILogService,
): Promise<void> {
	const peeked = [...host.getPeekedDropUris()];
	host.setPeekedDropUris([]);
	host.post({ kind: 'dropHighlight', active: false });
	const dragDrop = host.getChatDragDrop();
	if (!peeked.length || !dragDrop) {
		return;
	}
	try {
		const result = await dragDrop.resolvePeekedUris(peeked);
		host.applyDropResult(result);
	} catch (err) {
		logService.warn('[Drox] composer drop from webview failed', err);
	}
}
