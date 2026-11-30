/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { Emitter, Event } from '../../../../../base/common/event.js';
import { Disposable } from '../../../../../base/common/lifecycle.js';
import { URI } from '../../../../../base/common/uri.js';
import { createDecorator } from '../../../../../platform/instantiation/common/instantiation.js';
import { InstantiationType, registerSingleton } from '../../../../../platform/instantiation/common/extensions.js';
import { IFileService } from '../../../../../platform/files/common/files.js';
import { IWorkspaceContextService } from '../../../../../platform/workspace/common/workspace.js';
import { EditorResourceAccessor, SideBySideEditor } from '../../../../common/editor.js';
import { IEditorService } from '../../../../services/editor/common/editorService.js';
import { IDroxEngineService } from '../../common/droxEngineService.js';
import { defaultDroxSdtcmDisplay, IDroxSdtcmSavedDisplay, savedDroxSdtcmDisplay } from '../../common/sdtcm/droxSdtcmDisplay.js';
import { emptyDroxSdtcmMap, DroxSdtcmForm, DroxSdtcmKind, IDroxSdtcmMap } from '../../common/sdtcm/droxSdtcmMap.js';
import { IDroxSdtcmFolderCount, normalizeDroxSdtcmMapRoot, tallyDroxSdtcmFolders } from '../../common/sdtcm/droxSdtcmMapRoot.js';
import { applyDroxSdtcmTrackNotification, emptyDroxSdtcmTrack, IDroxSdtcmTrackSnapshot, snapshotDroxSdtcmTrack } from '../../common/sdtcm/track/droxSdtcmTrack.js';
import { listDroxSdtcmSources, readDroxSdtcmDisplay, readDroxSdtcmMapRoots, writeDroxSdtcmDisplay, writeDroxSdtcmMapRoots } from './droxSdtcmFiles.js';

export const IDroxSdtcmService = createDecorator<IDroxSdtcmService>('droxSdtcmService');

export interface IDroxSdtcmSnapshot {
	readonly phase: 'idle';
	readonly mode: 'none';
	readonly message: string;
	readonly step: number;
	readonly maxSteps: number;
	readonly progress: string;
	readonly journal: readonly string[];
	readonly exchanges: readonly { readonly role: 'engine' | 'agent'; readonly text: string }[];
	readonly map: IDroxSdtcmMap;
	readonly mapRoots: readonly string[];
	readonly folders: readonly IDroxSdtcmFolderCount[];
	readonly files: readonly string[];
	readonly tags: readonly [];
}

export interface IDroxSdtcmDisplay {
	readonly kinds: ReadonlySet<DroxSdtcmKind>;
	readonly forms: ReadonlySet<DroxSdtcmForm>;
	readonly links: boolean;
	readonly move: boolean;
	readonly focus: readonly string[];
	readonly pins: readonly string[];
	readonly visibleTags: ReadonlySet<string>;
}

export interface IDroxSdtcmReveal {
	readonly file: string;
	readonly line: number;
}

export interface IDroxSdtcmService {
	readonly _serviceBrand: undefined;
	readonly onDidChange: Event<IDroxSdtcmSnapshot>;
	readonly onDidChangeDisplay: Event<IDroxSdtcmDisplay>;
	readonly onDidReveal: Event<IDroxSdtcmReveal>;
	readonly onDidChangeTrack: Event<IDroxSdtcmTrackSnapshot>;
	getSnapshot(): IDroxSdtcmSnapshot;
	getTrack(): IDroxSdtcmTrackSnapshot;
	getDisplay(): IDroxSdtcmDisplay;
	setDisplay(display: IDroxSdtcmDisplay): void;
	reveal(file: string, line: number): void;
	open(workspace: URI): Promise<void>;
	pinSessionFolder(workspace: URI): void;
	takeSessionPin(): URI | undefined;
	getMapRoots(): readonly string[];
	setMapRoots(paths: readonly string[]): Promise<string>;
}

export class DroxSdtcmService extends Disposable implements IDroxSdtcmService {

	declare readonly _serviceBrand: undefined;

