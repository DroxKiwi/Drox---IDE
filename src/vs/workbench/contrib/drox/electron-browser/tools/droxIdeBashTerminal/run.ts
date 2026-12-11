/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { timeout } from '../../../../../../base/common/async.js';
import { DisposableStore } from '../../../../../../base/common/lifecycle.js';
import { isWindows } from '../../../../../../base/common/platform.js';
import { TerminalCapability } from '../../../../../../platform/terminal/common/capabilities/capabilities.js';
import { TerminalLocation } from '../../../../../../platform/terminal/common/terminal.js';
import { ITerminalService } from '../../../../terminal/browser/terminal.js';
import {
	clampDroxBashTimeoutMs,
	createDroxBashStdoutMarker,
	DROX_BASH_PROMPT_RETURNED,
	DROX_BASH_USER_STOPPED,
	droxBashTimeoutMessage,
	IDroxBashExecResult,
	wrapDroxBashCommandWithMarker,
} from '../../../common/droxBash.js';
import { isolateDroxBashCapturedStdout } from '../../../common/droxBashCapture.js';
import { emitDroxBashLiveOutput } from '../../../common/droxBashLiveOutput.js';
import { IActiveIdeBashRun, setActiveIdeBashRun } from './activeRun.js';
import { collectRecentBuffer } from './buffer.js';
import { acquireDroxShell, DroxShellLifetime, interruptTerminal, releaseDroxRunShell } from './sharedSession.js';
import { waitForDroxAgentShellReady } from './shellReady.js';

const LIVE_OUTPUT_POLL_MS = 200;
/** Post-SI: buffer often lags `onCommandFinished` (live poll saw text tool-result missed). */
const SI_SETTLE_POLL_MS = 80;
const SI_SETTLE_TRIES = 3;

/**
 * Runs a bash tool command in the shared IDE agent terminal (lot run).
 *
 * - The session is the user default shell, listed in the Terminal panel. The user can close it.
 * - Each command is typed into that same shell. Long-running servers stay in it and are focused.
 * - Chaque commande `run` ouvre un terminal Drox visible, fermé quand elle se termine.
 * - Wall-clock BEFORE runCommand (lot timer) — SI wait must not block arming.
 * - P0: stdout via `droxBashCapture` after shell-ready + post-SI settle polls.
 */
