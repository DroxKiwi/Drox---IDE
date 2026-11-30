/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

export type DroxSdtcmTrackKind = 'read' | 'write' | 'search' | 'exec';

export interface IDroxSdtcmTrackMark {
	readonly path: string;
	readonly kind: DroxSdtcmTrackKind;
}

export interface IDroxSdtcmTrackSnapshot {
	readonly live: readonly IDroxSdtcmTrackMark[];
	readonly trail: readonly IDroxSdtcmTrackMark[];
	readonly cursor: IDroxSdtcmTrackMark | undefined;
	readonly label: string;
}

export interface IDroxSdtcmTrackEngine {
	readonly pending: ReadonlyMap<string, IDroxSdtcmTrackMark[]>;
	readonly live: readonly IDroxSdtcmTrackMark[];
	readonly trail: readonly IDroxSdtcmTrackMark[];
	readonly cursor: IDroxSdtcmTrackMark | undefined;
	readonly label: string;
}

const TRAIL = 12;

const TOOL_KIND: Readonly<Record<string, DroxSdtcmTrackKind>> = {
	file_read: 'read',
	lsp: 'read',
	memory_read: 'read',
	workspace_map_read: 'search',
	explore_artifact_read: 'read',
	file_write: 'write',
	file_edit: 'write',
	notebook_edit: 'write',
	delete_path: 'write',
	copy_path: 'write',
	project_rule_write: 'write',
	grep: 'search',
	glob: 'search',
	codebase_search: 'search',
	bash: 'exec',
};

const PATH_KEYS = new Set([
	'path',
	'paths',
	'file_path',
	'filePath',
	'target_file',
	'targetFile',
	'target',
	'source',
	'destination',
	'path_prefix',
	'pathPrefix',
	'uri',
	'file',
	'filename',
	'dir',
	'directory',
	'cwd',
]);

export function emptyDroxSdtcmTrack(): IDroxSdtcmTrackEngine {
	return { pending: new Map(), live: [], trail: [], cursor: undefined, label: '' };
}

export function snapshotDroxSdtcmTrack(state: IDroxSdtcmTrackEngine): IDroxSdtcmTrackSnapshot {
	return { live: state.live, trail: state.trail, cursor: state.cursor, label: state.label };
}

export function droxSdtcmToolKind(name: string): DroxSdtcmTrackKind | undefined {
	const exact = TOOL_KIND[name];
	if (exact) {
		return exact;
	}
	const n = name.toLowerCase();
	if (n.includes('write') || n.includes('edit') || n.includes('delete')) {
		return 'write';
	}
	if (n.includes('grep') || n.includes('glob') || n.includes('search')) {
		return 'search';
	}
	if (n.includes('bash') || n.includes('shell') || n.includes('exec')) {
		return 'exec';
	}
	if (n.includes('read') || n.includes('lsp') || n.includes('open')) {
		return 'read';
	}
	return undefined;
}

