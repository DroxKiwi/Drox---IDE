/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export const DROX_ENGINE_PROFILE_DEFAULT = 'cloud-full' as const;

export const DROX_ENGINE_PROFILES = ['cloud-full'] as const;

export type DroxEngineProfileId = (typeof DROX_ENGINE_PROFILES)[number];

export function isDroxEngineProfileId(value: unknown): value is DroxEngineProfileId {
	return value === 'cloud-full';
}
