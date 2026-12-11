/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { IFileService } from '../../../../platform/files/common/files.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IDroxAgentRunImage } from './droxAttachments.js';
import { IDroxClientToolsService } from './droxClientToolsService.js';
import { IDroxEngineService } from './droxEngineService.js';
import { IDroxRunSettingsService } from './droxRunSettingsService.js';
import {
	ensureDroxSessionNotesFile,
	readDroxSessionNotesSystemSupplement,
} from './droxSessionNotesFs.js';
import { consumeDroxPlanArchiveSystemNote } from './droxPlanArchiveNote.js';
import { truncateUserPromptForEngine } from './droxUserPromptEngine.js';
import { isDroxRunCaptureArmed } from './droxRunCapture.js';
import { IDroxCodebaseContextService } from './codebase/droxCodebaseContextService.js';
import {
	applyDroxRegulationL1SessionNotes,
	asDroxRegulationL1Module,
} from './regulation/droxRegulationL1Budget.js';
import {
	applyDroxRegulationL2ExecutableTools,
	asDroxRegulationL2Module,
} from './regulation/droxRegulationL2Surface.js';
import { buildDroxAgentRunContextLoadParams } from './regulation/droxRegulationL2ContextLoad.js';
import {
	applyDroxRegulationL3Directive,
	asDroxRegulationL3Module,
} from './regulation/droxRegulationL3Directive.js';
import {
	applyDroxRegulationL4Protocol,
	asDroxRegulationL4Module,
} from './regulation/droxRegulationL4Protocol.js';
import { IDroxRegulationService } from './regulation/droxRegulationServiceContract.js';
import { droxSubagentsEnabledForRun } from './droxSubagents.js';
import { IDroxToolsSurfaceService } from './droxToolsSurfaceService.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { URI } from '../../../../base/common/uri.js';
import { DroxSetting } from './droxConfiguration.js';
import { collectDroxRulesSystemAnnex } from './rules/droxRulesFs.js';

export interface IDroxAgentRunBridgeDeps {
	readonly clientToolsService: IDroxClientToolsService;
	readonly runSettingsService: IDroxRunSettingsService;
	readonly droxEngineService: IDroxEngineService;
	readonly logService: ILogService;
	/** Optionnel : carnet session (N0) injecté dans `system`. */
	readonly fileService?: IFileService;
	/** Optionnel : hint + pack `@Codebase` (CB4 auto-inject / force). */
	readonly codebaseContextService?: IDroxCodebaseContextService;
	/**
	 * When force-next is armed: resolve editor path prefixes under workspace
	 * (browser supplies active editor; common layer stays editor-free).
	 */
	readonly resolveCodebaseForcePathPrefixes?: (workspaceFsPath: string) => string[] | undefined;
	/**
	 * Paths for scoped rule `applyTo` matching (open editors, etc.).
	 * Prefer workspace-relative paths.
	 */
	readonly resolveRulesContextPaths?: (workspaceFsPath: string) => string[] | undefined;
	/** Optional user home for `~/.drox/rules`. */
	readonly userHomeFsPath?: string;
	/** Optional: gates project rules inject via `drox.rules.enabled`. */
	readonly configurationService?: IConfigurationService;
	/** Optionnel : L1 notes + L2 tools + L3 directive + L4 protocol. */
	readonly regulationService?: Pick<IDroxRegulationService, 'getModule'>;
	/** Optionnel : matrice custom L2 (`.drox/tools-surface.json`). */
	readonly toolsSurfaceService?: Pick<IDroxToolsSurfaceService, 'getStateForWorkspace'>;
}