export async function runDroxBashInIdeTerminal(
	terminalService: ITerminalService,
	opts: {
		readonly command: string;
		readonly cwd?: string;
		readonly title?: string;
		readonly timeoutMs?: number;
		readonly lifetime?: DroxShellLifetime;
		readonly terminalId?: string;
		/** Fenêtre Agents : le terminal visible est un onglet éditeur, pas le panneau. */
		readonly editorTerminal?: boolean;
	},
): Promise<IDroxBashExecResult | undefined> {
	const started = Date.now();
	const timeoutMs = clampDroxBashTimeoutMs(opts.timeoutMs);
	const marker = createDroxBashStdoutMarker();
	const wrapped = wrapDroxBashCommandWithMarker(opts.command, marker, isWindows);

	let instance;
	try {
		instance = await acquireDroxShell(
			terminalService,
			opts.cwd,
			opts.lifetime ?? 'run',
			opts.terminalId,
			opts.editorTerminal ? TerminalLocation.Editor : TerminalLocation.Panel,
		);
		terminalService.setActiveInstance(instance);
		await terminalService.revealTerminal(instance, true);
		await waitForDroxAgentShellReady(instance);
	} catch {
		return undefined;
	}

	const store = new DisposableStore();
	return new Promise<IDroxBashExecResult | undefined>((resolve) => {
		const active: IActiveIdeBashRun = {
			command: opts.command,
			marker,
			started,
			instance,
			settled: false,
			settle: (result) => {
				if (active.settled) {
					return;
				}
				active.settled = true;
				setActiveIdeBashRun(undefined);
				store.dispose();
				resolve(result);
				if ((opts.lifetime ?? 'run') !== 'persist') {
					void releaseDroxRunShell(instance);
				}
			},
		};
		setActiveIdeBashRun(active);

		void (async () => {
			try {
				// Snapshot AFTER shell-ready so banner is in `before`, not in delta.
				const bufferBefore = collectRecentBuffer(instance);
				const detection = instance.capabilities.get(TerminalCapability.CommandDetection);
				if (detection) {
					store.add(detection.onCommandFinished(cmd => {
						// Ignore unrelated finishes (stale SI / prior line). Prefer
						// marker; also accept cmdline that contains the user command.
						const raw = cmd.getOutput() ?? '';
						const cmdline = typeof cmd.command === 'string' ? cmd.command : '';
						const matchesMarker = raw.includes(marker) || cmdline.includes(marker);
						const matchesUserCmd = opts.command.length > 0 && cmdline.includes(opts.command);
						if (!matchesMarker && !matchesUserCmd) {
							return;
						}
						void (async () => {
							let stdout = '';
							for (let i = 0; i < SI_SETTLE_TRIES; i++) {
								if (active.settled) {
									return;
								}
								await timeout(SI_SETTLE_POLL_MS);
								if (active.settled) {
									return;
								}
								stdout = isolateDroxBashCapturedStdout(
									raw,
									marker,
									bufferBefore,
									collectRecentBuffer(instance),
								);
								if (stdout) {
									break;
								}
							}
							if (active.settled) {
								return;
							}
							active.settle({
								command: opts.command,
								exit_code: cmd.exitCode ?? null,
								stdout,
								stderr: '',
								timed_out: false,
								duration_ms: Date.now() - started,
								terminal_instance_id: instance.instanceId,
								error: undefined,
							});
						})();
					}));
				}

				// Wall-clock BEFORE runCommand — SI wait for a clean prompt used to
				// block forever (O/N / More?) and our old timer never armed.
				const wallHandle = setTimeout(() => {
					if (active.settled) {
						return;
					}
					const persist = (opts.lifetime ?? 'run') === 'persist';
					if (!persist) {
						void interruptTerminal(instance);
					}
					active.settle({
						command: opts.command,
						exit_code: null,
						stdout: isolateDroxBashCapturedStdout(
							'',
							marker,
							bufferBefore,
							collectRecentBuffer(instance),
						),
						stderr: '',
						timed_out: true,
						duration_ms: Date.now() - started,
						terminal_instance_id: instance.instanceId,
						error: droxBashTimeoutMessage(timeoutMs),
						background: persist,
					});
				}, timeoutMs);
				store.add({ dispose: () => clearTimeout(wallHandle) });

				// Live card output: poll buffer after marker while Running.
				let lastLive = '';
				const publishLive = () => {
					if (active.settled) {
						return;
					}
					const text = isolateDroxBashCapturedStdout(
						'',
						marker,
						bufferBefore,
						collectRecentBuffer(instance),
					);
					if (text === lastLive) {
						return;
					}
					lastLive = text;
					emitDroxBashLiveOutput({ text, command: opts.command });
				};
				const liveHandle = setInterval(publishLive, LIVE_OUTPUT_POLL_MS);
				store.add({ dispose: () => clearInterval(liveHandle) });

				// Ctrl+C and closing the panel must end tool/exec. The process
				// dying alone does not: command detection often never emits a
				// matching finish (Windows "Terminate batch job (Y/N)?").
				const settleUserStop = () => {
					if (active.settled) {
						return;
					}
					publishLive();
					active.settle({
						command: opts.command,
						exit_code: null,
						stdout: isolateDroxBashCapturedStdout(
							'',
							marker,
							bufferBefore,
							collectRecentBuffer(instance),
						),
						stderr: '',
						timed_out: false,
						duration_ms: Date.now() - started,
						terminal_instance_id: instance.instanceId,
						error: DROX_BASH_USER_STOPPED,
						skipped: true,
					});
				};
				store.add(instance.onDidInputData(data => {
					if (data.includes('\u0003')) {
						settleUserStop();
					}
				}));
				store.add(instance.onDisposed(() => settleUserStop()));

				try {
					await instance.runCommand(wrapped, true);
				} catch {
					/* terminal may be disposed mid-wait */
				}
				publishLive();

				if (active.settled) {
					return;
				}

				if (!detection) {
					while (!active.settled) {
						publishLive();
						if (!instance.hasChildProcesses) {
							active.settle({
								command: opts.command,
								exit_code: 0,
								stdout: isolateDroxBashCapturedStdout(
									'',
									marker,
									bufferBefore,
									collectRecentBuffer(instance),
								),
								stderr: '',
								timed_out: false,
								duration_ms: Date.now() - started,
								terminal_instance_id: instance.instanceId,
								error: undefined,
							});
							return;
						}
						await timeout(LIVE_OUTPUT_POLL_MS);
					}
					return;
				}

				// CommandDetection often never emits a matching finish after the
				// process is already back at the prompt (phantom shell).
				let sawExecuting = false;
				while (!active.settled) {
					await timeout(LIVE_OUTPUT_POLL_MS);
					publishLive();
					if (active.settled) {
						return;
					}
					if (detection.executingCommand) {
						sawExecuting = true;
						continue;
					}
					const backAtPrompt = sawExecuting && collectRecentBuffer(instance).includes(marker);
					if (!backAtPrompt) {
						continue;
					}
					active.settle({
						command: opts.command,
						exit_code: null,
						stdout: isolateDroxBashCapturedStdout(
							'',
							marker,
							bufferBefore,
							collectRecentBuffer(instance),
						),
						stderr: '',
						timed_out: false,
						duration_ms: Date.now() - started,
						terminal_instance_id: instance.instanceId,
						error: DROX_BASH_PROMPT_RETURNED,
					});
				}
			} catch {
				if (!active.settled) {
					setActiveIdeBashRun(undefined);
					store.dispose();
					resolve(undefined);
				}
			}
		})();
	});
}
