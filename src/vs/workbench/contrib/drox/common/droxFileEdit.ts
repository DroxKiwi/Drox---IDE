/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

export interface IDroxEditOp {

	old_string: string;

	new_string: string;

	replace_all?: boolean;

}



export interface IDroxFileEditInput {

	path: string;

	edits: IDroxEditOp[];

}



function pickOneString(o: Record<string, unknown>, label: string, keys: string[]): string | undefined {

	let chosen: string | undefined;

	for (const k of keys) {

		const v = o[k];

		if (typeof v !== 'string') {

			continue;

		}

		if (chosen !== undefined && chosen !== v) {

			throw new Error(`file_edit: conflicting values for ${label} (${keys.join(' / ')})`);

		}

		chosen = v;

	}

	return chosen;

}



export function parseFileEditInput(input: unknown): IDroxFileEditInput {

	if (!input || typeof input !== 'object') {

		throw new Error('file_edit: input must be an object');

	}

	const o = input as Record<string, unknown>;
	if (!Array.isArray(o.edits)) {
		if (o.input && typeof o.input === 'object') {
			return parseFileEditInput(o.input);
		}
		if (o.arguments && typeof o.arguments === 'object') {
			return parseFileEditInput(o.arguments);
		}
	}

	const filePath = pickOneString(o, 'path', ['path', 'file_path']);

	if (typeof filePath !== 'string' || !Array.isArray(o.edits)) {

		throw new Error('file_edit: input requires `path` or `file_path` (string) and `edits` (array)');

	}

	const edits: IDroxEditOp[] = [];

	for (const raw of o.edits) {

		if (!raw || typeof raw !== 'object') {

			throw new Error('file_edit: each edit must be an object');

		}

		const e = raw as Record<string, unknown>;

		const oldStr = pickOneString(e, 'old_string', ['old_string', 'old', 'oldString']);

		const newStr = pickOneString(e, 'new_string', ['new_string', 'new', 'newString']);

		if (oldStr === undefined || newStr === undefined) {

			throw new Error('file_edit: each edit needs `old_string` and `new_string`');

		}

		edits.push({

			old_string: oldStr,

			new_string: newStr,

			replace_all: Boolean(e.replace_all),

		});

	}

	return { path: filePath, edits };

}



/** Aligné sur `drox_tools::simple::file_edit::apply_edits`. */

export function applyEdits(original: string, edits: readonly IDroxEditOp[]): string {

	let current = original;

	for (let idx = 0; idx < edits.length; idx++) {

		const edit = edits[idx]!;

		if (edit.old_string === edit.new_string) {

			throw new Error(`edit #${idx}: old_string == new_string`);

		}

		if (edit.old_string.length === 0) {

			throw new Error(`edit #${idx}: old_string is empty`);

		}

		if (edit.replace_all) {

			if (current.includes(edit.old_string)) {

				current = current.split(edit.old_string).join(edit.new_string);

			} else {

				current = fuzzyReplace(current, edit.old_string, edit.new_string, true, idx);

			}

		} else {

			const count = occurrences(current, edit.old_string);

			if (count === 0) {

				current = fuzzyReplace(current, edit.old_string, edit.new_string, false, idx);

			} else if (count > 1) {

				throw new Error(`edit #${idx}: old_string found ${count} times (need unique or replace_all=true)`);

			} else {

				current = current.replace(edit.old_string, edit.new_string);

			}

		}

	}

	return current;

}

/** Inverse `applyEdits` (premier extraits `new_string` → `old_string`). */
export function unapplyEdits(after: string, edits: readonly IDroxEditOp[]): string {
	const reversed: IDroxEditOp[] = [];
	for (let idx = edits.length - 1; idx >= 0; idx--) {
		const edit = edits[idx]!;
		if (!edit.new_string) {
			throw new Error(`edit #${idx}: cannot unapply empty new_string`);
		}
		reversed.push({
			old_string: edit.new_string,
			new_string: edit.old_string,
			replace_all: edit.replace_all,
		});
	}
	return applyEdits(after, reversed);
}

