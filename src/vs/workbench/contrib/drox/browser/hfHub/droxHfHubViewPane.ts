/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as dom from '../../../../../base/browser/dom.js';
import { CancellationToken, CancellationTokenSource } from '../../../../../base/common/cancellation.js';
import { IContextKeyService } from '../../../../../platform/contextkey/common/contextkey.js';
import { IContextMenuService } from '../../../../../platform/contextview/browser/contextView.js';
import { IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { IHoverService } from '../../../../../platform/hover/browser/hover.js';
import { IInstantiationService } from '../../../../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../../../../platform/keybinding/common/keybinding.js';
import { INotificationService } from '../../../../../platform/notification/common/notification.js';
import { IOpenerService } from '../../../../../platform/opener/common/opener.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../../platform/storage/common/storage.js';
import { IThemeService } from '../../../../../platform/theme/common/themeService.js';
import { localize } from '../../../../../nls.js';
import { ViewPane } from '../../../../browser/parts/views/viewPane.js';
import { IViewletViewOptions } from '../../../../browser/parts/views/viewsViewlet.js';
import { IViewDescriptorService } from '../../../../common/views.js';
import { DroxHfFit, DroxHfHubSort, formatDroxHfBytes, IDroxHfHubGgufFile, IDroxHfHubSearchHit } from '../../common/hfHub/droxHfHubApi.js';
import { bestDroxHfFit, droxHfFitSortScore, EMPTY_DROX_HF_MACHINE, IDroxHfMachine, parseDroxHfMachine } from '../../common/hfHub/droxHfHubMachine.js';
import { IDroxHfHubService } from '../../common/hfHub/droxHfHubService.js';
import './media/droxHfHub.css';

const MACHINE_OVERRIDE_KEY = 'drox.hfHub.machineOverride';

export class DroxHfHubViewPane extends ViewPane {

	private _body: HTMLElement | undefined;
	private _query = '';
	private _sort: DroxHfHubSort = 'thisPc';
	private _probed: IDroxHfMachine = EMPTY_DROX_HF_MACHINE;
	private _machine: IDroxHfMachine = EMPTY_DROX_HF_MACHINE;
	private _savedOverride = false;
	private _hits: readonly IDroxHfHubSearchHit[] = [];
	private _files = new Map<string, readonly IDroxHfHubGgufFile[]>();
	private _open = new Set<string>();
	private _busy = false;
	private _error = '';
	private _searchCts: CancellationTokenSource | undefined;

	constructor(
		options: IViewletViewOptions,
		@IKeybindingService keybindingService: IKeybindingService,
		@IContextMenuService contextMenuService: IContextMenuService,
		@IConfigurationService configurationService: IConfigurationService,
		@IContextKeyService contextKeyService: IContextKeyService,
		@IViewDescriptorService viewDescriptorService: IViewDescriptorService,
		@IInstantiationService instantiationService: IInstantiationService,
		@IOpenerService openerService: IOpenerService,
		@IThemeService themeService: IThemeService,
		@IHoverService hoverService: IHoverService,
		@IDroxHfHubService private readonly hub: IDroxHfHubService,
		@INotificationService private readonly notificationService: INotificationService,
		@IStorageService private readonly storageService: IStorageService,
	) {
		super(options, keybindingService, contextMenuService, configurationService, contextKeyService, viewDescriptorService, instantiationService, openerService, themeService, hoverService);
		const raw = this.storageService.get(MACHINE_OVERRIDE_KEY, StorageScope.PROFILE);
		if (raw) {
			try {
				const parsed = parseDroxHfMachine(JSON.parse(raw));
				if (parsed) {
					this._machine = parsed;
					this._savedOverride = true;
				}
			} catch {
				// ignore bad storage
			}
		}
		this._register(this.hub.onDidChangePull(() => this._render()));
	}

	protected override renderBody(container: HTMLElement): void {
		super.renderBody(container);
		container.classList.add('drox-hf-hub-host');
		this._body = dom.append(container, dom.$('.drox-hf-hub-root'));
		this._render();
		void this._boot();
	}

	protected override layoutBody(height: number, width: number): void {
		super.layoutBody(height, width);
		if (this._body) {
			this._body.style.height = `${height}px`;
			this._body.style.width = `${width}px`;
		}
	}

	override focus(): void {
		super.focus();
		this._body?.querySelector('input')?.focus();
	}

	private async _boot(): Promise<void> {
		this._probed = await this.hub.probeMachine();
		if (!this._savedOverride) {
			this._machine = this._probed;
		}
		this._render();
		await this._search();
	}

	private _render(): void {
		if (!this._body) {
			return;
		}
		dom.clearNode(this._body);

		dom.append(this._body, dom.$('h3', undefined, localize('drox.hfHub.title', 'Models')));
		dom.append(this._body, dom.$('p.drox-hf-hub-muted', undefined, localize(
			'drox.hfHub.blurb',
			'Search Hugging Face GGUF repos. Rows are colored from this PC (VRAM, RAM, disk, CPU). Download writes files under ~/.drox/models.',
		)));

		const searchRow = dom.append(this._body, dom.$('.drox-hf-hub-row'));
		const query = dom.append(searchRow, dom.$('input')) as HTMLInputElement;
		query.type = 'search';
		query.placeholder = localize('drox.hfHub.searchPlaceholder', 'qwen coder, llama, …');
		query.value = this._query;
		query.onkeydown = e => {
			if (e.key === 'Enter') {
				this._query = query.value;
				void this._search();
			}
		};

		const go = dom.append(searchRow, dom.$('button')) as HTMLButtonElement;
		go.textContent = localize('drox.hfHub.search', 'Search');
		go.disabled = this._busy;
		go.onclick = () => {
			this._query = query.value;
			void this._search();
		};

		const filterRow = dom.append(this._body, dom.$('.drox-hf-hub-row'));
		const sort = dom.append(filterRow, dom.$('select')) as HTMLSelectElement;
		for (const [value, label] of [
			['thisPc', localize('drox.hfHub.sortThisPc', 'This PC')],
			['downloads', localize('drox.hfHub.sortDownloads', 'Downloads')],
			['lastModified', localize('drox.hfHub.sortUpdated', 'Updated')],
			['likes', localize('drox.hfHub.sortLikes', 'Likes')],
			['trendingScore', localize('drox.hfHub.sortTrending', 'Trending')],
		] as const) {
			const opt = document.createElement('option');
			opt.value = value;
			opt.textContent = label;
			if (value === this._sort) {
				opt.selected = true;
			}
			sort.appendChild(opt);
		}
		sort.onchange = () => {
			this._sort = sort.value as DroxHfHubSort;
			void this._search();
		};

		this._hwRow(this._body);

		if (this._error) {
			dom.append(this._body, dom.$('p.drox-hf-hub-muted', undefined, this._error));
		}
		if (this._busy && this._hits.length === 0) {
			dom.append(this._body, dom.$('p.drox-hf-hub-muted', undefined, localize('drox.hfHub.loading', 'Searching…')));
		}

		const list = dom.append(this._body, dom.$('.drox-hf-hub-list'));
		for (const hit of this._hits) {
			const files = this._files.get(hit.repo);
			const repoFit = files ? bestDroxHfFit(files.map(f => f.fit)) : 'unknown';
			const row = dom.append(list, dom.$(`.drox-hf-hub-repo.fit-${repoFit}`));
			const head = dom.append(row, dom.$('button.drox-hf-hub-repo-head')) as HTMLButtonElement;
			const title = dom.append(head, dom.$('span'));
			title.textContent = hit.repo;
			const meta = dom.append(head, dom.$('span.drox-hf-hub-repo-meta'));
			const bits = [
				localize('drox.hfHub.downloads', '{0} dl', hit.downloads),
				hit.updated,
			];
			if (hit.gated) {
				bits.push(localize('drox.hfHub.gated', 'gated'));
			}
			if (files) {
				bits.push(this._fitLabel(repoFit));
			}
			meta.textContent = bits.filter(Boolean).join(' · ');
			head.onclick = () => void this._toggleRepo(hit.repo);

			if (this._open.has(hit.repo)) {
				const filesBox = dom.append(row, dom.$('.drox-hf-hub-files'));
				if (!files) {
					dom.append(filesBox, dom.$('span.drox-hf-hub-muted', undefined, localize('drox.hfHub.filesLoading', 'Listing files…')));
				} else if (files.length === 0) {
					dom.append(filesBox, dom.$('span.drox-hf-hub-muted', undefined, localize('drox.hfHub.noGguf', 'No GGUF files.')));
				} else {
					for (const file of files) {
						const line = dom.append(filesBox, dom.$(`.drox-hf-hub-file.fit-${file.fit}`));
						const name = dom.append(line, dom.$('span.drox-hf-hub-file-name'));
						name.textContent = `${file.quant ?? file.path} · ${formatDroxHfBytes(file.size)} · ${this._fitLabel(file.fit)}`;
						name.title = file.path;
						const pull = dom.append(line, dom.$('button')) as HTMLButtonElement;
						pull.textContent = localize('drox.hfHub.pull', 'Download');
						pull.disabled = this.hub.pull.phase === 'pulling' || file.fit === 'no';
						pull.onclick = () => void this._pull(hit.repo, file.path, file.shards);
					}
				}
			}
		}

		const pull = this.hub.pull;
		if (pull.phase !== 'idle') {
			const box = dom.append(this._body, dom.$('.drox-hf-hub-progress'));
			const label = pull.phase === 'pulling'
				? localize('drox.hfHub.pulling', 'Downloading {0}', pull.ollamaName)
				: pull.phase === 'done'
					? localize('drox.hfHub.pulled', 'Saved {0}', pull.ollamaName)
					: pull.phase === 'cancelled'
						? localize('drox.hfHub.cancelled', 'Cancelled')
						: (pull.error ?? pull.status);
			dom.append(box, dom.$('div', undefined, `${label}${pull.status && pull.phase === 'pulling' ? ` — ${pull.status}` : ''}`));
			if (pull.total > 0) {
				const meter = dom.append(box, dom.$('meter')) as HTMLMeterElement;
				meter.max = pull.total;
				meter.value = pull.completed;
			}
			if (pull.phase === 'pulling') {
				const cancel = dom.append(box, dom.$('button')) as HTMLButtonElement;
				cancel.textContent = localize('drox.hfHub.cancel', 'Cancel');
				cancel.onclick = () => this.hub.cancelPull();
			}
		}
	}

	private _hwRow(parent: HTMLElement): void {
		const row = dom.append(parent, dom.$('.drox-hf-hub-hw'));
		this._numField(row, localize('drox.hfHub.vram', 'VRAM GB'), this._machine.vramGb, v => this._patchMachine({ vramGb: v }));
		this._numField(row, localize('drox.hfHub.ram', 'RAM GB'), this._machine.ramGb, v => this._patchMachine({ ramGb: v }));
		this._numField(row, localize('drox.hfHub.ssd', 'SSD GB'), this._machine.ssdGb, v => this._patchMachine({ ssdGb: v }));
		this._numField(row, localize('drox.hfHub.cores', 'CPU cores'), this._machine.cpuCores, v => this._patchMachine({ cpuCores: Math.round(v) }), 1);
		this._textField(row, localize('drox.hfHub.cpu', 'CPU'), this._machine.cpuName, name => this._patchMachine({ cpuName: name }), 'drox-hf-hub-field-cpu');

		const save = dom.append(row, dom.$('button')) as HTMLButtonElement;
		save.textContent = localize('drox.hfHub.saveHw', 'Save');
		save.onclick = () => {
			this.storageService.store(MACHINE_OVERRIDE_KEY, JSON.stringify(this._machine), StorageScope.PROFILE, StorageTarget.MACHINE);
			this._savedOverride = true;
			this._rerank();
		};

		const reset = dom.append(row, dom.$('button')) as HTMLButtonElement;
		reset.textContent = localize('drox.hfHub.resetHw', 'Reset');
		reset.onclick = () => {
			this.storageService.remove(MACHINE_OVERRIDE_KEY, StorageScope.PROFILE);
			this._savedOverride = false;
			this._machine = this._probed;
			this._rerank();
		};

		const src = this._savedOverride
			? localize('drox.hfHub.hwSaved', 'Saved override')
			: localize('drox.hfHub.hwProbed', 'This PC');
		dom.append(parent, dom.$('p.drox-hf-hub-muted', undefined, src));
	}

	private _numField(row: HTMLElement, label: string, value: number, apply: (n: number) => void, step = 0.1): HTMLInputElement {
		const wrap = dom.append(row, dom.$('label.drox-hf-hub-field'));
		wrap.append(label);
		const input = dom.append(wrap, dom.$('input')) as HTMLInputElement;
		input.type = 'number';
		input.min = '0';
		input.step = String(step);
		input.value = value ? String(value) : '';
		input.onchange = () => {
			const next = Number(input.value);
			if (!Number.isFinite(next) || next < 0) {
				return;
			}
			apply(next);
		};
		return input;
	}

	private _textField(row: HTMLElement, label: string, value: string, apply: (s: string) => void, extraClass?: string): HTMLInputElement {
		const wrap = dom.append(row, extraClass ? dom.$(`label.drox-hf-hub-field.${extraClass}`) : dom.$('label.drox-hf-hub-field'));
		wrap.append(label);
		const input = dom.append(wrap, dom.$('input')) as HTMLInputElement;
		input.type = 'text';
		input.value = value;
		input.onchange = () => apply(input.value.trim());
		return input;
	}

	private _patchMachine(partial: Partial<IDroxHfMachine>): void {
		this._machine = { ...this._machine, ...partial };
		this._rerank();
	}

	private _rerank(): void {
		this._files.clear();
		this._render();
		if (this._sort === 'thisPc' && this._hits.length) {
			void this._prefetchFits(this._searchCts?.token ?? CancellationToken.None);
		}
	}

	private _fitLabel(fit: DroxHfFit): string {
		switch (fit) {
			case 'fits': return localize('drox.hfHub.fitFits', 'FITS');
			case 'tight': return localize('drox.hfHub.fitTight', 'TIGHT');
			case 'offload': return localize('drox.hfHub.fitOffload', 'CPU');
			case 'no': return localize('drox.hfHub.fitNo', 'NO');
			default: return '?';
		}
	}

	private async _search(): Promise<void> {
		this._searchCts?.cancel();
		this._searchCts = new CancellationTokenSource();
		const token = this._searchCts.token;
		this._busy = true;
		this._error = '';
		this._render();
		try {
			this._hits = await this.hub.search(this._query, this._sort, 40, token);
			this._files.clear();
			this._open.clear();
			if (this._sort === 'thisPc') {
				await this._prefetchFits(token);
			}
		} catch (err) {
			if (!token.isCancellationRequested) {
				this._error = err instanceof Error ? err.message : String(err);
				this._hits = [];
			}
		} finally {
			this._busy = false;
			this._render();
		}
	}

	private async _prefetchFits(token: CancellationToken): Promise<void> {
		const repos = this._hits.slice(0, 24).map(h => h.repo);
		const chunk = 5;
		for (let i = 0; i < repos.length; i += chunk) {
			if (token.isCancellationRequested) {
				return;
			}
			await Promise.all(repos.slice(i, i + chunk).map(async repo => {
				try {
					const files = await this.hub.listFiles(repo, this._machine, token);
					this._files.set(repo, files);
				} catch {
					this._files.set(repo, []);
				}
			}));
		}
		this._hits = [...this._hits].sort((a, b) => {
			const fa = this._files.get(a.repo) ?? [];
			const fb = this._files.get(b.repo) ?? [];
			const ba = bestDroxHfFit(fa.map(f => f.fit));
			const bb = bestDroxHfFit(fb.map(f => f.fit));
			const sa = fa.find(f => f.fit === ba)?.size ?? Number.MAX_SAFE_INTEGER;
			const sb = fb.find(f => f.fit === bb)?.size ?? Number.MAX_SAFE_INTEGER;
			return droxHfFitSortScore(ba, sa, this._machine.cpuCores) - droxHfFitSortScore(bb, sb, this._machine.cpuCores);
		});
	}

	private async _toggleRepo(repo: string): Promise<void> {
		if (this._open.has(repo)) {
			this._open.delete(repo);
			this._render();
			return;
		}
		this._open.add(repo);
		this._render();
		if (this._files.has(repo)) {
			return;
		}
		try {
			const files = await this.hub.listFiles(repo, this._machine, CancellationToken.None);
			this._files.set(repo, files);
		} catch (err) {
			this.notificationService.error(err instanceof Error ? err.message : String(err));
			this._open.delete(repo);
		}
		this._render();
	}

	private async _pull(repo: string, path: string, shards: number): Promise<void> {
		try {
			await this.hub.downloadGguf(repo, path, shards, CancellationToken.None);
			this.notificationService.info(localize('drox.hfHub.pullDone', 'GGUF saved under ~/.drox/models.'));
		} catch (err) {
			if (this.hub.pull.phase !== 'cancelled') {
				this.notificationService.error(err instanceof Error ? err.message : String(err));
			}
		}
	}
}
