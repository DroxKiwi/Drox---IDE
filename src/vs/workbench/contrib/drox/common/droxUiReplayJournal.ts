/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { join } from '../../../../base/common/path.js';
import { droxWorkspaceSessionsDir } from './droxWorkspacePaths.js';

/** Fichier journal UI par session (`<workspace>/.drox/sessions/ses_….ui-replay.jsonl`). */
export function droxSessionUiReplayPath(workspaceFsPath: string, sessionId: string): string {
	return join(droxWorkspaceSessionsDir(workspaceFsPath), `${sessionId}.ui-replay.jsonl`);
}

/** Kinds éphémères ou re-synchronisés à l’ouverture — pas rejoués depuis le journal. */
const UI_REPLAY_EXCLUDED_KINDS = new Set<string>([
	'dropHighlight',
	'compact',
	'tabs',
	'sessions',
	'llmModels',
	'modelsLoading',
	'permissionMode',
	'chatReset',
	'state',
	'sessionReplayDone',
	'replayPrepare',
	'sessionHistory',
	'sessionHistoryPageDone',
	'session',
	'memory',
	'appendReferences',
	'pasteCandidate',
	'prefillPrompt',
	'runRevert',
]);

export function shouldRecordDroxUiReplayMessage(message: { readonly kind: string }): boolean {
	return !UI_REPLAY_EXCLUDED_KINDS.has(message.kind);
}

/**
 * Garde les événements avant le `keepUserTurns`-ième message utilisateur
 * (`append` role user). La suite est retirée : le rejeu réécrit ce tour.
 */
export function truncateDroxUiReplayBeforeUserTurn(raw: string, keepUserTurns: number): string {
	return truncateJsonlBeforeNth(raw, keepUserTurns, line => {
		const parsed = parseDroxUiReplayLine(line);
		return parsed?.kind === 'append' && parsed.role === 'user';
	});
}

/** Transcript moteur : lignes JSON `{ message: { role: "user" } }`. */
export function truncateDroxTranscriptBeforeUserTurn(raw: string, keepUserTurns: number): string {
	return truncateJsonlBeforeNth(raw, keepUserTurns, line => {
		const trimmed = line.trim();
		if (!trimmed) {
			return false;
		}
		try {
			const parsed = JSON.parse(trimmed) as { message?: { role?: string }; role?: string };
			return parsed.message?.role === 'user' || parsed.role === 'user';
		} catch {
			return false;
		}
	});
}

function truncateJsonlBeforeNth(raw: string, keepCount: number, isMarker: (line: string) => boolean): string {
	if (keepCount < 0) {
		keepCount = 0;
	}
	const lines = raw.split(/\r?\n/);
	const kept: string[] = [];
	let seen = 0;
	for (const line of lines) {
		if (!line.trim()) {
			continue;
		}
		if (isMarker(line)) {
			if (seen >= keepCount) {
				break;
			}
			seen++;
		}
		kept.push(line);
	}
	if (seen < keepCount) {
		return raw.endsWith('\n') || raw.length === 0 ? raw : `${raw}\n`;
	}
	if (kept.length === 0) {
		return '';
	}
	return `${kept.join('\n')}\n`;
}

export function parseDroxUiReplayLine(line: string): Record<string, unknown> | undefined {
	const trimmed = line.trim();
	if (!trimmed) {
		return undefined;
	}
	try {
		const parsed = JSON.parse(trimmed) as Record<string, unknown>;
		if (parsed && typeof parsed.kind === 'string') {
			return parsed;
		}
	} catch {
		/* ligne corrompue */
	}
	return undefined;
}
