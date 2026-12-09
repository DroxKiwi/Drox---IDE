/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Codicon } from '../../../../../../base/common/codicons.js';
import { Emitter, Event } from '../../../../../../base/common/event.js';
import { ThemeIcon } from '../../../../../../base/common/themables.js';
import { isEqual } from '../../../../../../base/common/resources.js';
import { localize } from '../../../../../../nls.js';
import { ILanguageService } from '../../../../../../editor/common/languages/language.js';
import { IModelService } from '../../../../../../editor/common/services/model.js';
import { IHoverService } from '../../../../../../platform/hover/browser/hover.js';
import { ILabelService } from '../../../../../../platform/label/common/label.js';
import { IOpenEditorOptions } from '../../../../../../platform/editor/browser/editor.js';
import { URI } from '../../../../../../base/common/uri.js';
import { ITextEditorSelection } from '../../../../../../platform/editor/common/editor.js';
import { IFileService } from '../../../../../../platform/files/common/files.js';
import { IEditorService, SIDE_GROUP } from '../../../../../services/editor/common/editorService.js';
import { IChatExternalEdit } from '../../../common/chatService/chatService.js';
import { IChatEditingService, IEditSessionDiffStats } from '../../../common/editing/chatEditingService.js';
import { shouldSelectOnOpenFile } from '../../../../drox/common/droxKeepPending.js';
import { keptEditLineRangeInCurrent, changedLineRange } from '../../../../drox/common/droxFileChange.js';
import { IChatRendererContent } from '../../../common/model/chatViewModel.js';
import { ChatTreeItem } from '../../chat.js';
import { ChatEditPillElement } from './chatEditPillElement.js';
import { IChatContentPart, IChatContentPartRenderContext } from './chatContentParts.js';

/**
 * Renders an {@link IChatExternalEdit} progress part as a static "edit pill".
 *
 * Unlike {@link CollapsedCodeBlock}, this part receives all of its data
 * (URI, edit kind, diff stats, before/after content URIs) up-front from the
 * producer (the agent host) and never reads from an
 * {@link IChatEditingSession}. It exists because agent hosts already know
 * the diff metadata for a completed tool call and there's no value in
 * re-deriving it through the chat editing pipeline.
 *
 * Activation (click / Enter) opens the side-by-side diff editor when both
 * `beforeContentUri` and `afterContentUri` are present, falling back to
 * opening the resulting file otherwise.
 */
export class ChatExternalEditContentPart extends ChatEditPillElement implements IChatContentPart {

	private readonly _onDidChangeDiff = this._register(new Emitter<IEditSessionDiffStats>());
	/**
	 * Fires once with the static diff stats from the part data. Wired up by
	 * the list renderer so {@link ChatThinkingContentPart} can aggregate
	 * per-file stats into the thinking title.
	 *
	 * The fire is deferred to the next microtask so that consumers
	 * subscribing immediately after construction (e.g. via
	 * `ChatThinkingContentPart.appendItem`) still receive the initial value.
	 */
	readonly onDidChangeDiff: Event<IEditSessionDiffStats> = this._onDidChangeDiff.event;

	get domNode(): HTMLElement { return this.element; }

	constructor(
		private readonly edit: IChatExternalEdit,
		_context: IChatContentPartRenderContext,
		@ILabelService labelService: ILabelService,
		@IModelService modelService: IModelService,
		@ILanguageService languageService: ILanguageService,
		@IHoverService hoverService: IHoverService,
		@IEditorService private readonly editorService: IEditorService,
		@IFileService private readonly fileService: IFileService,
		@IChatEditingService private readonly chatEditingService: IChatEditingService,
	) {
		super(labelService, modelService, languageService, hoverService);

		this.render(edit);
		this._register(this.onDidClick(opts => this.openEdit(opts)));
	}

