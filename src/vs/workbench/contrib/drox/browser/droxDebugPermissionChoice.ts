/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export type DroxDebugPermissionChoice = 'trustEdit' | 'imNotCrazy';

let pending: ((choice: DroxDebugPermissionChoice | undefined) => void) | undefined;

/** Le run Debug attend le clic sur la carte dans le chat. */
export function waitForDroxDebugPermissionChoice(): Promise<DroxDebugPermissionChoice | undefined> {
	cancelDroxDebugPermissionChoice();
	return new Promise(resolve => {
		pending = resolve;
	});
}

export function settleDroxDebugPermissionChoice(choice: DroxDebugPermissionChoice): void {
	const resolve = pending;
	pending = undefined;
	resolve?.(choice);
}

export function cancelDroxDebugPermissionChoice(): void {
	const resolve = pending;
	pending = undefined;
	resolve?.(undefined);
}
