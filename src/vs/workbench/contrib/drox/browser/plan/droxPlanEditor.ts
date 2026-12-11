/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import './media/droxPlan.css';
import { $, append, clearNode } from '../../../../../base/browser/dom.js';
import { CancellationToken } from '../../../../../base/common/cancellation.js';
import { DisposableStore } from '../../../../../base/common/lifecycle.js';
import { localize } from '../../../../../nls.js';
import { IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { INotificationService } from '../../../../../platform/notification/common/notification.js';
import { IStorageService } from '../../../../../platform/storage/common/storage.js';
import { ITelemetryService } from '../../../../../platform/telemetry/common/telemetry.js';
import { IThemeService } from '../../../../../platform/theme/common/themeService.js';
import { IWorkspaceContextService } from '../../../../../platform/workspace/common/workspace.js';
import { IDroxSessionService } from '../../common/droxSessionService.js';
import { recordDroxPlanGateSettled } from '../droxPlanGatePersist.js';
import { IChatWidgetService } from '../../../chat/browser/chat.js';
import { runDroxPlanBuild } from '../droxPlanBuild.js';
import { dismissDroxPlanBuild, isDroxPlanBuildDismissed, isDroxPlanBuildRunning, isDroxPlanClosed, onDidChangeDroxPlanDraft } from '../droxPlanDraft.js';
import { joinDroxApproachSteps, splitDroxApproachSteps } from './droxPlanModel.js';
import { EditorPane } from '../../../../browser/parts/editor/editorPane.js';
import { IEditorOpenContext } from '../../../../common/editor.js';
import { IEditorOptions } from '../../../../../platform/editor/common/editor.js';
import { IEditorGroup } from '../../../../services/editor/common/editorGroupsService.js';
import { DROX_PLAN_EDITOR_ID, DroxPlanEditorInput } from './droxPlanInput.js';

export class DroxPlanEditor extends EditorPane {

	static readonly ID = DROX_PLAN_EDITOR_ID;

	private _root!: HTMLElement;
	private readonly _inputDisposables = this._register(new DisposableStore());
	private readonly _renderDisposables = this._register(new DisposableStore());

	constructor(
		group: IEditorGroup,
		@ITelemetryService telemetryService: ITelemetryService,
		@IThemeService themeService: IThemeService,
		@IStorageService storageService: IStorageService,
		@IChatWidgetService private readonly _chatWidgetService: IChatWidgetService,
		@IConfigurationService private readonly _configurationService: IConfigurationService,
		@IWorkspaceContextService private readonly _workspaceContextService: IWorkspaceContextService,
		@INotificationService private readonly _notificationService: INotificationService,
		@IDroxSessionService private readonly _sessionService: IDroxSessionService,
	) {
		super(DroxPlanEditor.ID, group, telemetryService, themeService, storageService);
	}

	protected override createEditor(parent: HTMLElement): void {
		this._root = append(parent, $('.drox-plan-editor'));
	}

	override async setInput(input: DroxPlanEditorInput, options: IEditorOptions | undefined, context: IEditorOpenContext, token: CancellationToken): Promise<void> {
		await super.setInput(input, options, context, token);
		if (!(input instanceof DroxPlanEditorInput)) {
			return;
		}
		this._inputDisposables.clear();
		this._render(input);
		this._inputDisposables.add(input.onDidChangeDraft(() => this._render(input)));
		this._inputDisposables.add(onDidChangeDroxPlanDraft(() => this._render(input)));
	}

	override clearInput(): void {
		this._inputDisposables.clear();
		this._renderDisposables.clear();
		clearNode(this._root);
		super.clearInput();
	}

	override layout(): void {
		// The root scrolls with the editor height.
	}

	private _render(input: DroxPlanEditorInput): void {
		this._renderDisposables.clear();
		clearNode(this._root);
		const draft = input.draft;
		draft.extras = draft.extras ?? [];
		const sheet = append(this._root, $('.drox-plan-sheet'));
		const head = append(sheet, $('.drox-plan-head'));
		const titles = append(head, $('.drox-plan-head-titles'));
		append(titles, $('p.drox-plan-kicker', undefined, localize('drox.plan.heading', 'Plan')));
		const closed = isDroxPlanClosed();
		append(titles, $('p.drox-plan-hint', undefined, closed
			? localize('drox.plan.closedHint', 'Plan built.')
			: localize('drox.plan.hint', 'Edit the plan, then Build.')));
		this._headActions(head, input);

		this._section(sheet, localize('drox.plan.goal', 'Goal'), area => {
			area.value = draft.goal;
			this._renderDisposables.add(this._onInput(area, () => { draft.goal = area.value; }));
		});
		for (const extra of draft.extras) {
			this._section(sheet, extra.title, area => {
				area.value = extra.body;
				this._renderDisposables.add(this._onInput(area, () => { extra.body = area.value; }));
			});
		}
		this._renderApproach(sheet, input);

		const tasks = append(sheet, $('section.drox-plan-section'));
		append(tasks, $('p.drox-plan-label', undefined, localize('drox.plan.tasks', 'Tasks')));
		const list = append(tasks, $('.drox-plan-tasks'));
		draft.tasks.forEach((task, index) => {
			const row = append(list, $('.drox-plan-task-row'));
			append(row, $('span.drox-plan-task-index', undefined, String(index + 1)));
			const field = append(row, $('input.drox-plan-task-field')) as HTMLInputElement;
			field.type = 'text';
			field.value = task;
			field.placeholder = localize('drox.plan.taskPlaceholder', 'Task');
			this._lockField(field);
			this._renderDisposables.add(this._onInput(field, () => { draft.tasks[index] = field.value; }));
			if (isDroxPlanClosed()) {
				return;
			}
			const remove = append(row, $('button.drox-plan-icon-btn', { title: localize('drox.plan.removeTask', 'Remove'), 'aria-label': localize('drox.plan.removeTask', 'Remove') }, '×'));
			this._renderDisposables.add(this._onClick(remove, () => {
				draft.tasks.splice(index, 1);
				if (draft.tasks.length === 0) {
					draft.tasks.push('');
				}
				this._render(input);
			}));
		});
		if (!isDroxPlanClosed()) {
			const add = append(tasks, $('button.drox-plan-add', undefined, localize('drox.plan.addTask', 'Add a task')));
			this._renderDisposables.add(this._onClick(add, () => {
				draft.tasks.push('');
				this._render(input);
			}));
		}
	}

	private _renderApproach(sheet: HTMLElement, input: DroxPlanEditorInput): void {
		const draft = input.draft;
		const steps = splitDroxApproachSteps(draft.approach);
		if (!steps) {
			this._section(sheet, localize('drox.plan.approach', 'Approach'), area => {
				area.value = draft.approach;
				this._renderDisposables.add(this._onInput(area, () => { draft.approach = area.value; }));
			});
			return;
		}
		const section = append(sheet, $('section.drox-plan-section.drox-plan-prose'));
		append(section, $('p.drox-plan-label', undefined, localize('drox.plan.approach', 'Approach')));
		const bodies = [...steps];
		bodies.forEach((step, index) => {
			const row = append(section, $('.drox-plan-approach-step'));
			append(row, $('span.drox-plan-approach-num', undefined, String(index + 1)));
			const area = append(row, $('textarea.drox-plan-area')) as HTMLTextAreaElement;
			area.rows = 2;
			area.value = step;
			this._lockField(area);
			const fit = () => {
				area.style.height = 'auto';
				area.style.height = `${area.scrollHeight}px`;
			};
			fit();
			this._renderDisposables.add(this._onInput(area, () => {
				fit();
				bodies[index] = area.value;
				draft.approach = joinDroxApproachSteps(bodies);
			}));
		});
	}

	private _headActions(head: HTMLElement, input: DroxPlanEditorInput): void {
		const actions = append(head, $('.drox-plan-head-actions'));
		if (isDroxPlanClosed()) {
			append(actions, $('span.drox-plan-head-status', undefined, localize('drox.plan.closed', 'Plan built.')));
			return;
		}
		if (isDroxPlanBuildRunning()) {
			append(actions, $('span.drox-plan-head-status', undefined, localize('drox.plan.running', 'Building.')));
			return;
		}
		if (isDroxPlanBuildDismissed()) {
			append(actions, $('span.drox-plan-head-status', undefined, localize('drox.plan.cancelled', 'Plan canceled.')));
			return;
		}
		const build = append(actions, $('button.drox-plan-gate-build')) as HTMLButtonElement;
		build.type = 'button';
		build.textContent = localize('droxChatBuildPlan', 'Build');
		const cancel = append(actions, $('button.drox-plan-gate-abandon')) as HTMLButtonElement;
		cancel.type = 'button';
		cancel.textContent = localize('drox.planGate.cancel', 'Cancel');
		this._renderDisposables.add(this._onClick(cancel, () => {
			recordDroxPlanGateSettled(this._sessionService, this._workspaceContextService, this._chatWidgetService.lastFocusedWidget, 'abandon');
			dismissDroxPlanBuild();
			this._render(input);
		}));
		this._renderDisposables.add(this._onClick(build, () => {
			void this._buildFromEditor(build, cancel);
		}));
	}

	private async _buildFromEditor(build: HTMLButtonElement, cancel: HTMLButtonElement): Promise<void> {
		build.disabled = true;
		cancel.disabled = true;
		const started = await runDroxPlanBuild(this._chatWidgetService, this._configurationService, this._workspaceContextService, this._notificationService);
		if (started) {
			recordDroxPlanGateSettled(this._sessionService, this._workspaceContextService, this._chatWidgetService.lastFocusedWidget, 'build');
		}
		if (!started) {
			build.disabled = false;
			cancel.disabled = false;
		}
	}

	private _lockField(field: HTMLInputElement | HTMLTextAreaElement): void {
		if (isDroxPlanClosed()) {
			field.readOnly = true;
		}
	}

	private _section(parent: HTMLElement, label: string, bind: (area: HTMLTextAreaElement) => void): void {
		const section = append(parent, $('section.drox-plan-section.drox-plan-prose'));
		append(section, $('p.drox-plan-label', undefined, label));
		const area = append(section, $('textarea.drox-plan-area')) as HTMLTextAreaElement;
		area.rows = 2;
		bind(area);
		this._lockField(area);
		const fit = () => {
			area.style.height = 'auto';
			area.style.height = `${area.scrollHeight}px`;
		};
		fit();
		this._renderDisposables.add(this._onInput(area, fit));
	}

	private _onInput(element: HTMLElement, handler: () => void) {
		const listener = () => handler();
		element.addEventListener('input', listener);
		return { dispose: () => element.removeEventListener('input', listener) };
	}

	private _onClick(element: HTMLElement, handler: () => void) {
		const listener = () => handler();
		element.addEventListener('click', listener);
		return { dispose: () => element.removeEventListener('click', listener) };
	}
}
