/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Clic sur le texte du chemin → `e.target` est souvent un Text node, pas un Element. */
export function eventTargetElement(from: EventTarget | null): Element | null {
	if (from instanceof Element) {
		return from;
	}
	if (from instanceof Node) {
		return from.parentElement;
	}
	return null;
}

const FILE_CHANGE_CARD_SELECTOR = '.drox-native-file-change, .msg-file-change';

export function resolveFileChangeOpenTarget(from: EventTarget | null): { path: string; toolId?: string } | undefined {
	const el = eventTargetElement(from);
	if (!el) {
		return undefined;
	}

	// Undo / Redo keep their own command: links.
	if (el.closest('.fc-undo, .fc-redo, .fc-actions')) {
		return undefined;
	}

	const card = el.closest(FILE_CHANGE_CARD_SELECTOR);
	const onPath = el.closest('.fc-path');

	// Standalone `.fc-path[data-path]` (sanitizer may drop the outer card class).
	if (!card && onPath instanceof HTMLElement) {
		const standalone =
			(onPath.getAttribute('data-path') || onPath.getAttribute('title') || onPath.textContent || '').trim();
		if (!standalone) {
			return undefined;
		}
		const toolId = onPath.getAttribute('data-tool-id')?.trim() || undefined;
		return { path: standalone, toolId };
	}

	if (!card) {
		return undefined;
	}

	// Open only on the path link — summary / chevron expand the peek instead.
	if (!onPath) {
		return undefined;
	}

	const pathEl = onPath ?? card.querySelector('.fc-path');
	const path =
		(pathEl instanceof HTMLElement
			? (pathEl.getAttribute('data-path') || pathEl.getAttribute('title') || pathEl.textContent || '')
			: '')
		|| card.getAttribute('data-path')
		|| '';
	const trimmed = path.trim();
	if (!trimmed) {
		return undefined;
	}
	const toolId =
		(pathEl instanceof HTMLElement ? pathEl.getAttribute('data-tool-id') : null)
		|| card.getAttribute('data-tool-id')
		|| undefined;
	return { path: trimmed, toolId: toolId?.trim() || undefined };
}

export function toggleFileChangeCardCollapsed(from: EventTarget | null): boolean {
	const el = eventTargetElement(from);
	if (!el) {
		return false;
	}
	if (el.closest('.fc-undo, .fc-redo, .fc-path, .fc-open')) {
		return false;
	}
	const card = el.closest(FILE_CHANGE_CARD_SELECTOR);
	if (!(card instanceof HTMLElement)) {
		return false;
	}
	if (!el.closest('.fc-summary, .fc-toggle')) {
		return false;
	}
	const collapsed = card.classList.toggle('is-collapsed');
	const toggle = card.querySelector('.fc-toggle');
	if (toggle instanceof HTMLElement) {
		toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
	}
	if (collapsed) {
		const body = card.querySelector('.fc-body');
		const first = body?.querySelector('.diff-line.diff-add, .diff-line.diff-rem');
		if (body instanceof HTMLElement && first instanceof HTMLElement) {
			body.scrollTop = Math.max(0, first.offsetTop - body.offsetTop);
		}
	}
	return true;
}