export interface IDroxAgentRunStartOptions {
	readonly prompt: string;
	readonly workspace: string;
	readonly mode: string;
	readonly sessionId: string;
	readonly images?: readonly IDroxAgentRunImage[];
	readonly skipUserTurn?: boolean;
	readonly runObjective?: string;
	readonly allowOutsideWorkspace?: boolean;
	readonly allowOutsideWorkspaceRead?: boolean;
	readonly allowOutsideWorkspaceWrite?: boolean;
	/** Override system (sinon chargé depuis le carnet si `fileService` présent). */
	readonly system?: string;
	/** Run Debug : droits Trust Edit ou I'm Not Crazy, la consigne debug reste. */
	readonly debugPermission?: 'trustEdit' | 'imNotCrazy';
}

function resolveExecutableTools(deps: IDroxAgentRunBridgeDeps): string[] {
	const filtered = deps.runSettingsService.filterExecutableTools(
		deps.clientToolsService.executableToolNames,
	);
	if (!deps.regulationService) {
		return [...filtered];
	}
	const l2 = asDroxRegulationL2Module(deps.regulationService.getModule('L2'));
	return applyDroxRegulationL2ExecutableTools(l2, filtered);
}

/** Initialise `drox.exe` pour un run agent (tools exécutables + ask interactif). */
export async function initializeDroxEngineForAgentRun(deps: IDroxAgentRunBridgeDeps): Promise<void> {
	await deps.droxEngineService.initialize({
		executableTools: resolveExecutableTools(deps),
		interactiveAsk: true,
	});
}

