/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

export interface IDroxPlanSection {
	title: string;
	body: string;
}

export interface IDroxPlanDraft {
	goal: string;
	extras: IDroxPlanSection[];
	approach: string;
	tasks: string[];
}

type PlanSection = 'goal' | 'approach' | 'tasks' | 'extra' | 'none';

function headingTitle(line: string): string | undefined {
	const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
	return match ? match[2].trim() : undefined;
}

function isKnownHeading(title: string): 'goal' | 'approach' | 'tasks' | undefined {
	const heading = title.toLowerCase();
	if (/^objectif\b/.test(heading)) {
		return 'goal';
	}
	if (/^approche\b/.test(heading)) {
		return 'approach';
	}
	if (/^t[âa]ches\b/.test(heading)) {
		return 'tasks';
	}
	return undefined;
}

export function parseDroxPlanMarkdown(markdown: string): IDroxPlanDraft {
	const goal: string[] = [];
	const approach: string[] = [];
	const tasks: string[] = [];
	const extras: IDroxPlanSection[] = [];
	let section: PlanSection = 'none';
	const pushLine = (bucket: string[], line: string) => {
		if (line) {
			bucket.push(line);
		}
	};
	for (const rawLine of markdown.split(/\r?\n/)) {
		const line = rawLine.trim();
		const title = headingTitle(line);
		if (title) {
			const known = isKnownHeading(title);
			if (known === 'goal') {
				section = 'goal';
				continue;
			}
			if (known === 'approach') {
				section = 'approach';
				continue;
			}
			if (known === 'tasks') {
				section = 'tasks';
				continue;
			}
			extras.push({ title, body: '' });
			section = 'extra';
			continue;
		}
		if (!line) {
			continue;
		}
		if (section === 'tasks') {
			const task = line.replace(/^[-*]\s+/, '').replace(/^\d+[.)]\s+/, '').trim();
			if (task) {
				tasks.push(task);
			}
			continue;
		}
		if (section === 'approach') {
			pushLine(approach, line);
		} else if (section === 'extra') {
			const extra = extras[extras.length - 1];
			extra.body = extra.body ? `${extra.body}\n${line}` : line;
		} else {
			pushLine(goal, line);
		}
	}
	return {
		goal: goal.join('\n'),
		extras,
		approach: approach.join('\n'),
		tasks: tasks.length > 0 ? tasks : [''],
	};
}

export function formatDroxPlanDraft(plan: IDroxPlanDraft): string {
	const tasks = plan.tasks.map(task => task.trim()).filter(Boolean);
	const lines = [
		'## Objectif',
		plan.goal.trim(),
	];
	for (const extra of plan.extras ?? []) {
		const body = extra.body.trim();
		if (!extra.title.trim() && !body) {
			continue;
		}
		lines.push('', `## ${extra.title.trim() || 'Notes'}`, body);
	}
	lines.push('', '## Approche', plan.approach.trim(), '', '## Tâches', ...tasks.map(task => `- ${task}`));
	return lines.join('\n').trim();
}

/** Étapes « 1. … » séparées par une ligne vide. `undefined` si le texte n'est pas une liste numérotée. */
export function splitDroxApproachSteps(text: string): string[] | undefined {
	const src = text.trim();
	if (!/^\d+[.)]\s/m.test(src)) {
		return undefined;
	}
	const steps: string[] = [];
	const re = /(?:^|\n)\s*\d+[.)]\s+([\s\S]*?)(?=\n\s*\d+[.)]\s+|$)/g;
	let match: RegExpExecArray | null;
	while ((match = re.exec(src)) !== null) {
		const body = match[1].replace(/\n{3,}/g, '\n\n').trim();
		if (body) {
			steps.push(body);
		}
	}
	return steps.length >= 2 ? steps : undefined;
}

export function joinDroxApproachSteps(steps: readonly string[]): string {
	return steps.map((step, index) => `${index + 1}. ${step.trim()}`).join('\n\n');
}
