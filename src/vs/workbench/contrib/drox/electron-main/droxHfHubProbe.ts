/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile } from 'child_process';
import { statfs } from 'fs/promises';
import { cpus, homedir, totalmem } from 'os';
import { promisify } from 'util';
import { bytesToGb, EMPTY_DROX_HF_MACHINE, IDroxHfMachine, mbToGb, parseNvidiaSmiVramMb } from '../common/hfHub/droxHfHubMachine.js';

const execFileAsync = promisify(execFile);

export async function probeDroxHfMachine(ssdFolder?: string): Promise<IDroxHfMachine> {
	try {
		const cpuList = cpus();
		const [vramGb, ssdGb] = await Promise.all([
			probeVramGb(),
			probeSsdGb(ssdFolder || homedir()),
		]);
		return {
			vramGb,
			ramGb: bytesToGb(totalmem()),
			ssdGb,
			cpuName: cpuList[0]?.model?.trim() ?? '',
			cpuCores: cpuList.length,
		};
	} catch {
		return EMPTY_DROX_HF_MACHINE;
	}
}

async function probeVramGb(): Promise<number> {
	try {
		const { stdout } = await execFileAsync('nvidia-smi', ['--query-gpu=memory.total', '--format=csv,noheader,nounits'], {
			timeout: 4000,
			windowsHide: true,
		});
		const gb = mbToGb(parseNvidiaSmiVramMb(String(stdout)));
		if (gb > 0) {
			return gb;
		}
	} catch {
		// no NVIDIA driver / nvidia-smi
	}
	if (process.platform === 'win32') {
		try {
			const { stdout } = await execFileAsync('powershell.exe', [
				'-NoProfile',
				'-Command',
				'(Get-CimInstance Win32_VideoController | Measure-Object -Property AdapterRAM -Sum).Sum',
			], { timeout: 6000, windowsHide: true });
			const bytes = Number(String(stdout).trim());
			return bytesToGb(bytes);
		} catch {
			return 0;
		}
	}
	return 0;
}

async function probeSsdGb(folder: string): Promise<number> {
	try {
		const st = await statfs(folder);
		return bytesToGb(Number(st.bavail) * Number(st.bsize));
	} catch {
		return 0;
	}
}
