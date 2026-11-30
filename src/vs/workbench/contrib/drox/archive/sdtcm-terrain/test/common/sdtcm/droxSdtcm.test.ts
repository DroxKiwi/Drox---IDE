/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../../base/test/common/utils.js';
import { droxSdtcmPathIgnored, parseDroxSdtcmIgnore } from '../../../common/sdtcm/droxSdtcmIgnore.js';
import { formatDroxSdtcmPinSystemNote } from '../../../common/sdtcm/droxSdtcmPins.js';
import { emptyDroxSdtcmMap } from '../../../common/sdtcm/droxSdtcmMap.js';
import { frameDroxSdtcmGraph } from '../../../common/sdtcm/droxSdtcmFrame.js';
import { buildDroxSdtcmGraph, IDroxSdtcmGraphNode } from '../../../common/sdtcm/droxSdtcmGraph.js';
import { emptyDroxSdtcmMoveHistory, redoDroxSdtcmMove, rememberDroxSdtcmMove, undoDroxSdtcmMove } from '../../../common/sdtcm/placement/droxSdtcmMoveHistory.js';
import { placeDroxSdtcmGraph } from '../../../common/sdtcm/placement/droxSdtcmPlacement.js';
import { droxSdtcmPathInMapRoot, normalizeDroxSdtcmMapRoot, tallyDroxSdtcmFolders } from '../../../common/sdtcm/droxSdtcmMapRoot.js';
import { applyDroxSdtcmTrackNotification, emptyDroxSdtcmTrack, relativizeDroxSdtcmTrackPath, resolveDroxSdtcmTrackNode } from '../../../common/sdtcm/track/droxSdtcmTrack.js';