	private readonly _onDidChange = this._register(new Emitter<IDroxSdtcmSnapshot>());
	readonly onDidChange = this._onDidChange.event;
	private readonly _onDidChangeDisplay = this._register(new Emitter<IDroxSdtcmDisplay>());
	readonly onDidChangeDisplay = this._onDidChangeDisplay.event;
	private readonly _onDidReveal = this._register(new Emitter<IDroxSdtcmReveal>());
	readonly onDidReveal = this._onDidReveal.event;
	private readonly _onDidChangeTrack = this._register(new Emitter<IDroxSdtcmTrackSnapshot>());
	readonly onDidChangeTrack = this._onDidChangeTrack.event;
	private _track = emptyDroxSdtcmTrack();
	private _display: IDroxSdtcmDisplay = {
		kinds: new Set<DroxSdtcmKind>(['type', 'operation', 'value', 'source']),
		forms: new Set<DroxSdtcmForm>(['declare', 'apply']),
		links: true,
		move: true,
		focus: [],
		pins: [],
		visibleTags: new Set<string>(),
	};
	private _workspace: URI | undefined;
	private _sessionPin: URI | undefined;
	private _loadedKey: string | undefined;
	private _map = emptyDroxSdtcmMap();
	private _message = 'Open the tab to load the map.';
	private _mapRoots: string[] = [];
	private _folders: IDroxSdtcmFolderCount[] = [];
	private _files: string[] = [];
	private _indexToken = 0;

	constructor(
		@IFileService private readonly fileService: IFileService,
		@IDroxEngineService private readonly engineService: IDroxEngineService,
		@IWorkspaceContextService private readonly workspaceContextService: IWorkspaceContextService,
		@IEditorService private readonly editorService: IEditorService,
	) {
		super();
		this._register(this.engineService.onNotification(event => {
			this._onAgentTrack(event.method, event.params);
		}));
		this._register(this.editorService.onDidActiveEditorChange(() => this._onIdeFileOpen()));
	}

	reveal(file: string, line: number): void {
		this._onDidReveal.fire({ file, line: line > 0 ? line : 1 });
	}

	getDisplay(): IDroxSdtcmDisplay {
		return this._display;
	}

	setDisplay(display: IDroxSdtcmDisplay): void {
		this._display = {
			kinds: new Set(display.kinds),
			forms: new Set(display.forms),
			links: display.links,
			move: display.move,
			focus: [...new Set(display.focus)],
			pins: [...new Set(display.pins)],
			visibleTags: new Set(display.visibleTags),
		};
		this._onDidChangeDisplay.fire(this._display);
		void this._writeDisplay();
	}

	getTrack(): IDroxSdtcmTrackSnapshot {
		return snapshotDroxSdtcmTrack(this._track);
	}

	private _onAgentTrack(method: string, params: unknown): void {
		const folder = this._workspace ?? this.workspaceContextService.getWorkspace().folders[0]?.uri;
		const next = applyDroxSdtcmTrackNotification(this._track, method, params, folder?.fsPath ?? '');
		if (next === this._track) {
			return;
		}
		this._track = next;
		this._onDidChangeTrack.fire(snapshotDroxSdtcmTrack(next));
	}

	private _onIdeFileOpen(): void {
		const uri = EditorResourceAccessor.getOriginalUri(this.editorService.activeEditor, { supportSideBySide: SideBySideEditor.PRIMARY });
		if (!uri || uri.scheme === 'drox-sdtcm' || uri.scheme === 'untitled') {
			return;
		}
		this._onAgentTrack('agent/event', {
			event: { kind: 'tool_start', id: 'ide-open', name: 'file_read', arguments: { path: uri.fsPath } },
		});
	}

	getSnapshot(): IDroxSdtcmSnapshot {
		return {
			phase: 'idle',
			mode: 'none',
			message: this._message,
			step: 0,
			maxSteps: 0,
			progress: '',
			journal: [],
			exchanges: [],
			map: this._map,
			mapRoots: this._mapRoots,
			folders: this._folders,
			files: this._files,
			tags: [],
		};
	}

	pinSessionFolder(workspace: URI): void {
		this._sessionPin = workspace;
	}

	takeSessionPin(): URI | undefined {
		const pin = this._sessionPin;
		this._sessionPin = undefined;
		return pin;
	}

