/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { localize } from '../../../../../nls.js';
import { SyncDescriptor } from '../../../../../platform/instantiation/common/descriptors.js';
import { Registry } from '../../../../../platform/registry/common/platform.js';
import { EditorPaneDescriptor, IEditorPaneRegistry } from '../../../../browser/editor.js';
import { EditorExtensions } from '../../../../common/editor.js';
import { DroxPlanEditor } from './droxPlanEditor.js';
import { DROX_PLAN_EDITOR_ID, DroxPlanEditorInput } from './droxPlanInput.js';

Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(
		DroxPlanEditor,
		DROX_PLAN_EDITOR_ID,
		localize('drox.plan.editorLabel', 'Plan'),
	),
	[new SyncDescriptor(DroxPlanEditorInput)],
);
