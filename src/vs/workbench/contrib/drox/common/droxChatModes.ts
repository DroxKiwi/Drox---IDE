/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { DroxPermissionMode, normalizeDroxPermissionMode } from './droxPermissionAsk.js';

/** Ordre Maj+Tab : écriture libre, trust, plan, debug. */
export const DROX_PERMISSION_MODE_CYCLE: readonly DroxPermissionMode[] = [
	'imNotCrazy',
	'trustEdit',
	'analyze',
	'debug',
];

const PLAN_ANNEX =
	'Mode Plan. Explore le dépôt en lecture seule. ' +
	'N\'utilise pas ask_user_question et ne demande pas d\'approbation dans le chat. ' +
	'Écris d\'abord une seule phrase courte qui présente le plan. ' +
	'Termine ensuite par un seul bloc markdown clôturé ```drox-plan avec les titres ## Objectif, ## Approche et ## Tâches (une tâche par ligne). ' +
	'## Approche : une étape numérotée par paragraphe (1. 2. 3.), une ligne vide entre chaque. Une idée par étape, pas de liste serrée. ' +
	'Ne répète pas le plan dans la phrase. L\'IDE ouvre ce plan dans un onglet éditable. N\'écris rien sur le disque.';

const DEBUG_ANNEX =
	'Mode Debug. Les écritures restent autorisées. Formule plusieurs hypothèses. ' +
	'Ajoute des logs dans .drox/debug-session.log avec les outils fichier déjà disponibles. ' +
	'Donne à l\'utilisateur des étapes de reproduction. N\'applique un correctif court qu\'après des traces, puis retire les logs. ' +
	'Pas de serveur HTTP ni de debugger à breakpoints. Si l\'utilisateur dit que ça échoue encore, ajoute des logs. Ne déclare pas le bug réglé seul.';

let lastWriteMode: DroxPermissionMode = 'trustEdit';
let writeModeKnown = false;

export function nextDroxPermissionMode(mode: string | undefined): DroxPermissionMode {
	const current = normalizeDroxPermissionMode(mode);
	const index = DROX_PERMISSION_MODE_CYCLE.indexOf(current);
	return DROX_PERMISSION_MODE_CYCLE[(index + 1) % DROX_PERMISSION_MODE_CYCLE.length];
}

/** Dernier mode qui autorise les écritures, pour le bouton Build. */
export function noteDroxPermissionMode(mode: string | undefined): void {
	const normalized = normalizeDroxPermissionMode(mode);
	if (normalized !== 'analyze') {
		lastWriteMode = normalized;
		writeModeKnown = true;
	}
}

export function droxPlanBuildMode(): DroxPermissionMode {
	return writeModeKnown && lastWriteMode !== 'analyze' ? lastWriteMode : 'trustEdit';
}

/** Phrase d'intro du chat : le bloc plan et les titres du plan restent dans l'onglet. */
export function droxPlanChatIntro(text: string | undefined): string {
	let display = String(text || '')
		.replace(/```drox-plan\s*\n[\s\S]*?```/gi, '')
		.replace(/```drox-plan[\s\S]*$/gi, '')
		.trim();
	const planAt = display.search(/^##\s+Objectif\b/im);
	if (planAt >= 0) {
		display = display.slice(0, planAt).trim();
	}
	return display;
}

export function droxModeSystemAnnex(mode: string | undefined): string | undefined {
	const normalized = normalizeDroxPermissionMode(mode);
	if (normalized === 'analyze') {
		return PLAN_ANNEX;
	}
	if (normalized === 'debug') {
		return DEBUG_ANNEX;
	}
	return undefined;
}

export function extractDroxPlanBlock(text: string | undefined): string | undefined {
	const match = text?.match(/```drox-plan\s*\n([\s\S]*?)```/);
	const body = match?.[1]?.trim();
	return body ? body : undefined;
}

export function droxPlanBuildPrompt(plan: string): string {
	return `Applique ce plan validé.\n\n${plan.trim()}`;
}
