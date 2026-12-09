/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { URI } from '../../../../base/common/uri.js';
import { IChatEditingService, ModifiedFileEntryState } from '../../chat/common/editing/chatEditingService.js';

export function pendingKeepToolIdsForUri(
	chatEditingService: IChatEditingService,
	fileUri: URI,
): readonly string[] {
	for (const session of chatEditingService.editingSessionsObs.get()) {
		const entry = session.getEntry(fileUri);
		if (entry?.state.get() === ModifiedFileEntryState.Modified && entry.pendingKeepToolIds.length) {
			return entry.pendingKeepToolIds;
		}
		if (entry?.state.get() === ModifiedFileEntryState.Modified && entry.pendingKeepToolId) {
			return [entry.pendingKeepToolId];
		}
	}
	return [];
}

/** True when this open should use a Monaco selection (already Keep, or a previous run). */
export function shouldSelectOnOpenFile(
	chatEditingService: IChatEditingService,
	fileUri: URI,
	toolId: string | undefined,
): boolean {
	const pending = pendingKeepToolIdsForUri(chatEditingService, fileUri);
	if (!pending.length) {
		return true;
	}
	if (!toolId) {
		return false;
	}
	return !pending.includes(toolId);
}
