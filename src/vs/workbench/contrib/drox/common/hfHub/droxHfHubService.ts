/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { CancellationToken } from '../../../../../base/common/cancellation.js';
import { Event } from '../../../../../base/common/event.js';
import { createDecorator } from '../../../../../platform/instantiation/common/instantiation.js';
import { DroxHfHubSort, IDroxHfHubGgufFile, IDroxHfHubSearchHit } from './droxHfHubApi.js';
import { IDroxHfMachine } from './droxHfHubMachine.js';

export const IDroxHfHubService = createDecorator<IDroxHfHubService>('droxHfHubService');

export interface IDroxHfHubPullProgress {
	readonly phase: 'idle' | 'pulling' | 'done' | 'error' | 'cancelled';
	readonly repo: string;
	readonly path: string;
	readonly ollamaName: string;
	readonly dest?: string;
	readonly completed: number;
	readonly total: number;
	readonly status: string;
	readonly error?: string;
}

export interface IDroxHfHubService {
	readonly _serviceBrand: undefined;
	readonly onDidChangePull: Event<IDroxHfHubPullProgress>;
	readonly pull: IDroxHfHubPullProgress;
	search(query: string, sort: DroxHfHubSort, limit: number, token: CancellationToken): Promise<readonly IDroxHfHubSearchHit[]>;
	listFiles(repo: string, machine: IDroxHfMachine, token: CancellationToken): Promise<readonly IDroxHfHubGgufFile[]>;
	probeMachine(): Promise<IDroxHfMachine>;
	downloadGguf(repo: string, path: string, shards: number, token: CancellationToken): Promise<void>;
	cancelPull(): void;
}