export function relativizeDroxSdtcmTrackPath(raw: string, workspace: string): string | undefined {
	let path = raw.trim().replace(/\\/g, '/');
	if (!path) {
		return undefined;
	}
	if ((path.startsWith('"') && path.endsWith('"')) || (path.startsWith('\'') && path.endsWith('\''))) {
		path = path.slice(1, -1);
	}
	const root = workspace.trim().replace(/\\/g, '/').replace(/\/$/, '');
	if (root) {
		const lower = path.toLowerCase();
		const rootLower = root.toLowerCase();
		if (lower === rootLower || lower === `${rootLower}/`) {
			return '.';
		}
		if (lower.startsWith(`${rootLower}/`)) {
			path = path.slice(root.length + 1);
		}
	}
	path = path.replace(/^\.\//, '');
	if (!path || path.split('/').includes('..')) {
		return undefined;
	}
	if (path === '.') {
		return '.';
	}
	return path;
}

export function droxSdtcmToolPaths(name: string, args: unknown): string[] {
	const rec = args && typeof args === 'object' && !Array.isArray(args) ? args as Record<string, unknown> : {};
	const found = collectArgPaths(rec);
	if (name === 'bash' || name === 'shell') {
		const command = typeof rec.command === 'string' ? rec.command : '';
		found.push(...pathsInCommand(command));
	}
	return unique(found);
}

export function droxSdtcmSearchHits(output: unknown): string[] {
	return droxSdtcmOutputHits(output);
}

export function droxSdtcmOutputHits(output: unknown): string[] {
	const hits: string[] = [];
	collectOutputPaths(output, hits, 0);
	if (hits.length) {
		return unique(hits).slice(0, 24);
	}
	const raw = typeof output === 'string' ? output : output == null ? '' : JSON.stringify(output);
	for (const line of raw.split(/\r?\n/)) {
		const match = /^\s*"?([\w@.\-/\\]+\.[\w]+)(?::\d+)?/.exec(line);
		if (match) {
			hits.push(match[1].replace(/\\/g, '/'));
		}
		if (hits.length >= 24) {
			break;
		}
	}
	return unique(hits).slice(0, 24);
}

export function resolveDroxSdtcmTrackNode(path: string, ids: ReadonlySet<string>): string | undefined {
	if (path === '.' || path === '') {
		return ids.has('folder:(root)') ? 'folder:(root)' : undefined;
	}
	const fileId = `file:${path}`;
	if (ids.has(fileId)) {
		return fileId;
	}
	const folderId = `folder:${path}`;
	if (ids.has(folderId)) {
		return folderId;
	}
	let folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
	while (folder) {
		const id = `folder:${folder}`;
		if (ids.has(id)) {
			return id;
		}
		const slash = folder.lastIndexOf('/');
		folder = slash === -1 ? '' : folder.slice(0, slash);
	}
	if (ids.has('folder:(root)')) {
		return 'folder:(root)';
	}
	return undefined;
}

export function applyDroxSdtcmTrackNotification(
	state: IDroxSdtcmTrackEngine,
	method: string,
	params: unknown,
	workspace: string,
): IDroxSdtcmTrackEngine {
	if (method === 'agent/done') {
		return { pending: new Map(), live: [], trail: state.trail, cursor: undefined, label: '' };
	}
	if (method !== 'agent/event') {
		return state;
	}
	const ev = (params as { event?: Record<string, unknown> } | undefined)?.event;
	if (!ev || typeof ev.kind !== 'string') {
		return state;
	}
	if (ev.kind === 'tool_start' || ev.kind === 'subagent_child_tool_start') {
		const name = typeof ev.name === 'string' ? ev.name : '';
		const kind = droxSdtcmToolKind(name) ?? 'read';
		const id = ev.id != null ? String(ev.id) : '';
		const marks = uniqueMarks(
			droxSdtcmToolPaths(name, ev.arguments)
				.map(raw => relativizeDroxSdtcmTrackPath(raw, workspace))
				.filter((path): path is string => !!path)
				.map(path => ({ path, kind })),
		);
		if (!marks.length && !TOOL_KIND[name] && !droxSdtcmToolKind(name)) {
			return state;
		}
		const pending = new Map(state.pending);
		if (id) {
			pending.set(id, marks);
		}
		const live = uniqueMarks([...state.live, ...marks]);
		const trail = pushTrail(state.trail, marks);
		const cursor = marks[marks.length - 1] ?? state.cursor;
		const label = marks[0] ? `${name} ${marks[0].path}` : name;
		return { pending, live, trail, cursor, label };
	}
	if (ev.kind === 'tool_finish' || ev.kind === 'subagent_child_tool_finish') {
		const id = ev.id != null ? String(ev.id) : '';
		const pending = new Map(state.pending);
		const started = id ? pending.get(id) : undefined;
		if (id) {
			pending.delete(id);
		}
		const kind = started?.[0]?.kind ?? 'search';
		const hits = uniqueMarks(
			droxSdtcmOutputHits(ev.output)
				.map(raw => relativizeDroxSdtcmTrackPath(raw, workspace))
				.filter((path): path is string => !!path)
				.map(path => ({ path, kind })),
		);
		const live = uniqueMarks([...[...pending.values()].flat(), ...hits]);
		const trail = pushTrail(state.trail, hits.length ? hits : started ?? []);
		const cursor = live[live.length - 1] ?? hits[hits.length - 1] ?? started?.[started.length - 1] ?? state.cursor;
		return { pending, live, trail, cursor, label: hits[0] ? `${kind} ${hits[0].path}` : state.label };
	}
	return state;
}

function collectArgPaths(rec: Record<string, unknown>): string[] {
	const out: string[] = [];
	for (const [key, value] of Object.entries(rec)) {
		if (!PATH_KEYS.has(key)) {
			continue;
		}
		pushValues(value, out);
	}
	return out;
}

function collectOutputPaths(value: unknown, out: string[], depth: number): void {
	if (depth > 4 || out.length >= 24) {
		return;
	}
	if (typeof value === 'string') {
		if (looksLikePath(value)) {
			out.push(value);
		}
		return;
	}
	if (Array.isArray(value)) {
		for (const item of value) {
			collectOutputPaths(item, out, depth + 1);
		}
		return;
	}
	if (!value || typeof value !== 'object') {
		return;
	}
	const rec = value as Record<string, unknown>;
	for (const key of ['files', 'directories', 'paths', 'matches', 'uris']) {
		if (key in rec) {
			collectOutputPaths(rec[key], out, depth + 1);
		}
	}
	if (typeof rec.path === 'string') {
		out.push(rec.path);
	}
}

function pushValues(value: unknown, out: string[]): void {
	if (typeof value === 'string' && value.trim()) {
		out.push(value.trim());
		return;
	}
	if (Array.isArray(value)) {
		for (const item of value) {
			if (typeof item === 'string' && item.trim()) {
				out.push(item.trim());
			}
		}
	}
}

function pathsInCommand(command: string): string[] {
	const out: string[] = [];
	const quoted = /["']([^"']+)["']/g;
	let match: RegExpExecArray | null;
	while ((match = quoted.exec(command))) {
		if (looksLikePath(match[1])) {
			out.push(match[1]);
		}
	}
	const bare = /(?:^|[\s=])((?:\.{0,2}\/)?[\w.@-]+(?:\/[\w.@-]+)+)/g;
	while ((match = bare.exec(command))) {
		out.push(match[1]);
	}
	return out;
}

function looksLikePath(value: string): boolean {
	const path = value.trim().replace(/\\/g, '/');
	if (!path || path.length > 260) {
		return false;
	}
	return path.includes('/') || path === '.' || /\.[\w]{1,8}$/.test(path);
}

function unique(values: readonly string[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const value of values) {
		if (seen.has(value)) {
			continue;
		}
		seen.add(value);
		out.push(value);
	}
	return out;
}

function uniqueMarks(marks: readonly IDroxSdtcmTrackMark[]): IDroxSdtcmTrackMark[] {
	const seen = new Set<string>();
	const out: IDroxSdtcmTrackMark[] = [];
	for (const mark of marks) {
		const key = `${mark.kind}:${mark.path}`;
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		out.push(mark);
	}
	return out;
}

function pushTrail(trail: readonly IDroxSdtcmTrackMark[], next: readonly IDroxSdtcmTrackMark[]): IDroxSdtcmTrackMark[] {
	if (!next.length) {
		return [...trail];
	}
	return uniqueMarks([...trail, ...next]).slice(-TRAIL);
}
