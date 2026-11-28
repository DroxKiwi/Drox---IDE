/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * L4 Protocol strictness — thin wrapper tables (R9).
 * Injects a short English system annex (todo/phase reminders).
 * A parent run ends on a reply with no tool call. This annex only adjusts reminder density.
 * Wrappers read `getModule('L4')` only — no scoring here.
 */

import { DroxRegulationL4Module, DroxRegulationModule } from './droxRegulationTypes.js';

const ANNEX: Readonly<Record<DroxRegulationL4Module, string | undefined>> = {
	/** Soft: no extra reminder (engine gates only). */
	soft: undefined,
	/** Default: same close as the engine. Plan is optional. */
	normal:
		'A reply with no tool call ends the run. `todo_write` is optional. An open todo does not keep the run open. Do not write a done marker.',
	/** Strict: if a plan was opened, keep it current. Close is still the engine rule. */
	strict:
		'A reply with no tool call ends the run. If you opened a `todo_write` list, update it as you go and mark items completed or cancelled before the final reply. An open todo does not keep the run open. Do not write a done marker.',
};

/** Narrow `getModule('L4')` (union) to an L4 module; unknown → normal. */
export function asDroxRegulationL4Module(module: DroxRegulationModule): DroxRegulationL4Module {
	switch (module) {
		case 'soft':
		case 'normal':
		case 'strict':
			return module;
		default:
			return 'normal';
	}
}

export function droxRegulationL4ProtocolAnnex(
	module: DroxRegulationL4Module,
): string | undefined {
	return ANNEX[module];
}

/** Prepend L4 annex to the system supplement when present. */
export function applyDroxRegulationL4Protocol(
	module: DroxRegulationL4Module,
	system: string | undefined,
): string | undefined {
	const annex = droxRegulationL4ProtocolAnnex(module);
	const body = system?.trim();
	if (!annex) {
		return body || undefined;
	}
	if (!body) {
		return annex;
	}
	return `${annex}\n\n${body}`;
}
