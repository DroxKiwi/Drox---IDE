/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

/**
 * Rebuild the pre-edit file from the post-edit text and a unified diff
 * (`@@` hunks). Returns undefined if the diff does not apply to `after`.
 */
export function reconstructBeforeFromUnifiedDiff(after: string, diff: string): string | undefined {
	const hunks = parseUnifiedHunks(diff);
	if (hunks.length === 0) {
		return undefined;
	}
	const newline = after.includes('\r\n') ? '\r\n' : '\n';
	const trailing = after.endsWith('\n') || after.endsWith('\r\n');
	let lines = after.split(/\r?\n/);
	if (trailing && lines.length > 0 && lines[lines.length - 1] === '') {
		lines = lines.slice(0, -1);
	}
	for (let i = hunks.length - 1; i >= 0; i--) {
		const hunk = hunks[i]!;
		const start = hunk.newStart - 1;
		if (start < 0 || start + hunk.newLines.length > lines.length) {
			return undefined;
		}
		for (let j = 0; j < hunk.newLines.length; j++) {
			if (lines[start + j] !== hunk.newLines[j]) {
				return undefined;
			}
		}
		lines.splice(start, hunk.newLines.length, ...hunk.oldLines);
	}
	const body = lines.join(newline);
	return trailing ? body + newline : body;
}

interface IUnifiedHunk {
	readonly newStart: number;
	readonly oldLines: readonly string[];
	readonly newLines: readonly string[];
}

function parseUnifiedHunks(diff: string): IUnifiedHunk[] {
	const hunks: IUnifiedHunk[] = [];
	const rows = diff.split(/\r?\n/);
	let i = 0;
	while (i < rows.length) {
		const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(rows[i] ?? '');
		if (!header) {
			i++;
			continue;
		}
		const newStart = Number(header[1]);
		i++;
		const oldLines: string[] = [];
		const newLines: string[] = [];
		while (i < rows.length && !rows[i]!.startsWith('@@') && !rows[i]!.startsWith('diff ') && !rows[i]!.startsWith('---') && !rows[i]!.startsWith('+++')) {
			const row = rows[i]!;
			if (row.startsWith('\\')) {
				i++;
				continue;
			}
			const tag = row[0];
			const text = row.slice(1);
			if (tag === ' ') {
				oldLines.push(text);
				newLines.push(text);
			} else if (tag === '-') {
				oldLines.push(text);
			} else if (tag === '+') {
				newLines.push(text);
			} else if (row === '') {
				break;
			} else {
				return [];
			}
			i++;
		}
		hunks.push({ newStart, oldLines, newLines });
	}
	return hunks;
}

/** Diff unifié simplifié (ligne à ligne) pour les réponses outils. */

export function unifiedDiff(pathLabel: string, before: string, after: string): string {

	const lines: string[] = [`--- ${pathLabel}`, `+++ ${pathLabel}`];

	const bLines = before.split(/\r?\n/);

	const aLines = after.split(/\r?\n/);

	const max = Math.max(bLines.length, aLines.length);

	for (let i = 0; i < max; i++) {

		const bl = bLines[i];

		const al = aLines[i];

		if (bl === al) {

			if (bl !== undefined) {

				lines.push(` ${bl}`);

			}

		} else {

			if (bl !== undefined) {

				lines.push(`-${bl}`);

			}

			if (al !== undefined) {

				lines.push(`+${al}`);

			}

		}

	}

	return lines.join('\n');

}


