/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../../base/test/common/utils.js';
import {
	buildDroxHfHubSearchUrl,
	ggufQuantFromPath,
	buildDroxHfHubResolveUrl,
	expandDroxHfGgufShardPaths,
	ollamaHfModelName,
	parseDroxHfHubGgufFiles,
	parseDroxHfHubSearchHits,
	parseOllamaPullProgressLine,
	rateDroxHfFileFit,
	vramGbToBytes,
} from '../../../common/hfHub/droxHfHubApi.js';
import { EMPTY_DROX_HF_MACHINE, parseNvidiaSmiVramMb, rateDroxHfMachineFit } from '../../../common/hfHub/droxHfHubMachine.js';

suite('droxHfHubApi', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('search url filters GGUF and expands fields', () => {
		const url = buildDroxHfHubSearchUrl('qwen coder', 'thisPc', 20);
		assert.ok(url.includes('filter=gguf'));
		assert.ok(url.includes('search=qwen'));
		assert.ok(url.includes('expand'));
		assert.ok(url.includes('sort=downloads'));
	});

	test('drops non-LLM pipeline tags', () => {
		const hits = parseDroxHfHubSearchHits([
			{ id: 'keep/me', downloads: 1, pipeline_tag: 'text-generation' },
			{ id: 'drop/me', downloads: 9, pipeline_tag: 'text-to-image' },
		]);
		assert.deepStrictEqual(hits.map(h => h.repo), ['keep/me']);
	});

	test('quant and ollama hf.co name', () => {
		assert.strictEqual(ggufQuantFromPath('Foo-Q4_K_M.gguf'), 'Q4_K_M');
		assert.strictEqual(ollamaHfModelName('bartowski/Foo', 'Foo-Q4_K_M.gguf'), 'hf.co/bartowski/Foo:Q4_K_M');
		assert.ok(buildDroxHfHubResolveUrl('bartowski/Foo', 'sub/Foo-Q4_K_M.gguf').endsWith('/bartowski/Foo/resolve/main/sub/Foo-Q4_K_M.gguf'));
		assert.deepStrictEqual(
			expandDroxHfGgufShardPaths('m-00001-of-00002.gguf', 2),
			['m-00001-of-00002.gguf', 'm-00002-of-00002.gguf'],
		);
	});

	test('fit uses VRAM then RAM; SSD and weak CPU can veto', () => {
		const vram = vramGbToBytes(8);
		assert.strictEqual(rateDroxHfFileFit(vram * 0.5, vram), 'fits');
		assert.strictEqual(rateDroxHfFileFit(vram, vram), 'tight');
		const pc = { vramGb: 8, ramGb: 32, ssdGb: 200, cpuName: 'Ryzen', cpuCores: 8 };
		assert.strictEqual(rateDroxHfMachineFit(vram * 2, pc), 'offload');
		assert.strictEqual(rateDroxHfMachineFit(vramGbToBytes(500), pc), 'no');
		assert.strictEqual(rateDroxHfMachineFit(vramGbToBytes(12), { ...pc, ssdGb: 4 }), 'no');
		assert.strictEqual(rateDroxHfMachineFit(vramGbToBytes(12), { ...pc, cpuCores: 2 }), 'no');
		assert.strictEqual(parseNvidiaSmiVramMb('8192\n4096\n'), 12288);
	});

	test('collapses GGUF shards', () => {
		const files = parseDroxHfHubGgufFiles([
			{ path: 'm-00001-of-00002.gguf', size: 10 },
			{ path: 'm-00002-of-00002.gguf', size: 15 },
			{ path: 'mmproj-F16.gguf', size: 1 },
		], EMPTY_DROX_HF_MACHINE);
		assert.strictEqual(files.length, 1);
		assert.strictEqual(files[0]!.size, 25);
		assert.strictEqual(files[0]!.shards, 2);
	});

	test('parses ollama pull NDJSON', () => {
		const line = parseOllamaPullProgressLine('{"status":"pulling","completed":10,"total":100}');
		assert.strictEqual(line?.completed, 10);
		assert.strictEqual(parseOllamaPullProgressLine('{"error":"nope"}')?.error, 'nope');
	});
});
