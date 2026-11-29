/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// allow-any-unicode-comment-file

import { localize } from '../../../../nls.js';
import { StorageScope, StorageTarget, IStorageService } from '../../../../platform/storage/common/storage.js';
import { getDroxProductSemver, DroxProductVersionInfo } from './droxProductVersion.js';

/** Application storage — version des notes déjà « comprises » (hors registre Settings). */
export const DROX_RELEASE_NOTES_SEEN_STORAGE_KEY = 'drox.releaseNotes.seenVersion';

export type DroxReleaseNotesContent = {
	readonly version: string;
	readonly title: string;
	readonly message: string;
	readonly items: readonly string[];
	readonly understoodLabel: string;
};

export function getDroxReleaseNotesProductVersion(product: DroxProductVersionInfo): string {
	const version = getDroxProductSemver(product);
	return version === '?' ? '' : version;
}

export function hasSeenDroxReleaseNotes(storageService: IStorageService, version: string): boolean {
	if (!version) {
		return true;
	}
	const seen = storageService.get(DROX_RELEASE_NOTES_SEEN_STORAGE_KEY, StorageScope.APPLICATION, '');
	return seen === version;
}

export function markDroxReleaseNotesSeen(storageService: IStorageService, version: string): void {
	if (!version) {
		return;
	}
	storageService.store(DROX_RELEASE_NOTES_SEEN_STORAGE_KEY, version, StorageScope.APPLICATION, StorageTarget.USER);
}

