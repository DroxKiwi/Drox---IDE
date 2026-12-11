/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import './media/droxPlanGate.css';
import * as dom from '../../../../../base/browser/dom.js';
import { Disposable } from '../../../../../base/common/lifecycle.js';
import { localize } from '../../../../../nls.js';
import { IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { INotificationService } from '../../../../../platform/notification/common/notification.js';
import { IWorkspaceContextService } from '../../../../../platform/workspace/common/workspace.js';
import { IDroxSessionService } from '../../common/droxSessionService.js';
import { recordDroxPlanGateSettled } from '../droxPlanGatePersist.js';
import { IChatWidgetService } from '../../../chat/browser/chat.js';
import { IChatContentPart, IChatContentPartRenderContext } from '../../../chat/browser/widget/chatContentParts/chatContentParts.js';
import { IChatDroxPlanGatePart } from '../../../chat/common/chatService/chatService.js';
import { IChatRendererContent } from '../../../chat/common/model/chatViewModel.js';
import { dismissDroxPlanBuild, isDroxPlanClosed, onDidChangeDroxPlanDraft } from '../droxPlanDraft.js';
import { runDroxPlanBuild } from '../droxPlanBuild.js';

export class ChatDroxPlanGateContentPart extends Disposable implements IChatContentPart {
	public readonly domNode: HTMLElement;
	private readonly _settled: IChatDroxPlanGatePart['settled'];

	constructor(
		content: IChatDroxPlanGatePart,
		_context: IChatContentPartRenderContext,
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IWorkspaceContextService private readonly workspaceContextService: IWorkspaceContextService,
		@INotificationService private readonly notificationService: INotificationService,
		@IDroxSessionService private readonly sessionService: IDroxSessionService,
	) {
		super();
		this._settled = content.settled;
		this.domNode = dom.$('.drox-plan-gate');
		const title = dom.append(this.domNode, dom.$('.drox-plan-gate-title'));
		title.textContent = localize('drox.planGate.title', 'Plan');
		const hint = dom.append(this.domNode, dom.$('.drox-plan-gate-hint'));
		if (content.settled === 'abandon') {
			hint.textContent = localize('drox.planGate.abandoned', 'Plan canceled.');
			return;
		}
		if (content.settled === 'build' || isDroxPlanClosed()) {
			hint.textContent = localize('drox.planGate.closed', 'Plan built.');
			this._register(onDidChangeDroxPlanDraft(() => {
				if (isDroxPlanClosed()) {
					hint.textContent = localize('drox.planGate.closed', 'Plan built.');
				}
			}));
			return;
		}
		hint.textContent = localize('drox.planGate.hint', 'The plan is ready.');
		const actions = dom.append(this.domNode, dom.$('.drox-plan-gate-actions'));
		const build = dom.append(actions, dom.$('button.drox-plan-gate-build')) as HTMLButtonElement;
		build.type = 'button';
		build.textContent = localize('droxChatBuildPlan', 'Build');
		const abandon = dom.append(actions, dom.$('button.drox-plan-gate-abandon')) as HTMLButtonElement;
		abandon.type = 'button';
		abandon.textContent = localize('drox.planGate.cancel', 'Cancel');
		const lock = (settled: 'build' | 'abandon', label: string) => {
			content.settled = settled;
			build.disabled = true;
			abandon.disabled = true;
			hint.textContent = label;
			actions.remove();
		};
		this._register(dom.addDisposableListener(abandon, 'click', () => {
			recordDroxPlanGateSettled(this.sessionService, this.workspaceContextService, this.chatWidgetService.lastFocusedWidget, 'abandon');
			lock('abandon', localize('drox.planGate.abandoned', 'Plan canceled.'));
			dismissDroxPlanBuild();
		}));
		this._register(dom.addDisposableListener(build, 'click', () => {
			void this._build(lock);
		}));
		this._register(onDidChangeDroxPlanDraft(() => {
			if (isDroxPlanClosed() || content.settled === 'build') {
				lock('build', localize('drox.planGate.closed', 'Plan built.'));
			}
		}));
	}

	private async _build(lock: (settled: 'build' | 'abandon', label: string) => void): Promise<void> {
		const started = await runDroxPlanBuild(this.chatWidgetService, this.configurationService, this.workspaceContextService, this.notificationService);
		if (started) {
			recordDroxPlanGateSettled(this.sessionService, this.workspaceContextService, this.chatWidgetService.lastFocusedWidget, 'build');
			lock('build', localize('drox.planGate.closed', 'Plan built.'));
		}
	}

	hasSameContent(other: IChatRendererContent): boolean {
		return other.kind === 'droxPlanGate' && other.settled === this._settled;
	}
}
