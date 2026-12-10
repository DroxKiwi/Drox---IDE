/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import './media/droxAgentsChatStatusBar.css';
import * as dom from '../../../../../base/browser/dom.js';
import { getDefaultHoverDelegate } from '../../../../../base/browser/ui/hover/hoverDelegateFactory.js';
import { StandardKeyboardEvent } from '../../../../../base/browser/keyboardEvent.js';
import { KeyCode } from '../../../../../base/common/keyCodes.js';
import { disposableTimeout } from '../../../../../base/common/async.js';
import { Disposable, DisposableStore, MutableDisposable } from '../../../../../base/common/lifecycle.js';
import { localize } from '../../../../../nls.js';
import { IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { IHoverService } from '../../../../../platform/hover/browser/hover.js';
import { IInstantiationService } from '../../../../../platform/instantiation/common/instantiation.js';
import { INotificationService } from '../../../../../platform/notification/common/notification.js';
import { URI } from '../../../../../base/common/uri.js';
import { join } from '../../../../../base/common/path.js';
import { IFileService } from '../../../../../platform/files/common/files.js';
import { IWorkspaceContextService } from '../../../../../platform/workspace/common/workspace.js';
import { formatDroxContextUsageStatFromConfig, formatDroxCycleElapsed } from '../../common/droxChatUiStatsFormat.js';
import { parseDroxSessionUiStats } from '../../common/droxSession.js';
import { droxWorkspaceSessionsDir } from '../../common/droxWorkspacePaths.js';
import { getDroxSessionsProviderInstance } from '../../../../../sessions/contrib/providers/drox/browser/droxSessionsProviderAccessor.js';
import { droxContextFillPercent } from '../../common/droxNumCtx.js';
import { isDroxNativeChatStackEnabled } from '../../common/droxAgentsConfiguration.js';
import { DroxChatSessionUri, shouldMountDroxComposerChrome } from '../../common/droxAgentsSession.js';
import { IDroxAgentsChatUiStatsService } from './droxAgentsChatUiStatsService.js';
import { IDroxChatSessionService } from '../../common/droxChatSessionService.js';
import { DroxSlashHostMessage, IDroxSlashCommandService } from '../../common/droxSlashCommandService.js';
import { IChatService } from '../../../chat/common/chatService/chatService.js';
import { IChatWidgetService, type IChatWidget } from '../../../chat/browser/chat.js';

const $ = dom.$;
const CTX_COMPACT_ARM_MS = 2000;

export async function readDroxSessionUiStatsFile(
	fileService: IFileService,
	workspacePath: string,
	sessionId: string,
): Promise<ReturnType<typeof parseDroxSessionUiStats>> {
	try {
		const uri = URI.file(join(droxWorkspaceSessionsDir(workspacePath), `${sessionId}.ui-stats.json`));
		const raw = (await fileService.readFile(uri)).value.toString();
		return parseDroxSessionUiStats(raw);
	} catch {
		return undefined;
	}
}

export class DroxAgentsChatStatusBar extends Disposable {

	readonly domNode: HTMLElement;

	private readonly _tokInEl: HTMLElement;
	private readonly _tokOutEl: HTMLElement;
	private readonly _cycleEl: HTMLElement;
	private readonly _ctxStat: HTMLElement;
	private readonly _ctxPie: HTMLElement;
	private readonly _ctxEl: HTMLElement;
	private _compactBusy = false;
	private _ctxArmed = false;
	private readonly _ctxArmTimer = this._register(new MutableDisposable());

	constructor(
		@IDroxAgentsChatUiStatsService private readonly uiStatsService: IDroxAgentsChatUiStatsService,
		@IHoverService hoverService: IHoverService,
		@IDroxSlashCommandService private readonly slashCommandService: IDroxSlashCommandService,
		@IDroxChatSessionService private readonly chatSessionService: IDroxChatSessionService,
		@IChatService private readonly chatService: IChatService,
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@INotificationService private readonly notificationService: INotificationService,
		@IFileService private readonly fileService: IFileService,
		@IWorkspaceContextService private readonly workspaceContextService: IWorkspaceContextService,
	) {
		super();

		this.domNode = $('footer.drox-agents-chat-status.status');
		this.domNode.setAttribute('role', 'status');
		this.domNode.setAttribute('aria-label', localize('droxChatStatusBar', 'Token usage'));

		dom.append(this.domNode, $('.spacer'));

		const tokIn = dom.append(this.domNode, $('span.stat'));
		tokIn.title = localize('droxChatTokensIn', 'Cumulative input tokens this session');
		dom.append(tokIn, $('span')).textContent = '↑ ';
		this._tokInEl = dom.append(tokIn, $('strong'));

		const tokOut = dom.append(this.domNode, $('span.stat'));
		tokOut.title = localize('droxChatTokensOut', 'Cumulative output tokens this session');
		dom.append(tokOut, $('span')).textContent = '↓ ';
		this._tokOutEl = dom.append(tokOut, $('strong'));

		const cycle = dom.append(this.domNode, $('span.stat.stat-cycle'));
		cycle.title = localize('droxChatCycleTime', 'Cycle time since your last message');
		this._cycleEl = dom.append(cycle, $('strong'));
		this._cycleEl.textContent = '00:00:00';

		this._ctxStat = dom.append(this.domNode, $('span.stat.stat-ctx'));
		this._ctxStat.classList.add('is-clickable');
		this._ctxStat.tabIndex = 0;
		this._ctxStat.setAttribute('role', 'button');
		this._ctxPie = dom.append(this._ctxStat, $('span.stat-ctx-pie'));
		this._ctxPie.setAttribute('aria-hidden', 'true');
		dom.append(this._ctxStat, $('span')).textContent = 'ctx ';
		this._ctxEl = dom.append(this._ctxStat, $('strong'));

		const compactHint = localize(
			'droxChatCtxCompactHint',
			'Hover for 2 seconds, then click to compact the conversation (same as /compact).',
		);
		this._register(hoverService.setupManagedHover(getDefaultHoverDelegate('element'), this._ctxStat, () => compactHint));
		this._register(dom.addDisposableListener(this._ctxStat, dom.EventType.MOUSE_ENTER, () => this._armCtxCompact()));
		this._register(dom.addDisposableListener(this._ctxStat, dom.EventType.MOUSE_LEAVE, () => this._disarmCtxCompact()));
		this._register(dom.addDisposableListener(this._ctxStat, dom.EventType.FOCUS, () => this._armCtxCompact()));
		this._register(dom.addDisposableListener(this._ctxStat, dom.EventType.BLUR, () => this._disarmCtxCompact()));
		this._register(dom.addDisposableListener(this._ctxStat, 'click', e => {
			e.preventDefault();
			if (!this._ctxArmed) {
				return;
			}
			void this._compactFromGauge();
		}));
		this._register(dom.addDisposableListener(this._ctxStat, 'keydown', e => {
			const key = new StandardKeyboardEvent(e);
			if (key.keyCode === KeyCode.Enter || key.keyCode === KeyCode.Space) {
				e.preventDefault();
				if (!this._ctxArmed) {
					return;
				}
				void this._compactFromGauge();
			}
		}));

		this._register(this.uiStatsService.onDidChange(() => this._render()));
		const hookWidget = (widget: { onDidChangeViewModel: IChatWidget['onDidChangeViewModel'] }) => {
			this._register(widget.onDidChangeViewModel(() => this._restoreGaugeFromDisk()));
		};
		const current = this.chatWidgetService.lastFocusedWidget;
		if (current) {
			hookWidget(current);
		}
		this._register(this.chatWidgetService.onDidAddWidget(widget => {
			hookWidget(widget);
			this._restoreGaugeFromDisk();
		}));
		this._register(this.chatWidgetService.onDidChangeFocusedSession(() => this._restoreGaugeFromDisk()));
		this._restoreGaugeFromDisk();
		this._render();
	}

	/** Le modèle a déjà écrit `*.ui-stats.json` ; le widget restauré ne repasse pas par l’historique. */
	private _restoreGaugeFromDisk(): void {
		const resource = this.chatWidgetService.lastFocusedWidget?.viewModel?.sessionResource;
		const sessionId = resource ? DroxChatSessionUri.parseSessionId(resource) : undefined;
		const workspacePath = resource
			? (getDroxSessionsProviderInstance()?.getSessionWorkspacePath(resource)
				?? this.workspaceContextService.getWorkspace().folders[0]?.uri.fsPath)
			: undefined;
		if (!sessionId || !workspacePath) {
			return;
		}
		void readDroxSessionUiStatsFile(this.fileService, workspacePath, sessionId).then(stats => {
			if (stats && stats.ctx > 0) {
				this.uiStatsService.setContextGauge(stats.ctx, 0);
			}
		});
	}

	private _render(): void {
		const stats = this.uiStatsService.stats;
		this._tokInEl.textContent = String(stats.totalIn);
		this._tokOutEl.textContent = String(stats.totalOut);
		this._cycleEl.textContent = formatDroxCycleElapsed(this.uiStatsService.getCycleElapsedMs());
		const max = stats.ctxMax > 0 ? stats.ctxMax : this.uiStatsService.getNumCtx();
		this._ctxEl.textContent = formatDroxContextUsageStatFromConfig(stats.ctx, max);
		const pct = droxContextFillPercent(stats.ctx, max);
		this._ctxPie.style.setProperty('--drox-ctx-pct', String(pct));
		this._ctxStat.classList.toggle('ctx-warn', pct >= 85);
		this._ctxStat.classList.toggle('ctx-error', pct >= 97);
		this._ctxStat.setAttribute(
			'aria-label',
			localize(
				'droxChatCtxAria',
				'Context {0}. Click to compact.',
				formatDroxContextUsageStatFromConfig(stats.ctx, max),
			),
		);
	}

	private _armCtxCompact(): void {
		if (this._compactBusy || this._ctxArmed || this._ctxArmTimer.value) {
			return;
		}
		this._ctxStat.classList.add('is-arming');
		this._ctxArmTimer.value = disposableTimeout(() => {
			this._ctxArmTimer.clear();
			this._ctxArmed = true;
			this._ctxStat.classList.remove('is-arming');
			this._ctxStat.classList.add('is-armed');
		}, CTX_COMPACT_ARM_MS);
	}

	private _disarmCtxCompact(): void {
		this._ctxArmTimer.clear();
		this._ctxArmed = false;
		this._ctxStat.classList.remove('is-arming', 'is-armed');
	}

	private async _compactFromGauge(): Promise<void> {
		if (this._compactBusy) {
			return;
		}
		this._compactBusy = true;
		this._ctxStat.classList.add('is-busy');
		try {
			await this.slashCommandService.compactCurrentSession({
				post: message => this._postCompactMessage(message),
				getCurrentSessionId: () => this.chatSessionService.getSessionId(),
				getCurrentRunId: () => this.chatSessionService.getRunId(),
				startNewChat: () => { /* jauge : compact only */ },
			});
		} finally {
			this._compactBusy = false;
			this._ctxStat.classList.remove('is-busy');
		}
	}

	private _postCompactMessage(message: DroxSlashHostMessage): void {
		if (message.kind === 'compact') {
			this._ctxStat.classList.toggle('is-busy', message.active);
			return;
		}
		if (message.kind !== 'append') {
			return;
		}
		const sessionId = this.chatSessionService.getSessionId();
		const resource = this.chatWidgetService.lastFocusedWidget?.viewModel?.sessionResource
			?? (sessionId ? DroxChatSessionUri.forSession(sessionId) : undefined);
		if (resource) {
			this.chatService.addCompleteRequest(
				resource,
				localize('droxChatCtxCompactRequest', 'Context compact'),
				undefined,
				0,
				{ message: message.text },
			);
			return;
		}
		if (message.role === 'error') {
			this.notificationService.error(message.text);
		} else {
			this.notificationService.info(message.text);
		}
	}
}

export class DroxAgentsChatStatusBarHost extends Disposable {

	private _statusBar: DroxAgentsChatStatusBar | undefined;
	private readonly _hostDisposables = this._register(new DisposableStore());

	constructor(
		private readonly _host: HTMLElement,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
	) {
		super();
	}

	mountIfNeeded(sessionType: string | undefined): void {
		if (!isDroxNativeChatStackEnabled(this.configurationService) || !shouldMountDroxComposerChrome(sessionType)) {
			this._unmount();
			return;
		}
		if (this._statusBar) {
			return;
		}
		this._hostDisposables.clear();
		this._host.style.display = '';
		const bar = this._hostDisposables.add(this.instantiationService.createInstance(DroxAgentsChatStatusBar));
		this._statusBar = bar;
		this._host.appendChild(bar.domNode);
	}

	private _unmount(): void {
		this._statusBar = undefined;
		this._hostDisposables.clear();
		dom.clearNode(this._host);
		this._host.style.display = 'none';
	}
}

export function createDroxAgentsChatStatusBarHost(
	instantiationService: IInstantiationService,
	configurationService: IConfigurationService,
	parent: HTMLElement,
): DroxAgentsChatStatusBarHost | undefined {
	if (!isDroxNativeChatStackEnabled(configurationService)) {
		return undefined;
	}
	const element = dom.append(parent, dom.$('.drox-agents-chat-status-host'));
	element.style.display = 'none';
	return instantiationService.createInstance(DroxAgentsChatStatusBarHost, element);
}
