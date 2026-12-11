/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize } from '../../../../../nls.js';
import { IMainProcessService } from '../../../../../platform/ipc/common/mainProcessService.js';
import { IOutputService } from '../../../../services/output/common/output.js';
import { ITerminalService } from '../../../terminal/browser/terminal.js';
import {
	DROX_BASH_OUTPUT_CHANNEL_ID,
	DROX_BASH_USER_STOPPED,
	droxBashTimeoutMessage,
	IDroxBashExecResult,
	resolveDroxBashTimeoutMs,
} from '../../common/droxBash.js';
import {
	droxBashResultIsToolError,
} from '../../common/droxBashToolResult.js';
import { DROX_ENGINE_CHANNEL_NAME, DroxEngineCommand } from '../../common/droxIpc.js';
import { IDroxToolExecParams, IDroxToolExecResult } from '../../common/droxClientTools.js';
import { setActiveDroxBashSkipHandle } from './droxActiveBashGate.js';
import {
	forceInterruptDroxAgentTerminal,
	runDroxBashInIdeTerminal,
	skipActiveDroxBashInIdeTerminal,
} from './droxIdeBashTerminal/index.js';

interface IBashInput {
	command: string;
	description?: string;
	timeout_min?: number;
	timeout_ms?: number;
	/** `run` (défaut) ferme le terminal à la fin du run. `persist` le laisse. */
	lifetime?: 'run' | 'persist';
	terminal_id?: string;
}

function parseInput(input: unknown): IBashInput {
	if (!input || typeof input !== 'object') {
		throw new Error('bash: input must be an object');
	}
	const o = input as Record<string, unknown>;
	if (typeof o.command !== 'string') {
		throw new Error('bash: input requires a string `command`');
	}
	const out: IBashInput = { command: o.command };
	if (typeof o.description === 'string') {
		out.description = o.description;
	}
	if (typeof o.timeout_min === 'number' && Number.isFinite(o.timeout_min)) {
		out.timeout_min = o.timeout_min;
	}
	if (typeof o.timeout_ms === 'number' && Number.isFinite(o.timeout_ms)) {
		out.timeout_ms = o.timeout_ms;
	}
	if (o.lifetime === 'persist' || o.lifetime === 'run') {
		out.lifetime = o.lifetime;
	}
	if (typeof o.terminal_id === 'string' && o.terminal_id.trim()) {
		out.terminal_id = o.terminal_id.trim();
	}
	return out;
}

function skippedResult(command: string, started: number): IDroxBashExecResult {
	return {
		command,
		exit_code: null,
		stdout: '',
		stderr: '',
		timed_out: false,
		duration_ms: Date.now() - started,
		error: DROX_BASH_USER_STOPPED,
		skipped: true,
	};
}

export function createDroxBashToolHandler(
	mainProcessService: IMainProcessService,
	outputService: IOutputService,
	terminalService: ITerminalService,
	opts?: {
		readonly isSessionsWindow?: boolean;
		/** Engine one-shot: the user already asked to stop the next bash. */
		readonly takeUserStop?: () => Promise<boolean>;
	},
): (p: IDroxToolExecParams) => Promise<IDroxToolExecResult> {
	const channel = mainProcessService.getChannel(DROX_ENGINE_CHANNEL_NAME);

	return async (p) => {
		const args = parseInput(p.input);
		const command = args.command.trim();
		if (!command) {
			return { output: { error: 'command must not be empty' }, isError: true };
		}
		if (p.planMode) {
			return { output: { error: 'plan mode forbids write operation: bash' }, isError: true };
		}

		const outChannel = outputService.getChannel(DROX_BASH_OUTPUT_CHANNEL_ID);
		const header = `$ ${command}\n# cwd: ${p.workspace ?? '(undefined)'}\n`;
		outChannel?.append(header);

		if (opts?.takeUserStop && await opts.takeUserStop()) {
			return {
				output: {
					error: DROX_BASH_USER_STOPPED,
					skipped: true,
					command,
					stdout: '',
					stderr: '',
				},
				isError: true,
			};
		}

		const started = Date.now();
		const timeoutMs = resolveDroxBashTimeoutMs(args.timeout_min, args.timeout_ms);
		let skipResolve: ((result: IDroxBashExecResult) => void) | undefined;
		const skipPromise = new Promise<IDroxBashExecResult>(resolve => {
			skipResolve = resolve;
		});
		let finished = false;

		setActiveDroxBashSkipHandle({
			skip: async () => {
				if (finished) {
					return false;
				}
				// Unblock the model first. Killing the process can wait on IPC.
				skipResolve?.(skippedResult(command, started));
				const ide = skipActiveDroxBashInIdeTerminal();
				if (!ide) {
					forceInterruptDroxAgentTerminal(terminalService);
				}
				void channel.call<boolean>(DroxEngineCommand.SkipExecBash).catch(() => undefined);
				return true;
			},
		});

		let result: IDroxBashExecResult;
		try {
			const runPromise = (async (): Promise<IDroxBashExecResult> => {
				const r = await runDroxBashInIdeTerminal(terminalService, {
					command,
					cwd: p.workspace,
					title: args.description?.trim() || 'Drox Agent',
					timeoutMs,
					lifetime: args.lifetime ?? 'run',
					terminalId: args.terminal_id,
					editorTerminal: opts?.isSessionsWindow === true,
				});
				if (!r) {
					return {
						command,
						exit_code: null,
						stdout: '',
						stderr: '',
						timed_out: false,
						duration_ms: Date.now() - started,
						error: 'The Drox terminal could not start. Retry the command.',
					};
				}
				return r;
			})();

			result = await Promise.race([runPromise, skipPromise]);
		} finally {
			finished = true;
			setActiveDroxBashSkipHandle(undefined);
		}

		if (result.stdout) {
			outChannel?.append(result.stdout.endsWith('\n') ? result.stdout : `${result.stdout}\n`);
		}
		if (result.stderr) {
			outChannel?.append(result.stderr.endsWith('\n') ? result.stderr : `${result.stderr}\n`);
		}
		if (result.skipped) {
			outChannel?.append(localize('drox.bash.skipped', '[drox] skipped by user\n'));
		} else if (result.timed_out) {
			outChannel?.append(
				localize('drox.bash.timeout', '[drox] {0}\n', result.error || droxBashTimeoutMessage(timeoutMs)),
			);
		} else if (result.error) {
			outChannel?.append(`[drox] ${result.error}\n`);
		} else {
			outChannel?.append(`[drox] exited code=${result.exit_code ?? 'null'} in ${result.duration_ms}ms\n`);
		}

		if (result.error || result.skipped) {
			return {
				output: {
					error: result.error ?? DROX_BASH_USER_STOPPED,
					skipped: Boolean(result.skipped),
					command: result.command,
					stdout: result.stdout,
					stderr: result.stderr,
					duration_ms: result.duration_ms,
					terminal_instance_id: result.terminal_instance_id,
				},
				isError: true,
			};
		}

		return {
			output: {
				command: result.command,
				exit_code: result.exit_code,
				stdout: result.stdout,
				stderr: result.stderr,
				timed_out: result.timed_out,
				duration_ms: result.duration_ms,
				terminal_instance_id: result.terminal_instance_id,
			},
			isError: droxBashResultIsToolError(result),
		};
	};
}
