/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { fromNow } from '../../../base/common/date.js';
import { isLinuxSnap } from '../../../base/common/platform.js';
import { localize } from '../../../nls.js';
import { IOSProperties } from '../../native/common/native.js';
import { IProductService } from '../../product/common/productService.js';
import { process } from '../../../base/parts/sandbox/electron-browser/globals.js';

export function createNativeAboutDialogDetails(productService: IProductService, osProps: IOSProperties): { title: string; details: string; detailsToCopy: string } {
	const droxVersion = productService.droxVersion ?? productService.version;
	const dateLine = productService.date
		? `${productService.date} (${fromNow(new Date(productService.date), true)})`
		: 'Unknown';
	const dateLineCopy = productService.date ?? 'Unknown';
	const osLine = `${osProps.type} ${osProps.arch} ${osProps.release}${isLinuxSnap ? ' snap' : ''}`;
	const commit = productService.commit || 'Unknown';

	const details = localize('aboutDroxDetail',
		"Version: {0}\nCommit: {1}\nDate: {2}\nOS: {3}",
		droxVersion,
		commit,
		dateLine,
		osLine
	);

	const detailsToCopy = localize('aboutDroxDetailCopy',
		"Version: {0}\nCommit: {1}\nDate: {2}\nOS: {3}\nVS Code: {4}\nElectron: {5}\nElectronBuildId: {6}\nChromium: {7}\nNode.js: {8}\nV8: {9}",
		droxVersion,
		commit,
		dateLineCopy,
		osLine,
		productService.version || 'Unknown',
		process.versions['electron'],
		process.versions['microsoft-build'],
		process.versions['chrome'],
		process.versions['node'],
		process.versions['v8']
	);

	return {
		title: productService.nameLong,
		details,
		detailsToCopy
	};
}
