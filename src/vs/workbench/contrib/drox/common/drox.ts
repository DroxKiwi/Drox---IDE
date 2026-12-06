/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export namespace DroxViews {
	export const ViewContainerId = 'workbench.view.drox';
	export const ChatViewId = 'workbench.view.drox.chat';
	export const NativeChatViewId = 'workbench.view.drox.nativeChat';
	/** Sidebar activity-bar container (replaces Explorer when active). */
	export const ChangesViewContainerId = 'workbench.view.drox.changesContainer';
	export const ChangesViewId = 'workbench.view.drox.changes';
	/** Sidebar — Hugging Face GGUF catalog (search / fit / Ollama pull). */
	export const HfHubViewContainerId = 'workbench.view.drox.hfHubContainer';
	export const HfHubViewId = 'workbench.view.drox.hfHub';
	/** Agents auxiliary bar — same catalog. */
	export const HfHubSessionsViewContainerId = 'workbench.view.drox.hfHubSessionsContainer';
	export const HfHubSessionsViewId = 'workbench.view.drox.hfHubSessions';
	/** Sidebar activity-bar container — @Codebase cockpit (IDE). */
	export const CodebaseViewContainerId = 'workbench.view.drox.codebaseContainer';
	export const CodebaseViewId = 'workbench.view.drox.codebase';
	/** Agents auxiliary bar — same cockpit UI, keeps Sessions list visible. */
	export const CodebaseSessionsViewContainerId = 'workbench.view.drox.codebaseSessionsContainer';
	export const CodebaseSessionsViewId = 'workbench.view.drox.codebaseSessions';
	/** Optional bottom panel host (Terminal-like) for the same cockpit view. */
	export const CodebasePanelViewContainerId = 'workbench.view.drox.codebasePanelContainer';
	export const CodebasePanelViewId = 'workbench.view.drox.codebasePanel';
	/** Sidebar activity-bar container — model regulation observatory (IDE). */
	export const RegulationViewContainerId = 'workbench.view.drox.regulationContainer';
	export const RegulationViewId = 'workbench.view.drox.regulation';
	/** Agents auxiliary bar — same regulation UI. */
	export const RegulationSessionsViewContainerId = 'workbench.view.drox.regulationSessionsContainer';
	export const RegulationSessionsViewId = 'workbench.view.drox.regulationSessions';
	/** Sidebar — traffic observatory (MITM / in-out requests). */
	export const TrafficViewContainerId = 'workbench.view.drox.trafficContainer';
	export const TrafficViewId = 'workbench.view.drox.traffic';
	/** Agents auxiliary bar — same traffic UI. */
	export const TrafficSessionsViewContainerId = 'workbench.view.drox.trafficSessionsContainer';
	export const TrafficSessionsViewId = 'workbench.view.drox.trafficSessions';
	/** Sidebar — declarative port forwards (external tool). */
	export const PortsViewContainerId = 'workbench.view.drox.portsContainer';
	export const PortsViewId = 'workbench.view.drox.ports';
	/** Agents auxiliary bar — same ports UI. */
	export const PortsSessionsViewContainerId = 'workbench.view.drox.portsSessionsContainer';
	export const PortsSessionsViewId = 'workbench.view.drox.portsSessions';
	/** Sidebar activity-bar entry — opens the SDTCM map editor tab. */
	export const SdtcmViewContainerId = 'workbench.view.drox.sdtcmContainer';
	export const SdtcmViewId = 'workbench.view.drox.sdtcm';
	/** Agents auxiliary bar — same side pane. The map stays an editor tab. */
	export const SdtcmSessionsViewContainerId = 'workbench.view.drox.sdtcmSessionsContainer';
	export const SdtcmSessionsViewId = 'workbench.view.drox.sdtcmSessions';
	/** IDE activity bar — shows the auxiliary chat only when it is hidden. */
	export const ChatRevealViewContainerId = 'workbench.view.drox.chatRevealContainer';
	export const ChatRevealViewId = 'workbench.view.drox.chatReveal';
}

export namespace DroxCommands {
	export const OpenChat = 'workbench.action.openDroxChat';
	export const NewChat = 'workbench.action.newDroxChat';
	export const OpenSettings = 'workbench.action.openDroxSettings';
	/** Open connection setup (wizard / server panel) from IDE or Agents. */
	export const ConnectAi = 'workbench.action.droxConnectAi';
	export const AddReferences = 'workbench.action.droxAddReferences';
	export const AddDiagnosticToChat = 'workbench.action.droxAddDiagnosticToChat';
	export const RevertLastRun = 'workbench.action.droxRevertLastRun';
	export const UndoFileChange = 'workbench.action.droxUndoFileChange';
	export const RedoFileChange = 'workbench.action.droxRedoFileChange';
	export const OpenSessionFile = 'workbench.action.droxOpenSessionFile';
	/** Skip a stuck bash tool (IDE terminal or Agents ExecBash) without cancelling the run. */
	export const SkipStuckShell = 'workbench.action.droxSkipStuckShell';
	/** Open the editor inline panel on the Explain This Code tab. */
	export const ExplainThisCode = 'workbench.action.droxExplainThisCode';
	/** Open the SDTCM prototype map as an editor tab. */
	export const OpenSdtcm = 'workbench.action.droxOpenSdtcm';
	/** Center the open SDTCM map on the folder with the most links. */
	export const CenterSdtcm = 'workbench.action.droxSdtcmCenter';
	/** Open Hugging Face model catalog (sidebar / Agents aux). */
	export const OpenHfHub = 'workbench.action.droxOpenHfHub';
	/** Focus shared @Codebase cockpit (sidebar). */
	export const FocusCodebase = 'workbench.action.droxFocusCodebase';
	export const CodebaseReindex = 'workbench.action.droxCodebaseReindex';
	export const CodebasePause = 'workbench.action.droxCodebasePause';
	export const CodebasePurge = 'workbench.action.droxCodebasePurge';
	export const CodebaseExportDiag = 'workbench.action.droxCodebaseExportDiag';
}
