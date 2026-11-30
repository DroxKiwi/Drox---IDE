/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { URI } from '../../../../../base/common/uri.js';
import { IFileService } from '../../../../../platform/files/common/files.js';
import { parseDroxSdtcmDisplay } from './droxSdtcmDisplay.js';

export function droxSdtcmPinPaths(pins: readonly string[]): string[] {
	const paths: string[] = [];
	for (const id of pins) {
		const path = droxSdtcmPinPath(id);
		if (path && !paths.includes(path)) {
			paths.push(path);
		}
	}
	return paths;
}

export function droxSdtcmPinPath(id: string): string | undefined {
	if (id.startsWith('file:')) {
		return id.slice('file:'.length) || undefined;
	}
	if (id.startsWith('folder:')) {
		const folder = id.slice('folder:'.length);
		if (!folder || folder === '(root)') {
			return '.';
		}
		return folder;
	}
	return undefined;
}

export function formatDroxSdtcmPinSystemNote(pins: readonly string[]): string | undefined {
	const paths = droxSdtcmPinPaths(pins);
	if (!paths.length) {
		return undefined;
	}
	return [
		'SDTCM pins — the human marked these places on the shared map.',
		'Stay on these paths for reads and edits unless the task clearly needs another file.',
		...paths.map(path => `- ${path}`),
	].join('\n');
}

export async function readDroxSdtcmPinSystemNote(fileService: IFileService, workspaceFsPath: string): Promise<string | undefined> {
	const uri = URI.joinPath(URI.file(workspaceFsPath), '.drox', 'sdtcm', 'display.json');
	try {
		const file = await fileService.readFile(uri);
		const saved = parseDroxSdtcmDisplay(file.value.toString());
		return saved ? formatDroxSdtcmPinSystemNote(saved.pins) : undefined;
	} catch {
		return undefined;
	}
}
