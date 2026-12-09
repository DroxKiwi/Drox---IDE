/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../base/test/common/utils.js';
import { reconstructBeforeFromUnifiedDiff } from '../../common/droxUnifiedDiff.js';

suite('droxUnifiedDiff', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('reconstructBeforeFromUnifiedDiff restores the edited line', () => {
		const before = 'a\nold\nc\n';
		const after = 'a\nnew\nc\n';
		const diff = [
			'--- f',
			'+++ f',
			'@@ -1,3 +1,3 @@',
			' a',
			'-old',
			'+new',
			' c',
		].join('\n');
		assert.strictEqual(reconstructBeforeFromUnifiedDiff(after, diff), before);
	});
});
