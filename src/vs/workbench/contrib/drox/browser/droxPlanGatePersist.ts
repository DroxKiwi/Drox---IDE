/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { IChatWidget } from '../../chat/browser/chat.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { DroxChatSessionUri } from '../common/droxAgentsSession.js';
import { IDroxSessionService } from '../common/droxSessionService.js';

export type DroxPlanGateSettled = 'build' | 'abandon';

/** Écrit le choix Build / Cancel dans le journal relu à l'ouverture. */
export function recordDroxPlanGateSettled(
	sessionService: IDroxSessionService,
	workspaceContextService: IWorkspaceContextService,
	widget: IChatWidget | undefined,
	settled: DroxPlanGateSettled,
): void {
	const resource = widget?.viewModel?.sessionResource;
	const sessionId = resource ? DroxChatSessionUri.parseSessionId(resource) : undefined;
	const workspaceFsPath = widget?.viewModel?.model.workingDirectory?.fsPath
		?? workspaceContextService.getWorkspace().folders[0]?.uri.fsPath;
	if (!sessionId || !workspaceFsPath) {
		return;
	}
	void sessionService.appendUiReplayMessage(sessionId, workspaceFsPath, { kind: 'planGateSettled', settled });
}
