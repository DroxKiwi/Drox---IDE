/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { Emitter, Event } from '../../../../base/common/event.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { formatDroxPlanDraft, parseDroxPlanMarkdown } from './plan/droxPlanModel.js';
import { DroxPlanEditorInput } from './plan/droxPlanInput.js';

const onDidChangeDraft = new Emitter<void>();

let current: DroxPlanEditorInput | undefined;
let buildDismissed = false;
let buildRunning = false;
let planClosed = false;

export const onDidChangeDroxPlanDraft: Event<void> = onDidChangeDraft.event;

export function hasDroxPlanDraft(): boolean {
	return !!current && !current.isDisposed();
}

export function isDroxPlanBuildDismissed(): boolean {
	return buildDismissed;
}

export function dismissDroxPlanBuild(): void {
	buildDismissed = true;
	buildRunning = false;
	onDidChangeDraft.fire();
}

export function isDroxPlanClosed(): boolean {
	return planClosed;
}

export function isDroxPlanBuildRunning(): boolean {
	return buildRunning;
}

export function noteDroxPlanBuildStarted(): void {
	buildRunning = true;
	planClosed = false;
	onDidChangeDraft.fire();
}

/** Fin du run lancé par Build : le plan reste lisible, Build et Cancel ne reviennent pas. */
export function closeDroxPlanAfterRun(): void {
	if (!buildRunning) {
		return;
	}
	buildRunning = false;
	planClosed = true;
	onDidChangeDraft.fire();
}

export async function openDroxPlanDraft(
	editorService: IEditorService,
	markdown: string,
): Promise<void> {
	const body = markdown.trim();
	if (!body) {
		return;
	}
	buildDismissed = false;
	buildRunning = false;
	planClosed = false;
	const draft = parseDroxPlanMarkdown(body);
	if (!current || current.isDisposed()) {
		current = new DroxPlanEditorInput(draft);
		current.onWillDispose(() => {
			if (current?.isDisposed()) {
				current = undefined;
				onDidChangeDraft.fire();
			}
		});
	} else {
		current.setDraft(draft);
	}
	await editorService.openEditor(current, { pinned: true });
	onDidChangeDraft.fire();
}

export function readDroxPlanDraft(): string | undefined {
	if (!current || current.isDisposed()) {
		current = undefined;
		return undefined;
	}
	const text = formatDroxPlanDraft(current.draft);
	return text.trim() ? text : undefined;
}
