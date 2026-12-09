/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { clampDroxNumCtx, formatDroxContextUsageStat } from './droxNumCtx.js';
import { DROX_DEFAULT_NUM_CTX } from './droxProductDefaults.js';

export interface IDroxChatUiStatsSnapshot {
	readonly totalIn: number;
	readonly totalOut: number;
	readonly ctx: number;
	/** Fenêtre `num_ctx` du dernier event jauge ; 0 = fallback settings. */
	readonly ctxMax: number;
}

export function formatDroxCycleElapsed(ms: number): string {
	const totalSec = Math.max(0, Math.floor(Number(ms) / 1000));
	const h = Math.floor(totalSec / 3600);
	const m = Math.floor((totalSec % 3600) / 60);
	const s = totalSec % 60;
	const pad = (n: number): string => String(n).padStart(2, '0');
	return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function formatDroxContextUsageStatFromConfig(
	usedTokens: number,
	numCtx: unknown,
): string {
	const max = clampDroxNumCtx(
		typeof numCtx === 'number' && Number.isFinite(numCtx) ? numCtx : DROX_DEFAULT_NUM_CTX,
	);
	return formatDroxContextUsageStat(usedTokens, max);
}

export function readDroxContextGauge(ev: Record<string, unknown>): { used: number; max: number } | undefined {
	const used = Number(ev.used ?? ev.parent_tokens ?? ev.parentTokens ?? 0);
	const max = Number(ev.max ?? 0);
	if (!Number.isFinite(used) || used <= 0) {
		return undefined;
	}
	return {
		used,
		max: Number.isFinite(max) && max > 0 ? max : 0,
	};
}

/** Dernière jauge enregistrée dans le journal UI (`kind: context`). */
export function lastContextGaugeFromUiReplay(
	messages: readonly { readonly kind?: string; readonly tokensUsed?: number; readonly ctxMax?: number }[],
): { used: number; max: number } | undefined {
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i];
		if (message.kind !== 'context') {
			continue;
		}
		const used = Number(message.tokensUsed ?? 0);
		const max = Number(message.ctxMax ?? 0);
		if (Number.isFinite(used) && used > 0) {
			return { used, max: Number.isFinite(max) && max > 0 ? max : 0 };
		}
	}
	return undefined;
}