suite('Drox SDTCM terrain', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('a bare name ignores a segment anywhere and a path starts at the root', () => {
		const patterns = parseDroxSdtcmIgnore('# note\n\nnode_modules\n.env.*\nsrc/generated\n');
		assert.strictEqual(droxSdtcmPathIgnored('pkg/node_modules/left.py', patterns), true);
		assert.strictEqual(droxSdtcmPathIgnored('.env.local', patterns), true);
		assert.strictEqual(droxSdtcmPathIgnored('src/generated/out.py', patterns), true);
		assert.strictEqual(droxSdtcmPathIgnored('src/app.py', patterns), false);
		assert.strictEqual(droxSdtcmPathIgnored('other/src/generated/out.py', patterns), false);
	});

	test('folders contain files from the disk tree', () => {
		const graph = buildDroxSdtcmGraph(emptyDroxSdtcmMap(), ['a/main.py', 'b/util.py']);
		assert.strictEqual(graph.nodes.filter(node => node.kind === 'folder').length, 2);
		assert.strictEqual(graph.nodes.filter(node => node.kind === 'file').length, 2);
		assert.strictEqual(graph.nodes.filter(node => node.kind === 'brick').length, 0);
		assert.strictEqual(graph.edges.length, 0);
		const file = graph.nodes.find(node => node.id === 'file:a/main.py');
		const folder = graph.nodes.find(node => node.id === 'folder:a');
		assert.ok(file && folder);
		assert.ok(contains(folder, file));
	});

	test('a folder sits inside the folder that contains it', () => {
		const graph = buildDroxSdtcmGraph(emptyDroxSdtcmMap(), [
			'src/app/page.tsx',
			'src/components/landing/Hero.tsx',
		]);
		const src = graph.nodes.find(node => node.id === 'folder:src');
		const app = graph.nodes.find(node => node.id === 'folder:src/app');
		const components = graph.nodes.find(node => node.id === 'folder:src/components');
		const landing = graph.nodes.find(node => node.id === 'folder:src/components/landing');
		const heroFile = graph.nodes.find(node => node.id === 'file:src/components/landing/Hero.tsx');
		assert.ok(src && app && components && landing && heroFile);
		assert.ok(contains(src, app) && contains(src, components) && contains(components, landing));
		assert.ok(contains(landing, heroFile));
		const placed = placeDroxSdtcmGraph(graph);
		const placedSrc = placed.nodes.find(node => node.id === 'folder:src');
		const placedLanding = placed.nodes.find(node => node.id === 'folder:src/components/landing');
		assert.ok(placedSrc && placedLanding && contains(placedSrc, placedLanding));
	});

	test('ctrl+z puts a folder back and ctrl+y moves it again', () => {
		let history = rememberDroxSdtcmMove(emptyDroxSdtcmMoveHistory(), {
			id: 'folder:src',
			before: { x: 0, y: 0 },
			after: { x: 40, y: 12 },
		});
		const undone = undoDroxSdtcmMove(history);
		assert.ok(undone);
		assert.deepStrictEqual(undone.move.before, { x: 0, y: 0 });
		const redone = redoDroxSdtcmMove(undone.history);
		assert.ok(redone);
		assert.deepStrictEqual(redone.move.after, { x: 40, y: 12 });
		history = rememberDroxSdtcmMove(undone.history, {
			id: 'folder:src',
			before: { x: 0, y: 0 },
			after: { x: 8, y: 8 },
		});
		assert.strictEqual(history.redo.length, 0);
	});

	test('the frame keeps the large folders and the files under the camera', () => {
		const folder = box('folder:src', 'folder', 0, 0, 4000, 3000);
		const near = box('file:src/a.ts', 'file', 20, 40, 168, 46);
		const far = box('file:src/z.ts', 'file', 50000, 40, 168, 46);
		const graph = { nodes: [folder, near, far], edges: [{ from: 'file:src/a.ts', to: 'file:src/z.ts' }] };
		const wide = frameDroxSdtcmGraph(graph, { panX: 0, panY: 0, zoom: 0.01, viewWidth: 800, viewHeight: 600 });
		assert.deepStrictEqual(wide.nodes.map(node => node.id), ['folder:src']);
		assert.strictEqual(wide.edges.length, 0);
		const close = frameDroxSdtcmGraph(graph, { panX: -10, panY: -10, zoom: 1, viewWidth: 400, viewHeight: 400 });
		assert.ok(close.nodes.some(node => node.id === 'file:src/a.ts'));
		assert.ok(!close.nodes.some(node => node.id === 'file:src/z.ts'));
		const many = Array.from({ length: 600 }, (_value, index) => box(`folder:f${index}`, 'folder', index * 10, 0, 200, 200));
		const budget = frameDroxSdtcmGraph({ nodes: many, edges: [] }, { panX: 0, panY: 0, zoom: 1, viewWidth: 8000, viewHeight: 800 });
		assert.ok(budget.nodes.length <= 480);
	});

	test('map root stays inside the folder', () => {
		assert.strictEqual(normalizeDroxSdtcmMapRoot(''), '');
		assert.strictEqual(normalizeDroxSdtcmMapRoot('  ./src/app/ '), 'src/app');
		assert.strictEqual(normalizeDroxSdtcmMapRoot('src\\app\\'), 'src/app');
		assert.strictEqual(normalizeDroxSdtcmMapRoot('..'), undefined);
		assert.strictEqual(normalizeDroxSdtcmMapRoot('src/../app'), undefined);
		assert.strictEqual(normalizeDroxSdtcmMapRoot('C:/repo'), undefined);
		const folders = tallyDroxSdtcmFolders(['src/app/a.ts', 'src/app/b.ts', 'src/c.ts', 'top.ts']);
		assert.deepStrictEqual(folders, [
			{ path: '', files: 4 },
			{ path: 'src', files: 3 },
			{ path: 'src/app', files: 2 },
		]);
		assert.strictEqual(droxSdtcmPathInMapRoot('src/app/a.ts', 'src/app'), true);
		assert.strictEqual(droxSdtcmPathInMapRoot('src', 'src/app'), false);
		assert.strictEqual(droxSdtcmPathInMapRoot('src/app', ''), true);
		assert.strictEqual(droxSdtcmPathInMapRoot('docs/a.md', ['src', 'docs']), true);
		assert.strictEqual(droxSdtcmPathInMapRoot('lib/a.ts', ['src', 'docs']), false);
		assert.strictEqual(droxSdtcmPathInMapRoot('src/a.ts', []), true);
	});

	test('agent tools light the closest file or folder on the map', () => {
		assert.strictEqual(relativizeDroxSdtcmTrackPath('C:/repo/src/a.ts', 'C:/repo'), 'src/a.ts');
		assert.strictEqual(relativizeDroxSdtcmTrackPath('src/a.ts', 'C:/repo'), 'src/a.ts');
		assert.strictEqual(relativizeDroxSdtcmTrackPath('C:/repo', 'C:/repo'), '.');
		const ids = new Set(['folder:src', 'file:src/a.ts', 'folder:(root)']);
		assert.strictEqual(resolveDroxSdtcmTrackNode('src/a.ts', ids), 'file:src/a.ts');
		assert.strictEqual(resolveDroxSdtcmTrackNode('src/missing.ts', ids), 'folder:src');
		assert.strictEqual(resolveDroxSdtcmTrackNode('.', ids), 'folder:(root)');
		let state = emptyDroxSdtcmTrack();
		state = applyDroxSdtcmTrackNotification(state, 'agent/event', {
			event: { kind: 'tool_start', id: '1', name: 'file_read', arguments: { paths: ['C:/repo/src/a.ts'] } },
		}, 'C:/repo');
		assert.strictEqual(state.live[0]?.path, 'src/a.ts');
		assert.strictEqual(state.cursor?.path, 'src/a.ts');
		state = applyDroxSdtcmTrackNotification(state, 'agent/event', {
			event: { kind: 'tool_finish', id: '1', output: { path: 'src/a.ts', content: 'ok' } },
		}, 'C:/repo');
		assert.strictEqual(state.cursor?.path, 'src/a.ts');
		state = applyDroxSdtcmTrackNotification(state, 'agent/event', {
			event: { kind: 'tool_start', id: '2', name: 'file_edit', arguments: { file_path: 'src/b.ts' } },
		}, 'C:/repo');
		assert.strictEqual(state.live.some(mark => mark.path === 'src/b.ts' && mark.kind === 'write'), true);
		state = applyDroxSdtcmTrackNotification(state, 'agent/event', {
			event: { kind: 'tool_start', id: '3', name: 'glob', arguments: { pattern: '*', path: 'src' } },
		}, 'C:/repo');
		state = applyDroxSdtcmTrackNotification(state, 'agent/event', {
			event: { kind: 'tool_finish', id: '3', output: { files: ['src/a.ts'], directories: ['src/app'] } },
		}, 'C:/repo');
		assert.ok(state.live.some(mark => mark.path === 'src/a.ts' && mark.kind === 'search'));
		assert.ok(state.live.some(mark => mark.path === 'src/app'));
		state = applyDroxSdtcmTrackNotification(state, 'agent/event', {
			event: { kind: 'tool_start', id: '4', name: 'bash', arguments: { command: 'dir src/lib' } },
		}, 'C:/repo');
		assert.ok(state.live.some(mark => mark.path === 'src/lib' && mark.kind === 'exec'));
		state = applyDroxSdtcmTrackNotification(state, 'agent/done', { status: 'ok' }, 'C:/repo');
		assert.strictEqual(state.live.length, 0);
		assert.strictEqual(state.cursor, undefined);
		assert.ok(state.trail.length > 0);
	});

	test('pins become a system note for the next agent.run', () => {
		assert.strictEqual(formatDroxSdtcmPinSystemNote([]), undefined);
		const note = formatDroxSdtcmPinSystemNote(['file:src/a.ts', 'folder:src']);
		assert.ok(note?.includes('- src/a.ts'));
		assert.ok(note?.includes('- src'));
	});
});

function box(id: string, kind: IDroxSdtcmGraphNode['kind'], x: number, y: number, w: number, h: number): IDroxSdtcmGraphNode {
	return { id, label: id, kind, x, y, w, h, lines: [] };
}

function contains(outer: { x: number; y: number; w: number; h: number }, inner: { x: number; y: number; w: number; h: number }): boolean {
	return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}
