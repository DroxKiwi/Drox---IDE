/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { VSBuffer } from '../../../../base/common/buffer.js';
import { join } from '../../../../base/common/path.js';
import { URI } from '../../../../base/common/uri.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { ChatExternalEditKind, IChatExternalEdit, IChatProgress } from '../../chat/common/chatService/chatService.js';
import { droxNativeFileChangeMarkdownProgress } from './droxNativeFileChangeMarkdown.js';
import { parseFileEditInput, unapplyEdits } from './droxFileEdit.js';
import {
	extractOutputPath,
	IDroxFileChangePayload,
	resolveFileChangePayload,
	resolveWorkspaceFilePath,
} from './droxFileChange.js';
import {
	inferFileToolName,
	isFileMutationToolName,
	normalizeToolArguments,
	normalizeToolFinishOutput,
	toolArgPath,
	toolOutputIndicatesApplied,
} from './droxFileMutation.js';
import { normalizeWindowsFsPath } from './droxPathUtil.js';
import { reconstructBeforeFromUnifiedDiff } from './droxUnifiedDiff.js';
import { IDroxRunRevertService } from './droxRunRevertService.js';

export interface IDroxFileChangeResolution {
	readonly change: IDroxFileChangePayload;
	readonly canUndo: boolean;
	readonly beforeSnapshotUri?: URI;
}

export interface IDroxResolveFileChangeDeps {
	readonly fileService: IFileService;
	readonly runRevertService: IDroxRunRevertService;
}

/** Lit le fichier **avant** que le moteur n'applique `file_edit` / `file_write`. */
export async function captureFileMutationBeforeFromArgs(
	deps: IDroxResolveFileChangeDeps,
	workspaceRoot: string | undefined,
	args: unknown,
): Promise<void> {
	if (!workspaceRoot) {
		return;
	}
	const rel = toolArgPath(args);
	if (!rel) {
		return;
	}
	const abs = resolveWorkspaceFilePath(workspaceRoot, rel) || rel;
	await deps.runRevertService.captureBeforeWrite(workspaceRoot, abs);
}

async function readAfterContent(
	fileService: IFileService,
	absPath: string,
	out: Record<string, unknown>,
): Promise<string> {
	if (typeof out.new_content === 'string') {
		return out.new_content;
	}
	if (typeof out.content === 'string') {
		return out.content;
	}
	try {
		const read = await fileService.readFile(URI.file(normalizeWindowsFsPath(absPath)));
		return read.value.toString();
	} catch {
		return '';
	}
}

/**
 * Texte du fichier *avant ce* `file_edit`.
 * 1. `before_content` du moteur
 * 2. inverse des hunks `old_string` / `new_string`
 * 3. inverse du diff unifié renvoyé par l'outil
 * 4. capture disque seulement si elle diffère du fichier déjà écrit
 */
function resolveFileEditBefore(
	afterContent: string,
	pendingArgs: unknown,
	out: Record<string, unknown>,
	captured: string | undefined,
): string | undefined {
	if (typeof out.before_content === 'string' && out.before_content !== afterContent) {
		return out.before_content;
	}
	const fromEdits = tryUnapplyFileEdit(afterContent, pendingArgs);
	if (fromEdits !== undefined) {
		return fromEdits;
	}
	if (typeof out.diff === 'string' && out.diff.includes('@@')) {
		const fromDiff = reconstructBeforeFromUnifiedDiff(afterContent, out.diff);
		if (fromDiff !== undefined && fromDiff !== afterContent) {
			return fromDiff;
		}
	}
	if (captured !== undefined && captured !== afterContent && captured.length > 0) {
		return captured;
	}
	return undefined;
}

function tryUnapplyFileEdit(afterContent: string, pendingArgs: unknown): string | undefined {
	const args = normalizeToolArguments(pendingArgs) ?? pendingArgs;
	try {
		const parsed = parseFileEditInput(args);
		const reconstructed = unapplyEdits(afterContent, parsed.edits);
		if (reconstructed !== afterContent) {
			return reconstructed;
		}
	} catch {
		return undefined;
	}
	return undefined;
}

function sanitizeSnapshotToolId(toolId: string): string {
	return String(toolId || 'tool').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
}

async function writeBeforeSnapshotUri(
	fileService: IFileService,
	workspaceRoot: string | undefined,
	toolId: string,
	beforeContent: string,
	afterContent?: string,
): Promise<URI | undefined> {
	if (!workspaceRoot) {
		return undefined;
	}
	if (!beforeContent && !afterContent) {
		return undefined;
	}
	const safeId = sanitizeSnapshotToolId(toolId);
	const absPath = join(workspaceRoot, '.drox', 'diff-snapshots', `${safeId}.before`);
	const uri = URI.file(absPath);
	const parent = URI.file(join(workspaceRoot, '.drox', 'diff-snapshots'));
	await fileService.createFolder(parent);
	await fileService.writeFile(uri, VSBuffer.fromString(beforeContent));
	if (afterContent) {
		const afterUri = URI.file(join(workspaceRoot, '.drox', 'diff-snapshots', `${safeId}.after`));
		await fileService.writeFile(afterUri, VSBuffer.fromString(afterContent));
	}
	return uri;
}

function mapFileChangeEditKind(change: IDroxFileChangePayload): ChatExternalEditKind {
	if (change.op === 'delete') {
		return 'delete';
	}
	if (change.op === 'write' && change.removed === 0) {
		return 'create';
	}
	return 'edit';
}

