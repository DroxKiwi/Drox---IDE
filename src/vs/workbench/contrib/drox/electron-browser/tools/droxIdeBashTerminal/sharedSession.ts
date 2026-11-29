/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { URI } from '../../../../../../base/common/uri.js';
import { TerminalLocation } from '../../../../../../platform/terminal/common/terminal.js';
import { ITerminalInstance, ITerminalService } from '../../../../terminal/browser/terminal.js';
import { persistReuseKey, sanitizeDroxAgentTerminalCwd } from '../../../common/droxBash.js';

/**
 * Singleton terminal « Drox Agent » + recycle (lot session / poison O/N).
 * Revert recycle = ne plus appeler `recycleSharedAgentTerminal` depuis skip/timeout.
 */

export const DROX_AGENT_TERMINAL_NAME = 'Drox';
export const DROX_PERSIST_TERMINAL_NAME = 'Drox persist';

export type DroxShellLifetime = 'run' | 'persist';

let sharedAgentTerminal: ITerminalInstance | undefined;
let sharedAgentTerminalService: ITerminalService | undefined;
/** Persist PTY keyed by `terminal_id`. Anonymous persist sessions are stored under `__anon_${instanceId}`. */
const persistTerminals = new Map<string, ITerminalInstance>();
const extraRunTerminals: ITerminalInstance[] = [];

export function getSharedAgentTerminal(): ITerminalInstance | undefined {
	return sharedAgentTerminal;
}

/**
 * Best-effort find when the singleton was cleared but a "Drox Agent" panel
 * terminal is still alive (Skip must still reach it).
 */
export function findDroxAgentTerminal(
	terminalService: ITerminalService,
): ITerminalInstance | undefined {
	if (sharedAgentTerminal && !sharedAgentTerminal.isDisposed) {
		return sharedAgentTerminal;
	}
	for (const inst of terminalService.instances) {
		if (inst.isDisposed) {
			continue;
		}
		const title = (inst.title || inst.shellLaunchConfig?.name || '').trim();
		if (title === DROX_AGENT_TERMINAL_NAME || title.startsWith(`${DROX_AGENT_TERMINAL_NAME} `)
			|| title === DROX_PERSIST_TERMINAL_NAME) {
			return inst;
		}
	}
	return undefined;
}

export async function interruptTerminal(instance: ITerminalInstance): Promise<void> {
	try {
		await instance.sendText('\x03', false);
	} catch {
		/* terminal may already be gone */
	}
}

/**
 * Kill the shared agent shell and clear the singleton so the next bash gets a
 * fresh user shell (purges Windows "Terminer le programme (O/N)?" poison).
 */
export async function recycleSharedAgentTerminal(): Promise<void> {
	const instance = sharedAgentTerminal;
	const service = sharedAgentTerminalService;
	sharedAgentTerminal = undefined;
	if (!instance || instance.isDisposed) {
		return;
	}
	try {
		await interruptTerminal(instance);
	} catch {
		/* ignore */
	}
	try {
		if (service) {
			await service.safeDisposeTerminal(instance);
		} else {
			instance.dispose();
		}
	} catch {
		/* already gone */
	}
}

export async function getOrCreateSharedAgentTerminal(
	terminalService: ITerminalService,
	cwd: string | undefined,
): Promise<ITerminalInstance> {
	if (sharedAgentTerminal && !sharedAgentTerminal.isDisposed) {
		const stillKnown = terminalService.getInstanceFromId(sharedAgentTerminal.instanceId);
		if (stillKnown) {
			return stillKnown;
		}
	}
	sharedAgentTerminalService = terminalService;
	const safeCwd = sanitizeDroxAgentTerminalCwd(cwd);
	const instance = await terminalService.createTerminal({
		config: {
			name: DROX_AGENT_TERMINAL_NAME,
			hideFromUser: false,
			isFeatureTerminal: false,
			forceShellIntegration: true,
		},
		cwd: safeCwd ? URI.file(safeCwd) : undefined,
		location: TerminalLocation.Panel,
	});
	sharedAgentTerminal = instance;
	return instance;
}

async function createAgentTerminal(
	terminalService: ITerminalService,
	cwd: string | undefined,
	name: string,
): Promise<ITerminalInstance> {
	sharedAgentTerminalService = terminalService;
	const safeCwd = sanitizeDroxAgentTerminalCwd(cwd);
	return terminalService.createTerminal({
		config: {
			name,
			hideFromUser: false,
			isFeatureTerminal: false,
			forceShellIntegration: true,
		},
		cwd: safeCwd ? URI.file(safeCwd) : undefined,
		location: TerminalLocation.Panel,
	});
}

function shellIsBusy(instance: ITerminalInstance): boolean {
	return instance.hasChildProcesses;
}

export { persistReuseKey } from '../../../common/droxBash.js';

export function countPersistDroxShells(): number {
	let n = 0;
	for (const inst of persistTerminals.values()) {
		if (!inst.isDisposed) {
			n++;
		}
	}
	return n;
}

/** `run` : un terminal pour le run, fermé à `agent/done`. `persist` : reste après le run. */
export async function acquireDroxShell(
	terminalService: ITerminalService,
	cwd: string | undefined,
	lifetime: DroxShellLifetime,
	terminalId?: string,
): Promise<ITerminalInstance> {
	if (lifetime === 'persist') {
		const reuse = persistReuseKey(terminalId);
		if (reuse) {
			const existing = persistTerminals.get(reuse);
			if (existing && !existing.isDisposed) {
				return existing;
			}
			const created = await createAgentTerminal(terminalService, cwd, `${DROX_PERSIST_TERMINAL_NAME} ${reuse}`);
			persistTerminals.set(reuse, created);
			return created;
		}
		const created = await createAgentTerminal(terminalService, cwd, DROX_PERSIST_TERMINAL_NAME);
		persistTerminals.set(`__anon_${created.instanceId}`, created);
		return created;
	}
	if (sharedAgentTerminal && !sharedAgentTerminal.isDisposed && !shellIsBusy(sharedAgentTerminal)) {
		return sharedAgentTerminal;
	}
	if (sharedAgentTerminal && !sharedAgentTerminal.isDisposed && shellIsBusy(sharedAgentTerminal)) {
		const extra = await createAgentTerminal(terminalService, cwd, DROX_AGENT_TERMINAL_NAME);
		extraRunTerminals.push(extra);
		return extra;
	}
	sharedAgentTerminal = await createAgentTerminal(terminalService, cwd, DROX_AGENT_TERMINAL_NAME);
	return sharedAgentTerminal;
}

/** Ferme les shells du run. Les shells `persist` restent. */
export async function closeDroxRunShells(): Promise<void> {
	const service = sharedAgentTerminalService;
	const closing = [sharedAgentTerminal, ...extraRunTerminals].filter((t): t is ITerminalInstance => !!t);
	sharedAgentTerminal = undefined;
	extraRunTerminals.length = 0;
	for (const instance of closing) {
		if (instance.isDisposed) {
			continue;
		}
		try {
			if (service) {
				await service.safeDisposeTerminal(instance);
			} else {
				instance.dispose();
			}
		} catch {
			/* already gone */
		}
	}
}
