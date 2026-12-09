/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { URI } from '../../../../../base/common/uri.js';
import { observableValue } from '../../../../../base/common/observable.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../base/test/common/utils.js';
import { IChatEditingService, IChatEditingSession, IModifiedFileEntry, ModifiedFileEntryState } from '../../../chat/common/editing/chatEditingService.js';
import { shouldSelectOnOpenFile } from '../../common/droxKeepPending.js';

suite('DroxKeepPending', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	function service(entry: IModifiedFileEntry | undefined): IChatEditingService {
		const session = {
			getEntry: () => entry,
		} as unknown as IChatEditingSession;
		return {
			editingSessionsObs: observableValue('sessions', [session]),
		} as unknown as IChatEditingService;
	}

	test('selects when already Keep (no pending)', () => {
		const uri = URI.file('/ws/a.ts');
		assert.strictEqual(shouldSelectOnOpenFile(service(undefined), uri, 'tool_1'), true);
	});

	test('no selection on pending instance toolId', () => {
		const uri = URI.file('/ws/a.ts');
		const entry = {
			state: observableValue('state', ModifiedFileEntryState.Modified),
			pendingKeepToolId: 'tool_2',
			pendingKeepToolIds: ['tool_1', 'tool_2'],
		} as unknown as IModifiedFileEntry;
		assert.strictEqual(shouldSelectOnOpenFile(service(entry), uri, 'tool_2'), false);
		assert.strictEqual(shouldSelectOnOpenFile(service(entry), uri, 'tool_1'), false);
	});

	test('selects older chat diff while a later instance is pending', () => {
		const uri = URI.file('/ws/a.ts');
		const entry = {
			state: observableValue('state', ModifiedFileEntryState.Modified),
			pendingKeepToolId: 'tool_2',
			pendingKeepToolIds: ['tool_2'],
		} as unknown as IModifiedFileEntry;
		assert.strictEqual(shouldSelectOnOpenFile(service(entry), uri, 'tool_1'), true);
	});
});
