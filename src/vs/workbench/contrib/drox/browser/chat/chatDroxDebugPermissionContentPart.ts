/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/droxPlanGate.css';
import * as dom from '../../../../../base/browser/dom.js';
import { Disposable } from '../../../../../base/common/lifecycle.js';
import { localize } from '../../../../../nls.js';
import { IChatContentPart, IChatContentPartRenderContext } from '../../../chat/browser/widget/chatContentParts/chatContentParts.js';
import { IChatDroxDebugPermissionPart } from '../../../chat/common/chatService/chatService.js';
import { IChatRendererContent } from '../../../chat/common/model/chatViewModel.js';
import { DroxDebugPermissionChoice, settleDroxDebugPermissionChoice } from '../droxDebugPermissionChoice.js';

export class ChatDroxDebugPermissionContentPart extends Disposable implements IChatContentPart {
	public readonly domNode: HTMLElement;
	private readonly _chosen: IChatDroxDebugPermissionPart['chosen'];

	constructor(
		content: IChatDroxDebugPermissionPart,
		_context: IChatContentPartRenderContext,
	) {
		super();
		this._chosen = content.chosen;
		this.domNode = dom.$('.drox-plan-gate');
		dom.append(this.domNode, dom.$('.drox-plan-gate-title', undefined, localize('drox.debugPermission.title', 'Debug')));
		const hint = dom.append(this.domNode, dom.$('.drox-plan-gate-hint'));
		if (content.chosen) {
			hint.textContent = content.chosen === 'trustEdit'
				? localize('drox.debugPermission.trustChosen', 'Trust Edit — writes and shell are allowed.')
				: localize('drox.debugPermission.askChosen', 'I\'m Not Crazy — each write and shell asks permission.');
			return;
		}
		hint.textContent = localize('drox.debugPermission.hint', 'How should this run handle writes and shell?');
		const actions = dom.append(this.domNode, dom.$('.drox-plan-gate-actions'));
		const trust = dom.append(actions, dom.$('button.drox-plan-gate-build')) as HTMLButtonElement;
		trust.type = 'button';
		trust.textContent = localize('drox.debugPermission.trust', 'Trust Edit');
		const ask = dom.append(actions, dom.$('button.drox-plan-gate-abandon')) as HTMLButtonElement;
		ask.type = 'button';
		ask.textContent = localize('drox.debugPermission.ask', 'I\'m Not Crazy');
		const pick = (choice: DroxDebugPermissionChoice) => {
			content.chosen = choice;
			trust.disabled = true;
			ask.disabled = true;
			actions.remove();
			hint.textContent = choice === 'trustEdit'
				? localize('drox.debugPermission.trustChosen', 'Trust Edit — writes and shell are allowed.')
				: localize('drox.debugPermission.askChosen', 'I\'m Not Crazy — each write and shell asks permission.');
			settleDroxDebugPermissionChoice(choice);
		};
		this._register(dom.addDisposableListener(trust, 'click', () => pick('trustEdit')));
		this._register(dom.addDisposableListener(ask, 'click', () => pick('imNotCrazy')));
	}

	hasSameContent(other: IChatRendererContent): boolean {
		return other.kind === 'droxDebugPermission' && other.chosen === this._chosen;
	}
}