/** Lance `agent.run` ; retourne le `runId` ou `undefined` si le moteur n'en fournit pas. */
export async function startDroxAgentRun(
	deps: IDroxAgentRunBridgeDeps,
	options: IDroxAgentRunStartOptions,
): Promise<string | undefined> {
	await initializeDroxEngineForAgentRun(deps);
	let system = options.system;
	if (!system?.trim() && deps.fileService) {
		await ensureDroxSessionNotesFile(deps.fileService, options.workspace, options.sessionId);
		system = await readDroxSessionNotesSystemSupplement(
			deps.fileService,
			options.workspace,
			options.sessionId,
		);
	}
	if (deps.regulationService) {
		const l1 = asDroxRegulationL1Module(deps.regulationService.getModule('L1'));
		system = applyDroxRegulationL1SessionNotes(l1, system);
		const l3 = asDroxRegulationL3Module(deps.regulationService.getModule('L3'));
		system = applyDroxRegulationL3Directive(l3, system);
		const l4 = asDroxRegulationL4Module(deps.regulationService.getModule('L4'));
		system = applyDroxRegulationL4Protocol(l4, system);
	}
	const planArchiveNote = consumeDroxPlanArchiveSystemNote(options.sessionId);
	if (planArchiveNote) {
		system = system?.trim() ? `${planArchiveNote}\n\n${system}` : planArchiveNote;
	}

	// Project rules (`.drox/rules`) — Cursor-style alwaysApply / applyTo.
	const rulesEnabled = deps.configurationService
		? deps.configurationService.getValue<boolean>(DroxSetting.RulesEnabled, {
			resource: URI.file(options.workspace),
		}) !== false
		: true;
	if (deps.fileService && rulesEnabled) {
		try {
			const contextPaths = deps.resolveRulesContextPaths?.(options.workspace)
				?? deps.resolveCodebaseForcePathPrefixes?.(options.workspace);
			const rulesAnnex = await collectDroxRulesSystemAnnex(deps.fileService, options.workspace, {
				contextPaths,
				userHomeFsPath: deps.userHomeFsPath,
			});
			if (rulesAnnex?.text.trim()) {
				system = system?.trim() ? `${rulesAnnex.text}\n\n${system}` : rulesAnnex.text;
				deps.logService.trace(
					`[Drox] project rules annex n=${rulesAnnex.ruleCount} chars=${rulesAnnex.chars} truncated=${rulesAnnex.truncated}`,
				);
			}
		} catch (e) {
			deps.logService.trace('[Drox] project rules inject skipped', e);
		}
	} else if (!rulesEnabled) {
		deps.logService.trace('[Drox] project rules disabled (drox.rules.enabled=false)');
	}

	if (deps.codebaseContextService) {
		try {
			const forcePathPrefixes = deps.codebaseContextService.forceNextRun
				? deps.resolveCodebaseForcePathPrefixes?.(options.workspace)
				: undefined;
			const codebaseSystem = await deps.codebaseContextService.buildSystemSupplement(
				options.workspace,
				options.prompt,
				forcePathPrefixes?.length ? { pathPrefixes: forcePathPrefixes } : undefined,
			);
			if (codebaseSystem?.trim()) {
				system = system?.trim() ? `${system}\n\n${codebaseSystem}` : codebaseSystem;
			}
		} catch (e) {
			deps.logService.trace('[Drox] codebase context inject skipped', e);
		}
	}
	const runParams = deps.runSettingsService.buildAgentRunParams({
		prompt: truncateUserPromptForEngine(options.prompt),
		workspace: options.workspace,
		mode: options.mode,
		sessionId: options.sessionId,
		images: options.images && options.images.length > 0 ? [...options.images] : undefined,
		skipUserTurn: options.skipUserTurn,
		runObjective: options.runObjective,
		allowOutsideWorkspace: options.allowOutsideWorkspace,
		allowOutsideWorkspaceRead: options.allowOutsideWorkspaceRead,
		allowOutsideWorkspaceWrite: options.allowOutsideWorkspaceWrite,
		system: system?.trim() ? system : undefined,
		debugPermission: options.debugPermission,
	}) as Record<string, unknown>;
	if (deps.regulationService) {
		const l2 = asDroxRegulationL2Module(deps.regulationService.getModule('L2'));
		const customState = deps.toolsSurfaceService?.getStateForWorkspace(options.workspace);
		const customEnabled = customState?.customActive ? customState.enabled : undefined;
		if (Array.isArray(runParams.disabledTools) && (runParams.disabledTools as string[]).length === 0) {
			delete runParams.disabledTools;
		}
		// Explore master × L2: strip RPC flags when core or kill-switch off.
		const masterOn = runParams.subagentsEnabled === true;
		const exploreOn = droxSubagentsEnabledForRun(masterOn, l2, customEnabled);
		if (!exploreOn) {
			delete runParams.subagentsEnabled;
			delete runParams.subagentsMaxIterations;
			delete runParams.subagentsMaxConcurrent;
			delete runParams.subagentsExecutionThink;
			delete runParams.subagentsReportThink;
		}
		// Soft Context-load caps (post-glob nudge) — only when Explore can run.
		const contextLoad = buildDroxAgentRunContextLoadParams(l2, exploreOn);
		if (contextLoad) {
			runParams.contextLoad = contextLoad;
		} else {
			delete runParams.contextLoad;
		}
	} else if (runParams.subagentsEnabled !== true) {
		delete runParams.subagentsEnabled;
		delete runParams.subagentsMaxIterations;
		delete runParams.subagentsMaxConcurrent;
		delete runParams.subagentsExecutionThink;
		delete runParams.subagentsReportThink;
		delete runParams.contextLoad;
	}

	// Session intent (work / analysis / doc) : classif multi-bool dans le moteur
	// (`drox-prompts`), pas ici — cohérent hors fork VS Code.

	if (isDroxRunCaptureArmed()) {
		runParams.runCapture = true;
	}

	const result = await deps.droxEngineService.request('agent.run', runParams) as { runId?: string };
	if (typeof result?.runId === 'string') {
		deps.logService.info('[Drox] agent.run', result.runId);
		return result.runId;
	}
	deps.logService.warn('[Drox] agent.run returned no runId');
	return undefined;
}

/** Annule un run en cours (`agent.cancel`). */
export async function cancelDroxAgentRun(
	deps: Pick<IDroxAgentRunBridgeDeps, 'droxEngineService' | 'logService'>,
	runId: string,
	logLabel = 'agent.cancel',
): Promise<void> {
	try {
		await deps.droxEngineService.request('agent.cancel', { runId });
	} catch (e) {
		deps.logService.warn(`[Drox] ${logLabel}`, e);
	}
}
