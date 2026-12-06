/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { droxHfFitSortScore, DroxHfFit, IDroxHfMachine, rateDroxHfMachineFit } from './droxHfHubMachine.js';
export type { DroxHfFit };

export const DROX_HF_HUB_ORIGIN = 'https://huggingface.co';
export const DROX_HF_HUB_USER_AGENT = 'Drox-IDE/1.6.13 (+https://github.com/DroxKiwi/Drox---IDE)';

export type DroxHfHubSort = 'thisPc' | 'downloads' | 'lastModified' | 'likes' | 'trendingScore';

export interface IDroxHfHubSearchHit {
	readonly repo: string;
	readonly downloads: number;
	readonly likes: number;
	readonly gated: boolean;
	readonly updated: string;
	readonly pipelineTag: string;
}

export interface IDroxHfHubGgufFile {
	readonly path: string;
	readonly size: number;
	readonly shards: number;
	readonly quant: string | undefined;
	readonly fit: DroxHfFit;
}

const NOT_LLM = new Set([
	'text-to-image',
	'image-to-image',
	'text-to-video',
	'image-to-video',
	'text-to-speech',
	'text-to-audio',
	'automatic-speech-recognition',
	'audio-classification',
	'audio-to-audio',
	'voice-activity-detection',
	'image-segmentation',
	'object-detection',
	'depth-estimation',
]);

export function isDroxHfHubLlmPipelineTag(tag: string | undefined): boolean {
	if (!tag) {
		return true;
	}
	return !NOT_LLM.has(tag);
}

export function buildDroxHfHubSearchUrl(query: string, sort: DroxHfHubSort, limit: number): string {
	const params = new URLSearchParams();
	params.set('filter', 'gguf');
	params.set('limit', String(Math.max(1, Math.min(limit, 100))));
	params.set('direction', '-1');
	params.set('sort', sort === 'thisPc' ? 'downloads' : sort);
	params.append('expand[]', 'downloads');
	params.append('expand[]', 'likes');
	params.append('expand[]', 'lastModified');
	params.append('expand[]', 'gated');
	params.append('expand[]', 'pipeline_tag');
	const q = query.trim();
	if (q) {
		params.set('search', q);
	}
	return `${DROX_HF_HUB_ORIGIN}/api/models?${params.toString()}`;
}

export function buildDroxHfHubTreeUrl(repo: string): string {
	return `${DROX_HF_HUB_ORIGIN}/api/models/${encodeURI(repo)}/tree/main`;
}

export function parseDroxHfHubSearchHits(raw: unknown): IDroxHfHubSearchHit[] {
	if (!Array.isArray(raw)) {
		return [];
	}
	const out: IDroxHfHubSearchHit[] = [];
	for (const item of raw) {
		if (!item || typeof item !== 'object') {
			continue;
		}
		const rec = item as Record<string, unknown>;
		const repo = typeof rec.id === 'string' ? rec.id : '';
		if (!repo) {
			continue;
		}
		const pipelineTag = typeof rec.pipeline_tag === 'string' ? rec.pipeline_tag : '';
		if (!isDroxHfHubLlmPipelineTag(pipelineTag)) {
			continue;
		}
		out.push({
			repo,
			downloads: typeof rec.downloads === 'number' ? rec.downloads : 0,
			likes: typeof rec.likes === 'number' ? rec.likes : 0,
			gated: Boolean(rec.gated),
			updated: typeof rec.lastModified === 'string' ? rec.lastModified.slice(0, 10) : '',
			pipelineTag,
		});
	}
	return out;
}

export function ggufQuantFromPath(path: string): string | undefined {
	const base = path.split(/[/\\]/).pop() ?? path;
	const match = base.match(/[-.]((?:IQ|Q)\d+_K[_A-Z0-9]*|(?:IQ|Q)\d+_[01]|F16|F32|BF16)\.gguf$/i);
	return match?.[1]?.toUpperCase();
}

export function rateDroxHfFileFit(sizeBytes: number, vramBytes: number): DroxHfFit {
	return rateDroxHfMachineFit(sizeBytes, {
		vramGb: vramBytes / (1024 * 1024 * 1024),
		ramGb: 0,
		ssdGb: 0,
		cpuName: '',
		cpuCores: 0,
	});
}

export function vramGbToBytes(gb: number): number {
	if (!Number.isFinite(gb) || gb <= 0) {
		return 0;
	}
	return Math.round(gb * 1024 * 1024 * 1024);
}