export function getDroxReleaseNotesItems(version: string): readonly string[] {
	switch (version) {
		case '1.6.11':
			return [
				localize('drox.releaseNotes.1611.newsHead', 'Nouveautés'),
				localize('drox.releaseNotes.1611.oneProfile', '+ Un seul comportement moteur, celui de l’ancien profil LLM. Plus de variante selon la taille du modèle.'),
				localize('drox.releaseNotes.1611.parallel', '+ Lectures, recherches et modifications indépendantes dans le même message, jusqu’à 8 appels.'),
				localize('drox.releaseNotes.1611.surface', '+ La surface d’outils (core / standard / full / custom) est le seul levier pour retirer des outils.'),
				localize('drox.releaseNotes.1611.defaultSurface', '+ Surface par défaut standard. ask_user_question et todo_write restent toujours actifs.'),
				localize('drox.releaseNotes.1611.closure', '+ Une réponse sans appel d’outil termine le run. Un todo ouvert ne retient pas la clôture.'),
				localize('drox.releaseNotes.1611.paths', '+ file_read accepte jusqu’à 8 chemins dans le même appel.'),
				localize('drox.releaseNotes.1611.readPage', '+ Sans plage, file_read s’arrête à 2 000 lignes ou 50 Ko, avec numéros N| et next_start_line.'),
				localize('drox.releaseNotes.1611.grep', '+ grep renvoie chemin, ligne et fragment ; assez pour éditer sans relire le fichier.'),
				localize('drox.releaseNotes.1611.write', '+ file_write crée ou remplace volontairement. Une retouche passe par file_edit (edits empilés).'),
				localize('drox.releaseNotes.1611.caps', '+ Plafonds de résultat : file_read 50 Ko, grep 8 Ko, chaque flux bash 12 Ko.'),
				localize('drox.releaseNotes.1611.harness', '+ Harness court. AGENTS.md racine au premier tour. Raisonnement natif persisté. Nudges d’un seul tour.'),
				localize('drox.releaseNotes.1611.hunks', '+ Carte file_edit : extraits empilés. L’éditeur s’ouvre à la première ligne touchée.'),
				localize('drox.releaseNotes.1611.fixHead', 'Corrections'),
				localize('drox.releaseNotes.1611.noTodoGate', '+ Plus d’obligation todo_write avant une modification, ni marqueur answering / done.'),
				localize('drox.releaseNotes.1611.situation', '+ La carte de situation est une note moteur. Une erreur d’outil reste dans le résultat d’outil.'),
				localize('drox.releaseNotes.1611.bash', '+ bash : timeout ou code 1 avec du texte n’est plus une erreur d’outil. Spill grep 24 Ko.'),
				localize('drox.releaseNotes.1611.zip', '+ Un zip-diff fichier entier n’écrase plus les extraits. Un second Envoyer pendant un run est ignoré.'),
				localize('drox.releaseNotes.1611.noProfiles', '− Profils SLM / MLM / LLM et drox.engine.profile. Un ancien réglage local-9b / local-27b est ignoré.'),
			];
		case '1.6.10':
			return [
				localize('drox.releaseNotes.1610.newsHead', 'Nouveautés'),
				localize('drox.releaseNotes.1610.shrink', '+ Avant chaque tour, le moteur réduit le contexte (carte de situation, extrait chaud, compactage, snip) sans remplacer la boucle Drox.'),
				localize('drox.releaseNotes.1610.budget', '+ Budget de contexte et estimation de la requête avant l’appel au modèle.'),
				localize('drox.releaseNotes.1610.overflow', '+ Reprise du run après un dépassement de contexte signalé par le provider.'),
				localize('drox.releaseNotes.1610.schema', '+ Arguments d’outils contrôlés contre le schéma de l’outil.'),
				localize('drox.releaseNotes.1610.checkpoint', '+ Checkpoint des fichiers du workspace en revert d’abord : un instantané par run, avant les écritures.'),
				localize('drox.releaseNotes.1610.restore', '+ Bouton pour restaurer les fichiers jusqu’à un message utilisateur. Deux messages du même run reviennent au même instantané.'),
				localize('drox.releaseNotes.1610.closure', '+ Notices de clôture de run, et première vague de compaction écrite sur la session.'),
				localize('drox.releaseNotes.1610.rules', '+ Règles projet .drox/rules/*.instructions.md, relues au tour suivant. Outil project_rule_write (créer, mettre à jour, ajouter).'),
				localize('drox.releaseNotes.1610.surface', '+ Surface d’outils core / standard / full / custom. Le profil est un plafond. La régulation ne peut qu’enlever des outils.'),
				localize('drox.releaseNotes.1610.wrench', '+ Clé à molette dans le chat IDE et dans le cadre d’historique du mode Agent. Un outil décoché est écrit dans .drox/tools-surface.json et n’est pas réactivé par un preset.'),
				localize('drox.releaseNotes.1610.mentions', '+ Mentions @fichier et @dossier à l’envoi. Le texte part au modèle. La bulle affichée reste le texte tapé. Le glisser-déposer des pièces jointes ne change pas.'),
				localize('drox.releaseNotes.1610.profiles', '+ Profils affichés SLM, MLM, LLM (identifiants internes inchangés : local-9b, local-27b, cloud-full).'),
				localize('drox.releaseNotes.1610.modelSettings', '+ Profil, itérations, Explore, sous-agents, règles projet, lecture et écriture hors workspace, pensée native et langue : dans Model settings.'),
				localize('drox.releaseNotes.1610.saved', '+ Sous Change connection, section Connexions enregistrées : raccourcis des backends déjà utilisés.'),
				localize('drox.releaseNotes.1610.changes', '+ Pastille Changes : les fichiers non suivis comptent leurs lignes (un binaire ou un fichier illisible compte pour 1). Même calcul dans l’IDE et le mode Agent.'),
				localize('drox.releaseNotes.1610.badge', '+ Badge Changes carré sur les deux chats. Le + est vert, le − est rouge.'),
				localize('drox.releaseNotes.1610.composer', '+ Compositeur IDE : cadre gris à angles droits, boutons sans contour, comme le mode Agent.'),
				localize('drox.releaseNotes.1610.mdCopy', '+ Bouton copier sur les blocs de code de l’aperçu Markdown.'),
				localize('drox.releaseNotes.1610.wrap', '+ Indicateur de lignes repliées (editor.renderWordWrapIndicator).'),
				localize('drox.releaseNotes.1610.worktree', '+ git.worktreeSymlinkFolders : un nouveau worktree peut symlink les dossiers ignorés qui correspondent au réglage.'),
				localize('drox.releaseNotes.1610.mermaid', '+ Mermaid 12 pour l’aperçu Markdown et les notebooks.'),
				localize('drox.releaseNotes.1610.fixHead', 'Corrections'),
				localize('drox.releaseNotes.1610.secMermaid', '+ Notebook Mermaid : un contenu non fiable ne sort plus du mode restreint.'),
				localize('drox.releaseNotes.1610.secWorker', '+ Worker d’extension : plus d’exécution cross-origin.'),
				localize('drox.releaseNotes.1610.secTerm', '+ Le terminal ne démarre pas dans un workspace non fiable, y compris à la relance.'),
				localize('drox.releaseNotes.1610.secLinks', '+ Les schémas de liens du terminal ne contournent plus la confiance du workspace.'),
				localize('drox.releaseNotes.1610.secOsc', '+ Un lien OSC 99 du terminal ne lance plus une commande.'),
				localize('drox.releaseNotes.1610.secWebview', '+ Une webview ne lit plus hors de localResourceRoots.'),
				localize('drox.releaseNotes.1610.secConfig', '+ Un objet de configuration imbriqué ne réactive plus un réglage restreint.'),
				localize('drox.releaseNotes.1610.secProto', '+ __proto__ n’est plus un setter pendant la fusion de configuration.'),
				localize('drox.releaseNotes.1610.secTrust', '+ Une valeur mal formée de security.workspace.trust.enabled ne désactive plus la confiance.'),
				localize('drox.releaseNotes.1610.secDialog', '+ Le dialogue de confiance n’interprète plus le nom d’éditeur comme un lien Markdown.'),
				localize('drox.releaseNotes.1610.secGallery', '+ Le texte de galerie d’une extension n’est plus rendu comme du Markdown exécutable.'),
				localize('drox.releaseNotes.1610.secPublisher', '+ Un nom d’éditeur hérité (constructor, etc.) ne passe plus la politique d’extensions autorisées.'),
				localize('drox.releaseNotes.1610.secMcpName', '+ Le nom d’un serveur MCP ne sort plus du dossier de stockage.'),
				localize('drox.releaseNotes.1610.secElicit', '+ Une notification d’élicitation MCP n’est plus un lien cliquable contrôlé par le serveur.'),
				localize('drox.releaseNotes.1610.secUnc', '+ Une image Markdown en chemin UNC ne passe plus par vscode-file sans allowlist.'),
				localize('drox.releaseNotes.1610.telemetryPopup', '+ Plus de fenêtre d’erreur au démarrage pour telemetry.enableTelemetry et telemetry.telemetryLevel.'),
				localize('drox.releaseNotes.1610.telemetryWrite', '- L’écriture forcée de ces deux réglages au lancement. L’envoi 1DS reste coupé. telemetry.feedback.enabled reste.'),
				localize('drox.releaseNotes.1610.copilotWatch', '- Les scripts et tâches watch-copilot, qui ouvraient extensions/copilot absent et arrêtaient npm run watch.'),
				localize('drox.releaseNotes.1610.expHead', 'Expérimental'),
				localize('drox.releaseNotes.1610.modern', '+ workbench.experimental.modernUI est activé par défaut : barres et panneau en cartes. Le réglage se coupe.'),
			];
		case '1.6.0':
			return [
				localize('drox.releaseNotes.160.loops', '**Loop guards** — identical assistant replies without tools stop after a few turns; DONE_ONLY nudges no longer reset the detector; repeated identical tool calls abort (changing output still counts as progress).'),
				localize('drox.releaseNotes.160.compact', '**Durable compaction** — live context compact/snip rewrites the session JSONL on disk (IDE + `/compact`), so the next message does not reload a fat history.'),
				localize('drox.releaseNotes.160.spill', '**Large tool outputs** — oversized results spill under `.drox/tool-outputs/` with a short pointer for the model.'),
				localize('drox.releaseNotes.160.gauge', '**Clearer context gauge** — Agents status shows `estim.` vs `provider` token sources.'),
				localize('drox.releaseNotes.160.nudges', '**Cleaner nudges** — mid-run engine reminders stay in the system block (no fake `[System reminder]` user messages).'),
				localize('drox.releaseNotes.160.prompts', '**Centralized prompts** — engine text lives in `drox-prompts` (catalog + injection map); soft Plan → Assign → Merge nudges for work-without-plan and Explore at step kickoff.'),
				localize('drox.releaseNotes.160.outsideWs', '**Outside-workspace read/write** — separate toggles (Server settings + session): Explore inherits read-only inventory; writes stay gated.'),
				localize('drox.releaseNotes.160.exploreKinds', '**Explore return contracts** — typed `return_kinds`; JSON report or honest `kinds_incomplete` (no soft-OK on CoT); `drox.subagents.executionThink` / `reportThink` for exec vs report phases; navigate via `explore_index_list` / `explore_artifact_read`.'),
				localize('drox.releaseNotes.160.exploreTags', '**Explore card tags** — live chips for sub-agent type, thoroughness, and requested return kinds (incomplete kinds shown dashed).'),
				localize('drox.releaseNotes.160.antiReread', '**Softer post-Explore loops** — Prefer nudges after a good Explore merge and when rotating the same files with `file_read`.'),
				localize('drox.releaseNotes.160.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.23':
			return [
				localize('drox.releaseNotes.1523.hotfixChat', '**Hotfix** — the built-in Microsoft Chat tab no longer appears next to Terminal; Copilot panel entry points stay hidden in Drox product builds.'),
				localize('drox.releaseNotes.1523.hotfixDiffs', '**Hotfix** — clicking a changed file path in the discussion thread opens it in the editor; file-change cards are lighter (no green frame).'),
				localize('drox.releaseNotes.1523.polish', '**Dogfood polish** — Changes badge, Agents ↔ IDE switch, lighter cockpits, visible agent terminals, and a Traffic observatory tab.'),
				localize('drox.releaseNotes.1523.traffic', '**Traffic tags** — destination tags and alerts with list/remove, partial match, and retroactive ledger hits.'),
				localize('drox.releaseNotes.1523.explore', '**Explore sub-agents** — `task` Explore runs in the IDE/Agents when sub-agents are enabled and L2 is standard/full, with report cards in the thread.'),
				localize('drox.releaseNotes.1523.ports', '**Declarative Ports** — configure external forward tools (`ssh`, `socat`, scripts) via `drox.ports.*` and Start / Stop / Open from the Ports panel — no third-party cloud required.'),
				localize('drox.releaseNotes.1523.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.22':
			return [
				localize('drox.releaseNotes.1522.regulation', '**Model regulation** — observatory for L1–L5 notes (context, tools, directive, protocol, retrieval) with optional Auto per lever.'),
				localize('drox.releaseNotes.1522.agents', '**Agents parity** — Codebase and Regulation open from discussion history badges; same services as the IDE, scoped to the session folder.'),
				localize('drox.releaseNotes.1522.catalogue', '**Codebase catalogue** — browse indexed files, exclude paths, rebuild selected entries from the cockpit.'),
				localize('drox.releaseNotes.1522.embed', '**Hardened embed** — bad/binary chunks are skipped with clear alerts; indexing continues for the rest of the project.'),
				localize('drox.releaseNotes.1522.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.21':
			return [
				localize('drox.releaseNotes.1521.codebase', '**@Codebase** — local index with auto-inject into agent runs; Force chip anchors retrieval to the active editor file.'),
				localize('drox.releaseNotes.1521.ranking', '**Smarter retrieval** — English model comprehension picks search filters (no keyword heuristics on your message).'),
				localize('drox.releaseNotes.1521.shell', '**Shared discussion shell** — IDE and Agents share the same composer tools (model, server, settings).'),
				localize('drox.releaseNotes.1521.loops', '**Loop guard** — repeated bash/grep retries with only cosmetic changes are nudged then aborted.'),
				localize('drox.releaseNotes.1521.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.19':
			return [
				localize('drox.releaseNotes.1519.graph', '**Native Git Graph** — explore commits and branches in-product (parity with the classic Git Graph extension), with the branch badge always visible.'),
				localize('drox.releaseNotes.1519.handoff', '**Agents → IDE handoff** — opening a session in the IDE from Agents no longer times out on an empty chat; the thread loads via a one-shot session handoff.'),
				localize('drox.releaseNotes.1519.ollama', '**Ollama / agent stability** — schema `$ref` inlining, system-message order for Jinja templates, and smarter loop detection while the model is thinking.'),
				localize('drox.releaseNotes.1519.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.18':
			return [
				localize('drox.releaseNotes.1518.resume', '**Resume last chat** — reopening the app restores your last conversation (stable layout + MRU), instead of always starting empty.'),
				localize('drox.releaseNotes.1518.loading', '**IDE loading fixed** — the native Drox panel no longer sticks on “Loading session…”; history loads from the open workspace folder.'),
				localize('drox.releaseNotes.1518.stop', '**Smarter stop** — cancel before the model answers puts your message back in the input; cancel mid-reply keeps the partial turn on screen.'),
				localize('drox.releaseNotes.1518.edit', '**Edit last message** — change your last prompt and choose **Keep partial** or **Discard & restart** when a reply was interrupted.'),
				localize('drox.releaseNotes.1518.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.11':
			return [
				localize('drox.releaseNotes.1511.native', '**Native chat** — the IDE **Drox** panel and the **Agents window** use the same `drox.exe` stack (legacy webview tab hidden by default; enable with `drox.ideLegacyWebviewChat.enabled`). Streamed replies, tools, cancel, and blocking questions — no Copilot account.'),
				localize('drox.releaseNotes.1511.cfg', '**Shared settings** — server, model, and permission mode are stored once (user scope) and stay in sync between the IDE and the Agents window.'),
				localize('drox.releaseNotes.1511.history', '**Session history** — reopen `.drox/sessions` from the IDE Native tab or the Agents sidebar; picks stay aligned across both surfaces.'),
				localize('drox.releaseNotes.1511.diffs', '**File changes in the native thread** — inline diff cards with undo/redo (same engine path as Drox Chat).'),
				localize('drox.releaseNotes.1511.open', '**Open in Agents** — title bar shortcut to jump from the editor to the Agents window with the same project.'),
				localize('drox.releaseNotes.1511.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.10':
			return [
				localize('drox.releaseNotes.1510.recovery', '**Run recovery always on** — **Resume** and **Restart** stay on your last user message during a run, after cancel, or after an LLM error. **Restart** works even while busy (stop + clean retry).'),
				localize('drox.releaseNotes.1510.persist', '**Recovery after reload** — reopening a session restores the buttons on the last user message (saved under `.drox/sessions/`).'),
				localize('drox.releaseNotes.1510.respawn', '**Model change mid-run** — engine respawn is deferred until the run finishes (no more `drox client closed`).'),
				localize('drox.releaseNotes.1510.metrics', '**Live token metrics** — the `↑ ↓ ctx` bar updates during the run, not only at the end.'),
				localize('drox.releaseNotes.1510.composer', '**Composer padding** — placeholder and text are no longer flush against the input border.'),
				localize('drox.releaseNotes.1510.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.9':
			return [
				localize('drox.releaseNotes.159.scroll', '**Smarter scroll** — while the model streams, the thread stays put if you scroll up to read; it follows new output again when you return to the bottom.'),
				localize('drox.releaseNotes.159.reset', '**Workspace reset** (Sessions panel) now also deletes root `MEMORY.md` along with `.drox/sessions` and other workspace Drox data.'),
				localize('drox.releaseNotes.159.composer', '**Cleaner composer** — removed the four redundant icons under the input (settings, folder, attach, reload). Use the Settings vignette, `@` paths, and drag-and-drop instead.'),
				localize('drox.releaseNotes.159.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.7':
			return [
				localize('drox.releaseNotes.157.recovery', 'When an LLM error cuts a run short, **Resume** and **Restart** appear on your last user message.'),
				localize('drox.releaseNotes.157.resume', '**Resume** continues from the last checkpoint (partial model output kept).'),
				localize('drox.releaseNotes.157.restart', '**Restart** clears everything the model said since that message and tries again.'),
				localize('drox.releaseNotes.157.paste', '**Smart paste** — send messages with linked code snippets again (composer chips).'),
				localize('drox.releaseNotes.157.chat', 'Session reload and history replay no longer block sending new messages.'),
				localize('drox.releaseNotes.157.engine', 'Engine: `skipUserTurn` resume path and `session.truncateAfterLastUser` for a clean retry.'),
				localize('drox.releaseNotes.157.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.6':
			return [
				localize('drox.releaseNotes.156.user', 'User bubble shows immediately on send — including after a network error or session resume.'),
				localize('drox.releaseNotes.156.diffs', 'File diff cards scroll internally again instead of stretching the whole thread.'),
				localize('drox.releaseNotes.156.routing', 'Assistant replies are no longer lost after the optimistic user bubble.'),
				localize('drox.releaseNotes.156.warmup', 'Warmup grid + phrase stay visible for the whole run; grid reserved for that line only.'),
				localize('drox.releaseNotes.156.send', 'Square TUI send button with pulse animation while a run is active.'),
				localize('drox.releaseNotes.156.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.4':
			return [
				localize('drox.releaseNotes.154.linux', 'Official Linux amd64 `.deb` alongside the Windows installer.'),
				localize('drox.releaseNotes.154.openvsx', 'Extension gallery via Open VSX — search and install from the Extensions view.'),
				localize('drox.releaseNotes.154.openwith', '“Open with Drox” context menu on Windows and Linux (files and folders).'),
				localize('drox.releaseNotes.154.vscode', 'VS Code base updated to **1.127.0**.'),
				localize('drox.releaseNotes.154.ask', 'Blocking questionnaire (`ask_user_question`): multi-question forms keep all answers, including when the model sends JSON as a string.'),
				localize('drox.releaseNotes.154.tui', 'Chat TUI polish: square frames for questionnaires and plan cards.'),
				localize('drox.releaseNotes.154.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.3':
			return [
				localize('drox.releaseNotes.153.diffs', 'File edits appear inline in the chat thread with unified diffs, undo, and redo on each card.'),
				localize('drox.releaseNotes.153.shell', 'Shell commands (bash / PowerShell) use dedicated cards with command, stdout/stderr, and exit code — no raw JSON.'),
				localize('drox.releaseNotes.153.user', 'User messages: copy button, inline expand for long text, and a discreet commit reminder above each bubble.'),
				localize('drox.releaseNotes.153.composer', 'Composer textarea grows automatically from 2 to 12 lines and uses the full panel width.'),
				localize('drox.releaseNotes.153.tui', 'Chat thread retro TUI look: VT323 font, phosphor greens, sharp corners, flush to the panel edge.'),
				localize('drox.releaseNotes.153.work', 'WORK strip fixes: stable plan, reasoning counters, no duplicate text, activity grid cleared after runs.'),
				localize('drox.releaseNotes.153.sessions', 'Session history: cleaner list (no ui-replay duplicates) and full UI replay when reopening a session.'),
				localize('drox.releaseNotes.153.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		case '1.5.2':
			return [
				localize('drox.releaseNotes.152.engine', 'Engine configuration is aligned with the TUI contract (tui_mono / agent.run).'),
				localize('drox.releaseNotes.152.architect', 'Architect panel: full sampling parameters and keep_alive are available in release builds.'),
				localize('drox.releaseNotes.152.general', 'General panel: max_iterations (default 50) is always visible.'),
				localize('drox.releaseNotes.152.purge', 'Removed legacy 1.4 settings (orchestration mode, engine.tuning.*, architect interaction mode).'),
				localize('drox.releaseNotes.152.reopen', 'Click the version label in the chat header anytime to reopen these notes.'),
			];
		default:
			return [
				localize('drox.releaseNotes.genericDetail', 'See the release documentation for changes in Drox {0}.', version),
			];
	}
}

/** @deprecated Préférer `getDroxReleaseNotesItems` — conservé pour les tests. */
export function getDroxReleaseNotesDetail(version: string): string {
	return getDroxReleaseNotesItems(version).join('\n\n');
}

export function getDroxReleaseNotesLeadMessage(version: string): string {
	switch (version) {
		case '1.6.11':
			return localize(
				'drox.releaseNotes.1611.message',
				'Un seul comportement moteur, clôture sans outil, outils groupés, harness court, et cartes d’édition par extraits.',
			);
		case '1.6.10':
			return localize(
				'drox.releaseNotes.1610.message',
				'Mentions de fichiers, restauration jusqu’à un message, outils au profil, profils SLM / MLM / LLM, et la pastille Changes alignée sur le dépôt.',
			);
		case '1.6.0':
			return localize(
				'drox.releaseNotes.160.message',
				'Stronger loop guards, durable compaction, typed Explore return contracts with live card tags, soft Plan/Explore nudges, and separate outside-workspace read/write toggles.',
			);
		case '1.5.23':
			return localize(
				'drox.releaseNotes.1523.message',
				'Dogfood polish, Traffic tags, Explore sub-agents in the IDE, and declarative Ports with an external forward tool — no cloud tunnel required.',
			);
		case '1.5.21':
			return localize(
				'drox.releaseNotes.1521.message',
				'Local @Codebase auto-inject with Force-to-editor, smarter retrieval, shared IDE/Agents discussion tools, and stronger bash/grep loop guards.',
			);
		case '1.5.19':
			return localize(
				'drox.releaseNotes.1519.message',
				'Native Git Graph and branch badge, reliable Agents → IDE chat handoff, and tougher Ollama / agent loop handling.',
			);
		case '1.5.18':
			return localize(
				'drox.releaseNotes.1518.message',
				'Session resume on restart, reliable IDE chat loading, and inline stop / edit for interrupted turns.',
			);
		case '1.5.11':
			return localize(
				'drox.releaseNotes.1511.message',
				'Native Drox chat in the IDE and Agents window — one local engine, one model setting, shared session history.',
			);
		case '1.5.10':
			return localize(
				'drox.releaseNotes.1510.message',
				'Recover runs without hunting for errors: Resume or Restart stays on your last message, even after you restart the app.',
			);
		case '1.5.9':
			return localize(
				'drox.releaseNotes.159.message',
				'Read the thread at your own pace: scroll no longer jumps to the bottom during a run unless you are already there.',
			);
		case '1.5.7':
			return localize(
				'drox.releaseNotes.157.message',
				'Recover interrupted runs: resume from the cutoff or restart cleanly after an LLM error.',
			);
		case '1.5.6':
			return localize(
				'drox.releaseNotes.156.message',
				'Chat polish: instant user bubbles, scrollable diffs, reliable assistant routing, and a clearer run indicator.',
			);
		case '1.5.4':
			return localize(
				'drox.releaseNotes.154.message',
				'Linux release, Open VSX, “Open with Drox”, VS Code 1.127 — and a fix for multi-question forms in chat.',
			);
		case '1.5.3':
			return localize(
				'drox.releaseNotes.153.message',
				'Richer agent thread: inline file diffs, shell cards, user-message polish, retro TUI styling, and session replay fixes.',
			);
		case '1.5.2':
			return localize(
				'drox.releaseNotes.152.message',
				'This update adjusts engine configuration and removes obsolete 1.4 settings.',
			);
		default:
			return localize(
				'drox.releaseNotes.genericMessage',
				'Welcome to Drox {0}.',
				version,
			);
	}
}

export function buildDroxReleaseNotesContent(version: string): DroxReleaseNotesContent | undefined {
	if (!version) {
		return undefined;
	}
	return {
		version,
		title: localize('drox.releaseNotes.title', "What's new in Drox {0}", version),
		message: getDroxReleaseNotesLeadMessage(version),
		items: getDroxReleaseNotesItems(version),
		understoodLabel: localize('drox.releaseNotes.understood', 'Understood'),
	};
}
