/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import {
	clampDroxNumCtx,
	DROX_NUM_CTX_CHOICES,
	DROX_NUM_CTX_MAX,
	DROX_NUM_CTX_MIN,
	droxContextFillPercent,
	formatDroxContextUsageStat,
	formatDroxNumCtxLabel,
	isDroxNumCtxPreset,
	normalizeDroxNumCtx,
} from '../../common/droxNumCtx.js';
import {
	formatDroxContextUsageStatFromConfig,
	readDroxContextGauge,
	lastContextGaugeFromUiReplay,
} from '../../common/droxChatUiStatsFormat.js';
import { parseDroxSessionUiStats } from '../../common/droxSession.js';

suite('droxNumCtx', () => {
	test('formatDroxNumCtxLabel', () => {
		assert.strictEqual(formatDroxNumCtxLabel(16_384), '16k');
		assert.strictEqual(formatDroxNumCtxLabel(32_768), '32k');
		assert.strictEqual(formatDroxNumCtxLabel(1_000_000), '1M');
		assert.strictEqual(formatDroxNumCtxLabel(48_000), '47k');
	});

	test('formatDroxContextUsageStat', () => {
		assert.strictEqual(formatDroxContextUsageStat(14_336, 32_768), '14k / 32k (44%)');
		assert.strictEqual(formatDroxContextUsageStat(0, 32_768), '0 / 32k (0%)');
		assert.strictEqual(formatDroxContextUsageStat(32_768, 32_768), '32k / 32k (100%)');
	});

	test('droxContextFillPercent clamps to 100', () => {
		assert.strictEqual(droxContextFillPercent(0, 32_768), 0);
		assert.strictEqual(Math.round(droxContextFillPercent(16_384, 32_768)), 50);
		assert.strictEqual(droxContextFillPercent(40_000, 32_768), 100);
	});

	test('isDroxNumCtxPreset', () => {
		assert.strictEqual(isDroxNumCtxPreset(32_768), true);
		assert.strictEqual(isDroxNumCtxPreset(48_000), false);
	});

	test('clampDroxNumCtx keeps custom values in range', () => {
		assert.strictEqual(clampDroxNumCtx(48_000), 48_000);
		assert.strictEqual(clampDroxNumCtx(100), DROX_NUM_CTX_MIN);
		assert.strictEqual(clampDroxNumCtx(9_000_000), DROX_NUM_CTX_MAX);
		assert.strictEqual(clampDroxNumCtx(undefined), 32_768);
	});

	test('normalizeDroxNumCtx snaps non-preset values', () => {
		for (const choice of DROX_NUM_CTX_CHOICES) {
			assert.strictEqual(normalizeDroxNumCtx(choice), choice);
		}
		assert.strictEqual(normalizeDroxNumCtx(20_000), 16_384);
		assert.strictEqual(normalizeDroxNumCtx(200_000), 262_144);
	});

	test('formatDroxContextUsageStatFromConfig has no source suffix', () => {
		assert.strictEqual(formatDroxContextUsageStatFromConfig(14_336, 32_768), '14k / 32k (44%)');
	});

	test('readDroxContextGauge prefers used/max', () => {
		assert.deepStrictEqual(readDroxContextGauge({ used: 1000, max: 32_768 }), { used: 1000, max: 32_768 });
		assert.deepStrictEqual(readDroxContextGauge({ parent_tokens: 500 }), { used: 500, max: 0 });
		assert.strictEqual(readDroxContextGauge({ used: 0 }), undefined);
	});

	test('lastContextGaugeFromUiReplay keeps the latest context line', () => {
		assert.deepStrictEqual(lastContextGaugeFromUiReplay([
			{ kind: 'context', tokensUsed: 1000, ctxMax: 8192 },
			{ kind: 'append', text: 'x' },
			{ kind: 'context', tokensUsed: 4000, ctxMax: 32768 },
		]), { used: 4000, max: 32768 });
		assert.strictEqual(lastContextGaugeFromUiReplay([{ kind: 'append' }]), undefined);
	});

	test('parseDroxSessionUiStats reads the engine file', () => {
		assert.deepStrictEqual(parseDroxSessionUiStats('{"totalIn":10,"totalOut":2,"ctx":14000}'), {
			totalIn: 10,
			totalOut: 2,
			ctx: 14000,
		});
	});
});
