/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { URI } from '../../../../base/common/uri.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { droxSessionChangePathKey } from './droxPathUtil.js';

/**
 * Git roots for Changes UI: **only** the workspace folder itself, and only if
 * it contains `.git`. Nested repos under a non-git parent are ignored — open
 * that child as its own window to see diffs.
 */
export async function discoverGitRoots(
	fileService: IFileService,
	parentFsPath: string,
): Promise<URI[]> {
	const parent = URI.file(parentFsPath);
	if (await workspaceRootHasGit(fileService, parent)) {
		return [parent];
	}
	return [];
}

export async function workspaceRootHasGit(fileService: IFileService, folder: URI): Promise<boolean> {
	const gitUri = URI.joinPath(folder, '.git');
	try {
		return await fileService.exists(gitUri);
	} catch {
		return false;
	}
}

/** Pick the deepest git root that contains `fileFsPath`, or undefined. */
export function matchGitRootForPath(
	gitRoots: readonly URI[],
	fileFsPath: string,
): URI | undefined {
	const fileKey = droxSessionChangePathKey(fileFsPath);
	let best: URI | undefined;
	let bestLen = -1;
	for (const root of gitRoots) {
		const rootKey = droxSessionChangePathKey(root.fsPath);
		if (fileKey === rootKey || fileKey.startsWith(rootKey.endsWith('/') ? rootKey : `${rootKey}/`)) {
			if (rootKey.length > bestLen) {
				best = root;
				bestLen = rootKey.length;
			}
		}
	}
	return best;
}