	async open(workspace: URI): Promise<void> {
		if (this._loadedKey === workspace.toString()) {
			this._emit();
			return;
		}
		await this._load(workspace);
	}

	getMapRoots(): readonly string[] {
		return this._mapRoots;
	}

	async setMapRoots(paths: readonly string[]): Promise<string> {
		const workspace = this._workspace;
		if (!workspace) {
			return 'Open a folder first.';
		}
		const relative: string[] = [];
		for (const raw of paths) {
			const path = normalizeDroxSdtcmMapRoot(raw);
			if (!path) {
				return 'Use a path inside the open folder, without ..';
			}
			try {
				const stat = await this.fileService.resolve(URI.joinPath(workspace, ...path.split('/')));
				if (!stat.isDirectory) {
					return 'This path is not a folder.';
				}
			} catch {
				return 'This folder was not found.';
			}
			if (!relative.includes(path)) {
				relative.push(path);
			}
		}
		relative.sort();
		this._mapRoots = relative;
		await writeDroxSdtcmMapRoots(this.fileService, workspace, relative);
		this._message = this._terrainMessage();
		this._emit();
		return '';
	}

	private async _indexSources(): Promise<void> {
		const workspace = this._workspace;
		if (!workspace) {
			return;
		}
		const token = ++this._indexToken;
		if (this._files.length) {
			this._message = `Indexing ${this._files.length} source file(s)…`;
		} else {
			this._message = 'Indexing the folder…';
		}
		this._emit();
		let lastEmit = 0;
		const files = await listDroxSdtcmSources(this.fileService, workspace, '', batch => {
			if (token !== this._indexToken) {
				return;
			}
			this._files = batch.slice();
			this._folders = tallyDroxSdtcmFolders(this._files);
			const now = Date.now();
			if (lastEmit !== 0 && now - lastEmit < 200) {
				return;
			}
			lastEmit = now;
			this._message = `Indexing ${batch.length} source file(s)…`;
			this._emit();
		});
		if (token !== this._indexToken) {
			return;
		}
		this._files = files;
		this._folders = tallyDroxSdtcmFolders(files);
		this._message = this._terrainMessage();
		this._emit();
	}

	private _rootLabel(): string {
		if (!this._mapRoots.length) {
			return 'the whole folder';
		}
		if (this._mapRoots.length === 1) {
			return this._mapRoots[0]!;
		}
		return `${this._mapRoots.length} folders`;
	}

	private async _load(workspace: URI): Promise<void> {
		this._workspace = workspace;
		this._loadedKey = workspace.toString();
		this._map = emptyDroxSdtcmMap();
		const saved = await readDroxSdtcmDisplay(this.fileService, workspace);
		const display = saved ? savedDroxSdtcmDisplay(saved, []) : defaultDroxSdtcmDisplay([]);
		this._display = {
			kinds: new Set(display.kinds),
			forms: new Set(display.forms),
			links: display.links,
			move: display.move,
			focus: [...display.focus],
			pins: [...(display.pins ?? [])],
			visibleTags: new Set(display.visibleTags ?? []),
		};
		this._onDidChangeDisplay.fire(this._display);
		this._mapRoots = await readDroxSdtcmMapRoots(this.fileService, workspace);
		this._files = [];
		this._folders = [];
		this._message = this._terrainMessage();
		this._emit();
		void this._indexSources();
	}

	private _terrainMessage(): string {
		const n = this._files.length;
		return n
			? `${n} files on the map · ${this._rootLabel()}.`
			: `Folder silhouette · ${this._rootLabel()}.`;
	}

	private async _writeDisplay(): Promise<void> {
		if (!this._workspace) {
			return;
		}
		const saved: IDroxSdtcmSavedDisplay = {
			kinds: [...this._display.kinds],
			forms: [...this._display.forms],
			links: this._display.links,
			move: this._display.move,
			focus: this._display.focus,
			pins: this._display.pins,
			visibleTags: [...this._display.visibleTags],
		};
		await writeDroxSdtcmDisplay(this.fileService, this._workspace, saved);
	}

	private _emit(): void {
		this._onDidChange.fire(this.getSnapshot());
	}
}

registerSingleton(IDroxSdtcmService, DroxSdtcmService, InstantiationType.Delayed);
