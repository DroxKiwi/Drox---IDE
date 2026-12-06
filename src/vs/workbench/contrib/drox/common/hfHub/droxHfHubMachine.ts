/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export type DroxHfFit = 'fits' | 'tight' | 'offload' | 'no' | 'unknown';

export interface IDroxHfMachine {
	readonly vramGb: number;
	readonly ramGb: number;
	readonly ssdGb: number;
	readonly cpuName: string;
	readonly cpuCores: number;
}

export const EMPTY_DROX_HF_MACHINE: IDroxHfMachine = {
	vramGb: 0,
	ramGb: 0,
	ssdGb: 0,
	cpuName: '',
	cpuCores: 0,
};

export function parseDroxHfMachine(raw: unknown): IDroxHfMachine | undefined {
	if (!raw || typeof raw !== 'object') {
		return undefined;
	}
	const rec = raw as Record<string, unknown>;
	const num = (key: string): number => {
		const v = rec[key];
		return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
	};
	return {
		vramGb: num('vramGb'),
		ramGb: num('ramGb'),
		ssdGb: num('ssdGb'),
		cpuName: typeof rec.cpuName === 'string' ? rec.cpuName : '',
		cpuCores: Math.round(num('cpuCores')),
	};
}

export function gbToBytes(gb: number): number {
	if (!Number.isFinite(gb) || gb <= 0) {
		return 0;
	}
	return Math.round(gb * 1024 * 1024 * 1024);
}

/** RAM left for the OS / IDE (~30%). */
function usableRamBytes(ramGb: number): number {
	return Math.round(gbToBytes(ramGb) * 0.7);
}

/**
 * GPU-first, then RAM offload, SSD must hold the file, weak CPUs cannot run huge offload.
 */
export function rateDroxHfMachineFit(sizeBytes: number, machine: IDroxHfMachine): DroxHfFit {
	if (sizeBytes <= 0) {
		return 'unknown';
	}
	const vram = gbToBytes(machine.vramGb);
	const ram = usableRamBytes(machine.ramGb);
	const ssd = gbToBytes(machine.ssdGb);
	const cores = machine.cpuCores;
	if (ssd > 0 && sizeBytes > ssd) {
		return 'no';
	}
	if (vram > 0) {
		if (sizeBytes * 1.15 <= vram) {
			return 'fits';
		}
		if (sizeBytes <= vram) {
			return 'tight';
		}
		if (sizeBytes <= vram + ram) {
			return offloadOrNo(sizeBytes, cores);
		}
		return 'no';
	}
	if (ram > 0) {
		if (sizeBytes * 1.15 <= ram) {
			return cores >= 4 ? 'fits' : 'tight';
		}
		if (sizeBytes <= ram) {
			return offloadOrNo(sizeBytes, cores);
		}
	}
	if (!vram && !ram) {
		return 'unknown';
	}
	return 'no';
}

function offloadOrNo(sizeBytes: number, cores: number): DroxHfFit {
	if (cores > 0 && cores < 4 && sizeBytes > gbToBytes(8)) {
		return 'no';
	}
	return 'offload';
}

export function droxHfFitSortScore(fit: DroxHfFit, sizeBytes: number, cpuCores: number): number {
	const base =
		fit === 'fits' ? 0
			: fit === 'tight' ? 100
				: fit === 'offload' ? 200
					: fit === 'no' ? 300
						: 400;
	const cpuPenalty = fit === 'offload' ? Math.max(0, 16 - Math.max(cpuCores, 0)) * 2 : 0;
	return base + cpuPenalty + sizeBytes / 1e12;
}

export function parseNvidiaSmiVramMb(stdout: string): number {
	let mb = 0;
	for (const line of stdout.split(/\r?\n/)) {
		const n = Number(line.trim().replace(/[^\d.]/g, ''));
		if (Number.isFinite(n) && n > 0) {
			mb += n;
		}
	}
	return mb;
}

export function mbToGb(mb: number): number {
	if (!Number.isFinite(mb) || mb <= 0) {
		return 0;
	}
	return Math.round((mb / 1024) * 10) / 10;
}

export function bytesToGb(bytes: number): number {
	if (!Number.isFinite(bytes) || bytes <= 0) {
		return 0;
	}
	return Math.round((bytes / (1024 * 1024 * 1024)) * 10) / 10;
}

export function bestDroxHfFit(fits: readonly DroxHfFit[]): DroxHfFit {
	const rank: Record<DroxHfFit, number> = { fits: 0, tight: 1, offload: 2, no: 3, unknown: 4 };
	let best: DroxHfFit = 'unknown';
	for (const fit of fits) {
		if (rank[fit] < rank[best]) {
			best = fit;
		}
	}
	return best;
}
