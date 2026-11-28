/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Parent tool allowlist (parity drox-engine `EngineProfile::parent_tool_allowlist`).
 * `undefined` = no extra profile cap (cloud-full).
 */

import { DroxEngineProfileId } from './droxEngineProfile.js';

/** Aucun plafond de profil : la surface vient de la régulation L2. */
export function droxEngineProfileParentTools(profile: DroxEngineProfileId): ReadonlySet<string> | undefined {
	void profile;
	return undefined;
}

export function droxEngineProfileAllowsTool(profile: DroxEngineProfileId, toolName: string): boolean {
	const allow = droxEngineProfileParentTools(profile);
	if (!allow) {
		return true;
	}
	return allow.has(toolName);
}