export function fileChangeToExternalEdit(
	change: IDroxFileChangePayload,
	toolId: string,
	beforeSnapshotUri?: URI,
): IChatExternalEdit {
	const uri = URI.file(change.path);
	const editKind = mapFileChangeEditKind(change);
	const diff = change.added > 0 || change.removed > 0
		? { added: change.added, removed: change.removed }
		: undefined;
	return {
		kind: 'externalEdit',
		uri,
		editKind,
		beforeContentUri: beforeSnapshotUri,
		afterContentUri: change.applied && editKind !== 'delete' ? uri : undefined,
		diff,
		undoStopId: toolId || undefined,
	};
}

export function fileChangeResolutionToChatProgress(resolution: IDroxFileChangeResolution): IChatProgress[] {
	const tid = String(resolution.change.toolId || '').trim();
	return [
		fileChangeToExternalEdit(resolution.change, tid, resolution.beforeSnapshotUri),
		droxNativeFileChangeMarkdownProgress(resolution.change),
	];
}

export async function resolveDroxFileChangeAfterToolFinish(
	deps: IDroxResolveFileChangeDeps,
	options: {
		readonly workspaceRoot: string | undefined;
		readonly pendingName: string | undefined;
		readonly output: unknown;
		readonly isError: boolean;
		readonly toolId: string;
		readonly pendingArgs?: unknown;
	},
): Promise<IDroxFileChangeResolution | null> {
	if (options.isError) {
		return null;
	}
	const out = normalizeToolFinishOutput(options.output);
	if (!out) {
		return null;
	}
	let name = isFileMutationToolName(options.pendingName) ? options.pendingName : inferFileToolName(out);
	if (!name) {
		return null;
	}
	const applied = toolOutputIndicatesApplied(name, out);
	const filePath = extractOutputPath(out);
	if (!filePath) {
		return null;
	}
	const tid = String(options.toolId || '').trim();
	const absPath = resolveWorkspaceFilePath(options.workspaceRoot, filePath) || filePath;
	const captured = deps.runRevertService.getCapturedBefore(absPath)
		?? deps.runRevertService.getCapturedBefore(filePath);
	const afterContent = applied ? await readAfterContent(deps.fileService, absPath, out) : '';
	let beforeContent = captured?.beforeContent ?? (name === 'file_write' ? '' : undefined);
	let hadFile = captured?.hadFile ?? false;
	if (name === 'file_edit' && afterContent) {
		const resolved = resolveFileEditBefore(afterContent, options.pendingArgs, out, beforeContent);
		beforeContent = resolved;
		hadFile = resolved !== undefined;
	}
	const changeBase = await resolveFileChangePayload(
		options.workspaceRoot,
		name,
		out,
		options.pendingArgs,
		{
			applied,
			cancelled: out.cancelled === true,
			proposed: out.proposed === true,
		},
		async () => afterContent,
		beforeContent ?? '',
	);
	if (!changeBase) {
		return null;
	}
	let canUndo = false;
	let beforeSnapshotUri: URI | undefined;
	if (applied && tid && tid !== '?' && beforeContent !== undefined && afterContent.length > 0) {
		deps.runRevertService.trackFileChange({
			toolId: tid,
			absPath,
			beforeContent,
			afterContent,
			hadFile,
		});
		canUndo = true;
		beforeSnapshotUri = await writeBeforeSnapshotUri(
			deps.fileService,
			options.workspaceRoot,
			tid,
			beforeContent,
			afterContent,
		);
	}
	return {
		change: {
			...changeBase,
			toolId: tid || undefined,
			canUndo,
			beforeSnapshotUri: beforeSnapshotUri?.toString(),
		},
		canUndo,
		beforeSnapshotUri,
	};
}

/** URI snapshot « avant » si le fichier existe sur disque (replay / reopen). */
export function resolveDroxBeforeSnapshotUri(workspaceRoot: string | undefined, toolId: string | undefined): URI | undefined {
	if (!workspaceRoot || !toolId) {
		return undefined;
	}
	const safeId = sanitizeSnapshotToolId(toolId);
	return URI.file(join(workspaceRoot, '.drox', 'diff-snapshots', `${safeId}.before`));
}

export function resolveDroxAfterSnapshotUri(workspaceRoot: string | undefined, toolId: string | undefined): URI | undefined {
	if (!workspaceRoot || !toolId) {
		return undefined;
	}
	const safeId = sanitizeSnapshotToolId(toolId);
	return URI.file(join(workspaceRoot, '.drox', 'diff-snapshots', `${safeId}.after`));
}

export function enrichDroxFileChangeSnapshot(
	change: IDroxFileChangePayload,
	_workspaceRoot: string | undefined,
): IDroxFileChangePayload {
	return change;
}

/** Enrichit le replay uniquement si le snapshot « avant » existe réellement sur disque. */
export async function enrichDroxFileChangeSnapshotAsync(
	change: IDroxFileChangePayload,
	workspaceRoot: string | undefined,
	fileService: IFileService,
): Promise<IDroxFileChangePayload> {
	if (change.beforeSnapshotUri) {
		return change;
	}
	const uri = resolveDroxBeforeSnapshotUri(workspaceRoot, change.toolId);
	if (!uri || !(await fileService.exists(uri))) {
		return change;
	}
	return { ...change, beforeSnapshotUri: uri.toString() };
}