/** Même rapprochement que `drox_tools::simple::file_edit::fuzzy_replace`. */
function fuzzyReplace(current: string, oldString: string, newString: string, replaceAll: boolean, idx: number): string {
	const hay = fuzzyView(current);
	const needle = fuzzyView(oldString).text;
	if (needle.length === 0) {
		throw new Error(`edit #${idx}: old_string not found`);
	}
	const hits: number[] = [];
	let from = 0;
	while (from <= hay.text.length) {
		const pos = hay.text.indexOf(needle, from);
		if (pos < 0) {
			break;
		}
		hits.push(pos);
		from = pos + needle.length;
	}
	if (hits.length === 0) {
		throw new Error(`edit #${idx}: old_string not found`);
	}
	if (!replaceAll && hits.length !== 1) {
		throw new Error(`edit #${idx}: old_string found ${hits.length} times (need unique or replace_all=true)`);
	}
	const spans = hits.map(at => ({
		start: hay.bounds[at],
		end: hay.bounds[at + needle.length],
	})).sort((a, b) => b.start - a.start);
	let out = current;
	for (const span of spans) {
		if (span.start > span.end || span.end > out.length) {
			throw new Error(`edit #${idx}: old_string not found`);
		}
		out = out.slice(0, span.start) + newString + out.slice(span.end);
	}
	return out;
}

function fuzzyView(src: string): { text: string; bounds: number[] } {
	let i = 0;
	let text = '';
	const bounds = [0];
	while (i < src.length) {
		if (src.charCodeAt(i) === 13 && i + 1 < src.length && src.charCodeAt(i + 1) === 10) {
			text += '\n';
			i += 2;
			bounds.push(i);
			continue;
		}
		if (src.charCodeAt(i) === 32 || src.charCodeAt(i) === 9) {
			let j = i;
			while (j < src.length && (src.charCodeAt(j) === 32 || src.charCodeAt(j) === 9)) {
				j++;
			}
			const atEol = j === src.length || src.charCodeAt(j) === 10 || src.charCodeAt(j) === 13;
			if (atEol) {
				i = j;
				continue;
			}
		}
		const ch = src[i];
		const mapped = mapFuzzyChar(ch);
		if (mapped !== undefined) {
			text += mapped;
			i += 1;
			bounds.push(i);
		} else {
			text += ch;
			i += 1;
			bounds.push(i);
		}
	}
	return { text, bounds };
}

function mapFuzzyChar(ch: string): string | undefined {
	switch (ch) {
		case '\u2018':
		case '\u2019':
		case '\u201A':
		case '\u201B':
			return "'";
		case '\u201C':
		case '\u201D':
		case '\u201E':
		case '\u201F':
			return '"';
		case '\u2010':
		case '\u2011':
		case '\u2012':
		case '\u2013':
		case '\u2014':
		case '\u2015':
		case '\u2212':
			return '-';
		case '\u00A0':
		case '\u2002':
		case '\u2003':
		case '\u2004':
		case '\u2005':
		case '\u2006':
		case '\u2007':
		case '\u2008':
		case '\u2009':
		case '\u200A':
		case '\u202F':
		case '\u205F':
		case '\u3000':
			return ' ';
		default:
			return undefined;
	}
}

function occurrences(haystack: string, needle: string): number {

	if (needle.length === 0) {

		return 0;

	}

	let n = 0;

	let pos = 0;

	while (true) {

		const i = haystack.indexOf(needle, pos);

		if (i < 0) {

			break;

		}

		n += 1;

		pos = i + needle.length;

	}

	return n;

}

/** Rejette les réécritures quasi complètes du fichier (L-014, profil Low surtout). */
export function validateFileEditScope(
	original: string,
	edits: readonly IDroxEditOp[],
): string | undefined {
	if (original.length < 80) {
		return undefined;
	}
	const origTrim = original.trim();
	let totalOld = 0;
	for (const e of edits) {
		totalOld += e.old_string.length;
		if (e.replace_all) {
			return 'file_edit: replace_all on a large file is discouraged — use a unique old_string hunk';
		}
		const oldTrim = e.old_string.trim();
		if (oldTrim.length >= origTrim.length * 85 / 100) {
			return 'file_edit: old_string covers almost the entire file — target a smaller hunk (few lines)';
		}
	}
	if (totalOld > original.length * 55 / 100) {
		return 'file_edit: combined old_string spans more than half the file — split into smaller edits';
	}
	return undefined;
}

