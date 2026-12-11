/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as dom from '../../../../../base/browser/dom.js';
import { localize } from '../../../../../nls.js';
import './media/droxReplayChoice.css';

export type DroxReplayChoice = 'discard' | 'keep';

/** Carte Drox à la place du dialogue natif Keep / Discard. Annuler = `undefined`. */
export function promptDroxReplayChoice(): Promise<DroxReplayChoice | undefined> {
	const { window, document } = dom.getActiveWindow();
	const overlay = dom.$('.drox-replay-choice');
	const card = dom.append(overlay, dom.$('.drox-replay-choice-card'));
	dom.append(card, dom.$('p.drox-replay-choice-title', undefined, localize('drox.edit.partialTitle', 'Keep the unfinished response?')));
	dom.append(card, dom.$('p.drox-replay-choice-hint', undefined, localize(
		'drox.edit.partialDetail',
		'This turn was interrupted. Keep the partial reply on screen, or discard it and restart from your edited message.',
	)));
	const actions = dom.append(card, dom.$('.drox-replay-choice-actions'));
	const discard = dom.append(actions, dom.$('button.drox-replay-choice-discard', { type: 'button' }, localize('drox.edit.discard', 'Discard & restart')));
	const keep = dom.append(actions, dom.$('button.drox-replay-choice-keep', { type: 'button' }, localize('drox.edit.keep', 'Keep partial')));
	const cancel = dom.append(actions, dom.$('button.drox-replay-choice-cancel', { type: 'button' }, localize('drox.edit.cancel', 'Cancel')));

	document.body.appendChild(overlay);
	discard.focus();

	return new Promise(resolve => {
		let settled = false;
		const finish = (choice: DroxReplayChoice | undefined) => {
			if (settled) {
				return;
			}
			settled = true;
			overlay.remove();
			window.removeEventListener('keydown', onKey);
			resolve(choice);
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				finish(undefined);
			}
		};
		window.addEventListener('keydown', onKey);
		overlay.addEventListener('mousedown', event => {
			if (event.target === overlay) {
				finish(undefined);
			}
		});
		discard.addEventListener('click', () => finish('discard'));
		keep.addEventListener('click', () => finish('keep'));
		cancel.addEventListener('click', () => finish(undefined));
	});
}

/** Même carte que Keep / Discard. Échap ou clic dehors = refus. */
export function promptDroxConfirm(options: {
	readonly title: string;
	readonly detail: string;
	readonly allow: string;
	readonly deny: string;
}): Promise<boolean> {
	const { window, document } = dom.getActiveWindow();
	const overlay = dom.$('.drox-replay-choice');
	const card = dom.append(overlay, dom.$('.drox-replay-choice-card'));
	dom.append(card, dom.$('p.drox-replay-choice-title', undefined, options.title));
	dom.append(card, dom.$('p.drox-replay-choice-hint.drox-replay-choice-detail', undefined, options.detail));
	const actions = dom.append(card, dom.$('.drox-replay-choice-actions'));
	const allow = dom.append(actions, dom.$('button.drox-replay-choice-discard', { type: 'button' }, options.allow));
	const deny = dom.append(actions, dom.$('button.drox-replay-choice-keep', { type: 'button' }, options.deny));

	document.body.appendChild(overlay);
	allow.focus();

	return new Promise(resolve => {
		let settled = false;
		const finish = (confirmed: boolean) => {
			if (settled) {
				return;
			}
			settled = true;
			overlay.remove();
			window.removeEventListener('keydown', onKey);
			resolve(confirmed);
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				finish(false);
			}
		};
		window.addEventListener('keydown', onKey);
		overlay.addEventListener('mousedown', event => {
			if (event.target === overlay) {
				finish(false);
			}
		});
		allow.addEventListener('click', () => finish(true));
		deny.addEventListener('click', () => finish(false));
	});
}
