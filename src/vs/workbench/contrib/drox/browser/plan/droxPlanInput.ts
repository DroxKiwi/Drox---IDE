/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { Emitter } from '../../../../../base/common/event.js';
import { URI } from '../../../../../base/common/uri.js';
import { localize } from '../../../../../nls.js';
import { EditorInputCapabilities, IUntypedEditorInput } from '../../../../common/editor.js';
import { EditorInput } from '../../../../common/editor/editorInput.js';
import { IDroxPlanDraft } from './droxPlanModel.js';

export const DROX_PLAN_EDITOR_ID = 'workbench.editor.droxPlan';

export class DroxPlanEditorInput extends EditorInput {

	static readonly ID = 'workbench.input.droxPlan';

	private readonly _onDidChangeDraft = this._register(new Emitter<void>());
	readonly onDidChangeDraft = this._onDidChangeDraft.event;

	constructor(private _draft: IDroxPlanDraft) {
		super();
	}

	override get resource(): URI | undefined {
		return URI.from({ scheme: 'drox-plan', path: '/plan' });
	}

	override get typeId(): string {
		return DroxPlanEditorInput.ID;
	}

	override get editorId(): string | undefined {
		return DROX_PLAN_EDITOR_ID;
	}

	override get capabilities(): EditorInputCapabilities {
		return EditorInputCapabilities.Singleton;
	}

	get draft(): IDroxPlanDraft {
		return this._draft;
	}

	setDraft(draft: IDroxPlanDraft): void {
		this._draft = draft;
		this._onDidChangeDraft.fire();
	}

	override getName(): string {
		return localize('drox.plan.inputName', 'Plan');
	}

	override matches(other: EditorInput | IUntypedEditorInput): boolean {
		return super.matches(other) || other instanceof DroxPlanEditorInput;
	}
}
