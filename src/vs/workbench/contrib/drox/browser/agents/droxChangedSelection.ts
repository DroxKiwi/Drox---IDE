/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { URI } from '../../../../../base/common/uri.js';
import { ITextEditorSelection } from '../../../../../platform/editor/common/editor.js';
import { IFileService } from '../../../../../platform/files/common/files.js';
import { changedLineRange, keptEditLineRangeInCurrent, textEditorSelectionForLineRange } from '../../common/droxFileChange.js';

export async function selectionFromBeforeAfterUris(
	fileService: IFileService,
	beforeUri: URI | undefined,
	currentUri: URI,
	afterThenUri?: URI,
): Promise<ITextEditorSelection | undefined> {
	try {
		if (!(await fileService.exists(currentUri))) {
			return undefined;
		}
		const current = (await fileService.readFile(currentUri)).value.toString();
		const before = beforeUri && await fileService.exists(beforeUri)
			? (await fileService.readFile(beforeUri)).value.toString()
			: '';
		const afterThen = afterThenUri && await fileService.exists(afterThenUri)
			? (await fileService.readFile(afterThenUri)).value.toString()
			: undefined;
		const range = afterThen !== undefined
			? keptEditLineRangeInCurrent(before, afterThen, current)
			: changedLineRange(before, current);
		return range ? textEditorSelectionForLineRange(range.startLine, range.endLine) : undefined;
	} catch {
		return undefined;
	}
}
