/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { newWriteableBufferStream, VSBuffer } from '../../../../../base/common/buffer.js';
import { CancellationToken, CancellationTokenSource } from '../../../../../base/common/cancellation.js';
import { Emitter, Event } from '../../../../../base/common/event.js';
import { Disposable } from '../../../../../base/common/lifecycle.js';
import { listenStream } from '../../../../../base/common/stream.js';
import { joinPath } from '../../../../../base/common/resources.js';
import { URI } from '../../../../../base/common/uri.js';
import { IMainProcessService } from '../../../../../platform/ipc/common/mainProcessService.js';
import { IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { IFileService } from '../../../../../platform/files/common/files.js';
import { ILogService } from '../../../../../platform/log/common/log.js';
import { asJson, IRequestService } from '../../../../../platform/request/common/request.js';
import { IWorkspaceContextService } from '../../../../../platform/workspace/common/workspace.js';
import { IPathService } from '../../../../services/path/common/pathService.js';
import {
	buildDroxHfHubResolveUrl,
	buildDroxHfHubSearchUrl,
	buildDroxHfHubTreeUrl,
	DROX_HF_HUB_USER_AGENT,
	DroxHfHubSort,
	expandDroxHfGgufShardPaths,
	IDroxHfHubGgufFile,
	IDroxHfHubSearchHit,
	parseDroxHfHubGgufFiles,
	parseDroxHfHubSearchHits,
} from '../../common/hfHub/droxHfHubApi.js';
import { EMPTY_DROX_HF_MACHINE, IDroxHfMachine, parseDroxHfMachine } from '../../common/hfHub/droxHfHubMachine.js';
import { IDroxHfHubPullProgress, IDroxHfHubService } from '../../common/hfHub/droxHfHubService.js';
import { DROX_ENGINE_CHANNEL_NAME, DroxEngineCommand } from '../../common/droxIpc.js';
import { resolveLlmCatalogConnection } from '../../common/droxLlmCatalog.js';
import { readWorkspaceDroxEnv } from '../../common/droxEnvFile.js';

const HF_HEADERS = {
	'User-Agent': DROX_HF_HUB_USER_AGENT,
	Accept: 'application/json',
};

function idlePull(): IDroxHfHubPullProgress {
	return {
		phase: 'idle',
		repo: '',
		path: '',
		ollamaName: '',
		dest: '',
		completed: 0,
		total: 0,
		status: '',
	};
}

export class DroxHfHubService extends Disposable implements IDroxHfHubService {

	declare readonly _serviceBrand: undefined;

	private readonly _onDidChangePull = this._register(new Emitter<IDroxHfHubPullProgress>());
	readonly onDidChangePull: Event<IDroxHfHubPullProgress> = this._onDidChangePull.event;

	private _pull: IDroxHfHubPullProgress = idlePull();
	private _pullCts: CancellationTokenSource | undefined;

	get pull(): IDroxHfHubPullProgress {
		return this._pull;
	}

	constructor(
		@IRequestService private readonly requestService: IRequestService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IWorkspaceContextService private readonly workspaceContextService: IWorkspaceContextService,
		@IFileService private readonly fileService: IFileService,
		@ILogService private readonly logService: ILogService,
		@IMainProcessService private readonly mainProcessService: IMainProcessService,
		@IPathService private readonly pathService: IPathService,
	) {
		super();
	}

	async probeMachine(): Promise<IDroxHfMachine> {
		try {
			const folder = this.workspaceContextService.getWorkspace().folders[0]?.uri.fsPath;
			const raw = await this.mainProcessService.getChannel(DROX_ENGINE_CHANNEL_NAME).call(DroxEngineCommand.ProbeHfMachine, { folder });
			return parseDroxHfMachine(raw) ?? EMPTY_DROX_HF_MACHINE;
		} catch (err) {
			this.logService.warn('[drox hf hub] probeMachine', err);
			return EMPTY_DROX_HF_MACHINE;
		}
	}

	async search(query: string, sort: DroxHfHubSort, limit: number, token: CancellationToken): Promise<readonly IDroxHfHubSearchHit[]> {
		const url = buildDroxHfHubSearchUrl(query, sort, limit);
		const ctx = await this.requestService.request({
			type: 'GET',
			url,
			headers: HF_HEADERS,
			timeout: 25_000,
			callSite: 'droxHfHub.search',
		}, token);
		const status = ctx.res.statusCode ?? 0;
		if (status >= 400) {
			throw new Error(`Hugging Face search HTTP ${status}`);
		}
		const json = await asJson<unknown>(ctx);
		return parseDroxHfHubSearchHits(json);
	}

	async listFiles(repo: string, machine: IDroxHfMachine, token: CancellationToken): Promise<readonly IDroxHfHubGgufFile[]> {
		const url = buildDroxHfHubTreeUrl(repo);
		const ctx = await this.requestService.request({
			type: 'GET',
			url,
			headers: HF_HEADERS,
			timeout: 25_000,
			callSite: 'droxHfHub.listFiles',
		}, token);
		const status = ctx.res.statusCode ?? 0;
		if (status >= 400) {
			throw new Error(`Hugging Face tree HTTP ${status}`);
		}
		const json = await asJson<unknown>(ctx);
		return parseDroxHfHubGgufFiles(json, machine);
	}

	cancelPull(): void {
		this._pullCts?.cancel();
	}

	async downloadGguf(repo: string, path: string, shards: number, token: CancellationToken): Promise<void> {
		if (this._pull.phase === 'pulling') {
			throw new Error('A download is already running.');
		}
		const files = expandDroxHfGgufShardPaths(path, shards);
		const home = this.pathService.userHome({ preferLocal: true });
		const repoParts = repo.split('/').filter(Boolean);
		const destDir = joinPath(home, '.drox', 'models', ...repoParts);
		await this.fileService.createFolder(destDir);
		const destLabel = destDir.fsPath;
		this._pullCts?.dispose();
		this._pullCts = new CancellationTokenSource(token);
		const cts = this._pullCts;
		this._setPull({
			phase: 'pulling',
			repo,
			path,
			ollamaName: destLabel,
			dest: destLabel,
			completed: 0,
			total: 0,
			status: 'starting',
		});
		try {
			const headers = await this._hubAuthHeaders();
			for (const filePath of files) {
				if (cts.token.isCancellationRequested) {
					break;
				}
				const dest = joinPath(destDir, filePath.split('/').pop() ?? filePath);
				await this._downloadOne(repo, filePath, dest, headers, cts.token);
			}
			if (cts.token.isCancellationRequested) {
				this._setPull({ ...this._pull, phase: 'cancelled', status: 'cancelled' });
				return;
			}
			this._setPull({ ...this._pull, phase: 'done', status: 'success', completed: this._pull.total || this._pull.completed });
		} catch (err) {
			if (cts.token.isCancellationRequested) {
				this._setPull({ ...this._pull, phase: 'cancelled', status: 'cancelled' });
				return;
			}
			const message = err instanceof Error ? err.message : String(err);
			this.logService.warn(`[drox-hf-hub] download failed: ${message}`);
			this._setPull({ ...this._pull, phase: 'error', status: 'error', error: message });
			throw err;
		} finally {
			cts.dispose();
			if (this._pullCts === cts) {
				this._pullCts = undefined;
			}
		}
	}

	private async _hubAuthHeaders(): Promise<Record<string, string>> {
		const headers: Record<string, string> = {
			'User-Agent': DROX_HF_HUB_USER_AGENT,
			Accept: '*/*',
		};
		const workspace = this.workspaceContextService.getWorkspace().folders[0]?.uri;
		const conn = await resolveLlmCatalogConnection(this.configurationService, this.fileService, workspace);
		const env = workspace ? await readWorkspaceDroxEnv(this.fileService, workspace) : {};
		const token = (conn.provider === 'huggingface' ? conn.apiKey : '') || env.HF_TOKEN || env.DROX_API_KEY || conn.apiKey;
		if (token && (token.startsWith('hf_') || conn.provider === 'huggingface')) {
			headers.Authorization = `Bearer ${token}`;
		}
		return headers;
	}

	private async _downloadOne(
		repo: string,
		filePath: string,
		dest: URI,
		headers: Record<string, string>,
		token: CancellationToken,
	): Promise<void> {
		const url = buildDroxHfHubResolveUrl(repo, filePath);
		const ctx = await this.requestService.request({
			type: 'GET',
			url,
			headers,
			timeout: 0,
			followRedirects: 8,
			callSite: 'droxHfHub.downloadGguf',
		}, token);
		const statusCode = ctx.res.statusCode ?? 0;
		if (statusCode >= 400) {
			throw new Error(`Hugging Face download HTTP ${statusCode} (${filePath})`);
		}
		const rawLen = ctx.res.headers['content-length'] ?? ctx.res.headers['Content-Length'];
		const fileTotal = Number(Array.isArray(rawLen) ? rawLen[0] : rawLen) || 0;
		const already = this._pull.completed;
		this._setPull({
			...this._pull,
			status: filePath,
			total: already + fileTotal,
		});
		const writeable = newWriteableBufferStream({ highWaterMark: 10 });
		const writePromise = this.fileService.writeFile(dest, writeable);
		let writeChain = Promise.resolve();
		await new Promise<void>((resolve, reject) => {
			let settled = false;
			const finishOk = () => {
				if (!settled) {
					settled = true;
					writeChain.then(() => {
						writeable.end();
						resolve();
					}, (err: Error) => {
						writeable.error(err);
						reject(err);
					});
				}
			};
			const finishErr = (err: Error) => {
				if (!settled) {
					settled = true;
					writeable.error(err);
					reject(err);
				}
			};
			listenStream(ctx.stream, {
				onData: (buf: VSBuffer) => {
					if (token.isCancellationRequested) {
						finishOk();
						return;
					}
					writeChain = writeChain.then(async () => {
						await writeable.write(buf);
						this._setPull({
							...this._pull,
							phase: 'pulling',
							completed: this._pull.completed + buf.byteLength,
						});
					});
				},
				onError: (err: Error) => finishErr(err),
				onEnd: () => finishOk(),
			}, token);
		});
		await writePromise;
	}

	private _setPull(next: IDroxHfHubPullProgress): void {
		this._pull = next;
		this._onDidChangePull.fire(next);
	}
}