export function formatDroxHfBytes(size: number): string {
	if (size <= 0) {
		return '—';
	}
	const gb = size / (1024 * 1024 * 1024);
	if (gb >= 1) {
		return `${gb.toFixed(1)} GB`;
	}
	const mb = size / (1024 * 1024);
	return `${mb.toFixed(0)} MB`;
}

export function ollamaHfModelName(repo: string, path: string): string {
	const quant = ggufQuantFromPath(path);
	return quant ? `hf.co/${repo}:${quant}` : `hf.co/${repo}`;
}

export function buildDroxHfHubResolveUrl(repo: string, filePath: string): string {
	const segs = filePath.split('/').filter(Boolean).map(s => encodeURIComponent(s)).join('/');
	return `${DROX_HF_HUB_ORIGIN}/${repo}/resolve/main/${segs}`;
}

export function expandDroxHfGgufShardPaths(path: string, shards: number): string[] {
	if (shards <= 1) {
		return [path];
	}
	const match = path.match(/^(.*-)(\d{5})-of-(\d{5})(\.gguf)$/i);
	if (!match) {
		return [path];
	}
	const prefix = match[1]!;
	const of = match[3]!;
	const ext = match[4]!;
	const out: string[] = [];
	for (let i = 1; i <= shards; i++) {
		out.push(`${prefix}${String(i).padStart(5, '0')}-of-${of}${ext}`);
	}
	return out;
}

interface IRawTreeEntry {
	readonly path?: unknown;
	readonly size?: unknown;
	readonly lfs?: { readonly size?: unknown };
}

function treeEntrySize(entry: IRawTreeEntry): number {
	if (typeof entry.size === 'number' && entry.size > 0) {
		return entry.size;
	}
	if (entry.lfs && typeof entry.lfs.size === 'number') {
		return entry.lfs.size;
	}
	return 0;
}

function isMmproj(path: string): boolean {
	return /mmproj/i.test(path);
}

export function parseDroxHfHubGgufFiles(raw: unknown, machine: IDroxHfMachine): IDroxHfHubGgufFile[] {
	if (!Array.isArray(raw)) {
		return [];
	}
	const shardTotals = new Map<string, { size: number; first: string; n: number }>();
	const singles: { path: string; size: number }[] = [];
	for (const item of raw) {
		if (!item || typeof item !== 'object') {
			continue;
		}
		const rec = item as IRawTreeEntry;
		const path = typeof rec.path === 'string' ? rec.path : '';
		if (!path.toLowerCase().endsWith('.gguf') || isMmproj(path)) {
			continue;
		}
		const size = treeEntrySize(rec);
		const shard = path.match(/-(\d{5})-of-(\d{5})\.gguf$/i);
		if (shard) {
			const key = path.replace(/-\d{5}-of-\d{5}\.gguf$/i, '');
			const agg = shardTotals.get(key) ?? { size: 0, first: path, n: Number(shard[2]) };
			agg.size += size;
			if (shard[1] === '00001') {
				agg.first = path;
			}
			shardTotals.set(key, agg);
		} else {
			singles.push({ path, size });
		}
	}
	const out: IDroxHfHubGgufFile[] = [];
	for (const file of singles) {
		out.push({
			path: file.path,
			size: file.size,
			shards: 1,
			quant: ggufQuantFromPath(file.path),
			fit: rateDroxHfMachineFit(file.size, machine),
		});
	}
	for (const agg of shardTotals.values()) {
		out.push({
			path: agg.first,
			size: agg.size,
			shards: agg.n,
			quant: ggufQuantFromPath(agg.first),
			fit: rateDroxHfMachineFit(agg.size, machine),
		});
	}
	out.sort((a, b) => droxHfFitSortScore(a.fit, a.size, machine.cpuCores) - droxHfFitSortScore(b.fit, b.size, machine.cpuCores));
	return out;
}

export function parseOllamaPullProgressLine(line: string): { status: string; completed?: number; total?: number; error?: string } | undefined {
	const trimmed = line.trim();
	if (!trimmed) {
		return undefined;
	}
	try {
		const rec = JSON.parse(trimmed) as Record<string, unknown>;
		const error = typeof rec.error === 'string' ? rec.error : undefined;
		const status = typeof rec.status === 'string' ? rec.status : (error ? 'error' : '');
		return {
			status,
			completed: typeof rec.completed === 'number' ? rec.completed : undefined,
			total: typeof rec.total === 'number' ? rec.total : undefined,
			error,
		};
	} catch {
		return undefined;
	}
}
