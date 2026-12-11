/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export const DROX_BASH_OUTPUT_CHANNEL_ID = 'droxBash';

/** Cut a stuck or phantom shell. The model raises this with `timeout_min`. */
export const DROX_BASH_DEFAULT_TIMEOUT_MS = 30_000;

/** Ceiling so a bad `timeout_min` cannot park the chat for hours. */
export const DROX_BASH_MAX_TIMEOUT_MIN = 60;

/** Tool result when the user stops a running command. The model reads this. The card does not show it. */
export const DROX_BASH_USER_STOPPED = 'The user stopped this command. Resume the current task without running this command again.';

/** setTimeout ceiling (~24.8d) — platform limit, not a product policy cap. */
const DROX_BASH_TIMEOUT_TIMER_CEILING_MS = 2 ** 31 - 1;

/**
 * Wall-clock limit. `timeout_min` (minutes) wins. Legacy `timeout_ms` still works.
 * Omitted → 30s. Capped at {@link DROX_BASH_MAX_TIMEOUT_MIN}.
 */
export function resolveDroxBashTimeoutMs(timeoutMin: number | undefined, timeoutMs: number | undefined): number {
	if (typeof timeoutMin === 'number' && Number.isFinite(timeoutMin) && timeoutMin > 0) {
		const minutes = Math.min(timeoutMin, DROX_BASH_MAX_TIMEOUT_MIN);
		return clampDroxBashTimeoutMs(minutes * 60_000);
	}
	return clampDroxBashTimeoutMs(timeoutMs);
}

/** Shown to the model when the limit cuts the command. */
export function droxBashTimeoutMessage(limitMs: number): string {
	const seconds = Math.max(1, Math.round(limitMs / 1000));
	const label = seconds >= 60 ? `${Math.round(seconds / 60)} minute(s)` : `${seconds} seconds`;
	return (
		`Shell stopped: the time limit (${label}) was reached before the command finished. ` +
		'The process was interrupted. Captured output is included. ' +
		'If this command needs longer, call bash again with a higher timeout_min (minutes, max 60).'
	);
}

/** Command detection never finished, but the shell is back at the prompt. */
export const DROX_BASH_PROMPT_RETURNED =
	'The shell is back at the prompt and is not still running this command. Command detection did not report a finish. Output above is what was captured. Do not wait on this shell; use this output or start a new command.';

/** Resolve bash wall-clock timeout: omit → default 30s, capped at 60 minutes. */
export function clampDroxBashTimeoutMs(timeoutMs: number | undefined): number {
	const raw = typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
		? timeoutMs
		: DROX_BASH_DEFAULT_TIMEOUT_MS;
	const capMs = DROX_BASH_MAX_TIMEOUT_MIN * 60_000;
	return Math.min(Math.max(1, Math.trunc(raw)), Math.min(capMs, DROX_BASH_TIMEOUT_TIMER_CEILING_MS));
}

export interface IDroxBashExecArgs {

	readonly command: string;

	readonly cwd?: string;

	readonly timeoutMs?: number;

}



export interface IDroxBashExecResult {

	readonly command: string;

	readonly exit_code: number | null;

	readonly stdout: string;

	readonly stderr: string;

	readonly timed_out: boolean;

	readonly duration_ms: number;

	/** IDE panel terminal instance id when run via the shared Drox Agent session. */
	readonly terminal_instance_id?: number;

	readonly error?: string;

	/** True when the user skipped a stuck bash (IDE terminal Ctrl+C or ExecBash kill). */
	readonly skipped?: boolean;

	/** Persist timeout: command still running in the PTY. */
	readonly background?: boolean;

}

/** Identified persist session; missing/blank → always a new PTY. */
export function persistReuseKey(terminalId?: string): string | undefined {
	const t = terminalId?.trim();
	return t ? t : undefined;
}

/**
 * Strip Windows extended-length / UNC prefixes that break `cmd.exe` cwd
 * (dogfood: `\\?\C:\…` → shell lands in `C:\Windows`).
 */
export function sanitizeDroxAgentTerminalCwd(cwd: string | undefined): string | undefined {
	if (!cwd) {
		return undefined;
	}
	let s = cwd.trim();
	if (!s) {
		return undefined;
	}
	// `\\?\UNC\server\share\…` → `\\server\share\…`
	if (s.startsWith('\\\\?\\UNC\\') || s.startsWith('\\\\?\\unc\\')) {
		s = `\\\\${s.slice('\\\\?\\UNC\\'.length)}`;
	} else if (s.startsWith('\\\\?\\')) {
		s = s.slice('\\\\?\\'.length);
	}
	return s;
}

/** Unique line marker so IDE terminal capture can drop prior scrollback (P0). */
export function createDroxBashStdoutMarker(): string {
	return `__DROX_BASH_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}__`;
}

/**
 * Wrap the user command so stdout can be sliced after a known marker.
 * Windows uses the user profile (PowerShell): `Write-Output` then `;`. POSIX uses `printf`.
 */
export function wrapDroxBashCommandWithMarker(
	command: string,
	marker: string,
	windows: boolean,
): string {
	const cmd = command.trim();
	if (!cmd || !marker) {
		return command;
	}
	if (windows) {
		return `Write-Output '${marker}'; ${cmd}`;
	}
	// Single-quoted marker — generator only emits [A-Za-z0-9_].
	return `printf '%s\\n' '${marker}'; ${cmd}`;
}

/**
 * Keep only text after the last marker occurrence. Empty if marker missing
 * (prefer no stdout over stale scrollback).
 */
export function extractStdoutAfterDroxBashMarker(text: string, marker: string): string {
	if (!text || !marker) {
		return '';
	}
	const idx = text.lastIndexOf(marker);
	if (idx < 0) {
		return '';
	}
	return text.slice(idx + marker.length).replace(/^[\r\n]+/, '');
}