	private render(edit: IChatExternalEdit): void {
		this.setUri(edit.uri);

		const { icon, label } = describeEdit(edit);
		this.setStatus(icon, label);
		this.setProgressFill(undefined);
		this.setLabelDetail('');

		if (edit.diff && (edit.diff.added > 0 || edit.diff.removed > 0)) {
			this.setDiff(edit.diff);
			const fileName = this.labelService.getUriBasenameLabel(edit.uri);
			const insertionsFragment = edit.diff.added === 1
				? localize('chat.codeblock.insertions.one', "1 insertion")
				: localize('chat.codeblock.insertions', "{0} insertions", edit.diff.added);
			const deletionsFragment = edit.diff.removed === 1
				? localize('chat.codeblock.deletions.one', "1 deletion")
				: localize('chat.codeblock.deletions', "{0} deletions", edit.diff.removed);
			this.setAriaLabel(localize('summary', 'Edited {0}, {1}, {2}', fileName, insertionsFragment, deletionsFragment));
			// Fire the aggregated stats event on the next microtask so
			// listeners attached immediately after construction (the
			// `ChatThinkingContentPart.appendItem` path subscribes after
			// `createInstance` returns) still observe the value. The
			// `Emitter` is not replayable on subscribe, so a synchronous
			// fire would drop the initial stats on the floor.
			const diff = edit.diff;
			queueMicrotask(() => {
				if (this._store.isDisposed) {
					return;
				}
				this._onDidChangeDiff.fire({ added: diff.added, removed: diff.removed });
			});
		} else {
			this.setDiff(undefined);
			this.setAriaLabel(`${label} ${this.labelService.getUriBasenameLabel(edit.uri)}`);
		}
	}

	private openEdit({ editorOptions: options, openToSide }: IOpenEditorOptions): void {
		const group = openToSide ? SIDE_GROUP : undefined;
		if (this.edit.editKind === 'delete' && this.edit.beforeContentUri) {
			this.editorService.openEditor({ resource: this.edit.beforeContentUri, options }, group);
			return;
		}
		if (this.edit.editKind !== 'delete') {
			void this.openWorkspaceFileWithChangedSelection(options, group);
		}
	}

	private async openWorkspaceFileWithChangedSelection(
		options: IOpenEditorOptions['editorOptions'],
		group: typeof SIDE_GROUP | undefined,
	): Promise<void> {
		const applySelection = shouldSelectOnOpenFile(this.chatEditingService, this.edit.uri, this.edit.undoStopId);
		const selection = applySelection
			? await selectionFromBeforeAfterUris(
				this.fileService,
				this.edit.beforeContentUri,
				this.edit.uri,
			)
			: undefined;
		await this.editorService.openEditor({
			resource: this.edit.uri,
			options: { ...options, pinned: true, ...(selection ? { selection } : {}) },
		}, group);
	}

	hasSameContent(other: IChatRendererContent, _followingContent: IChatRendererContent[], _element: ChatTreeItem): boolean {
		if (other.kind !== 'externalEdit') {
			return false;
		}
		return (
			isEqual(other.uri, this.edit.uri) &&
			other.editKind === this.edit.editKind &&
			(other.diff?.added ?? 0) === (this.edit.diff?.added ?? 0) &&
			(other.diff?.removed ?? 0) === (this.edit.diff?.removed ?? 0)
		);
	}
}

function describeEdit(edit: IChatExternalEdit): { icon: ThemeIcon; label: string } {
	switch (edit.editKind) {
		case 'create':
			return { icon: Codicon.check, label: localize('chat.externalEdit.created', 'Created') };
		case 'delete':
			return { icon: Codicon.check, label: localize('chat.externalEdit.deleted', 'Deleted') };
		case 'rename':
			return { icon: Codicon.check, label: localize('chat.externalEdit.renamed', 'Renamed') };
		case 'edit':
			return { icon: Codicon.check, label: localize('chat.codeblock.edited', 'Edited') };
	}
}

async function selectionFromBeforeAfterUris(
	fileService: IFileService,
	beforeUri: URI | undefined,
	afterUri: URI,
): Promise<ITextEditorSelection | undefined> {
	try {
		if (!(await fileService.exists(afterUri))) {
			return undefined;
		}
		const after = (await fileService.readFile(afterUri)).value.toString();
		const before = beforeUri && await fileService.exists(beforeUri)
			? (await fileService.readFile(beforeUri)).value.toString()
			: '';
		const afterThenUri = beforeUri?.path.endsWith('.before')
			? beforeUri.with({ path: beforeUri.path.replace(/\.before$/, '.after') })
			: undefined;
		const afterThen = afterThenUri && await fileService.exists(afterThenUri)
			? (await fileService.readFile(afterThenUri)).value.toString()
			: undefined;
		const range = afterThen !== undefined
			? keptEditLineRangeInCurrent(before, afterThen, after)
			: changedLineRange(before, after);
		if (!range) {
			return undefined;
		}
		return {
			startLineNumber: range.startLine,
			startColumn: 1,
			endLineNumber: range.endLine,
			endColumn: 1073741824,
		};
	} catch {
		return undefined;
	}
}

