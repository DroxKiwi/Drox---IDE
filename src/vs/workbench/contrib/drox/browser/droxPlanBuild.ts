/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { localize } from '../../../../nls.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { IChatWidgetService } from '../../chat/browser/chat.js';
import { setDroxPermissionModeConfiguration } from '../common/droxAgentsConfiguration.js';
import { droxPlanBuildMode, droxPlanBuildPrompt } from '../common/droxChatModes.js';
import { noteDroxPlanBuildStarted, readDroxPlanDraft } from './droxPlanDraft.js';

export async function runDroxPlanBuild(
	chatWidgetService: IChatWidgetService,
	configurationService: IConfigurationService,
	workspaceContextService: IWorkspaceContextService,
	notificationService: INotificationService,
): Promise<boolean> {
	const plan = readDroxPlanDraft();
	if (!plan?.trim()) {
		notificationService.warn(localize('droxChatBuildPlanMissing', 'No editable plan is open.'));
		return false;
	}
	const widget = chatWidgetService.lastFocusedWidget;
	if (!widget) {
		notificationService.warn(localize('droxChatBuildPlanNoChat', 'Open the Agents chat to apply the plan.'));
		return false;
	}
	const mode = droxPlanBuildMode();
	const workspaceResource = workspaceContextService.getWorkspace().folders[0]?.uri;
	await setDroxPermissionModeConfiguration(configurationService, mode, workspaceResource);
	const sent = await widget.acceptInput(droxPlanBuildPrompt(plan));
	if (!sent) {
		return false;
	}
	noteDroxPlanBuildStarted();
	return true;
}
