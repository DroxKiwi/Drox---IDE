/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/



import './droxEngineConfigContribution.js';

import './droxRegulationProbeContribution.js';

import './droxHistoryProbeContribution.js';

import './droxEngineWarmStartContribution.js';

import './droxEngineWorkbenchContribution.js';

import './droxLlmModelsContribution.js';

import './droxUpdateService.js';

import './droxUpdateNotificationContribution.js';

import '../browser/agents/droxIdeSessionBackgroundService.js';
import '../browser/agents/droxAgentsChatContribution.js';
import '../browser/chat/droxIdeChat.contribution.js';
import '../browser/tutorial/droxTutorial.contribution.js';
import '../browser/hfHub/droxHfHub.contribution.js';
import '../browser/codebase/droxCodebase.contribution.js';
import '../browser/regulation/droxRegulation.contribution.js';
import '../browser/traffic/droxTraffic.contribution.js';
import '../browser/ports/droxPorts.contribution.js';
import '../browser/sdtcm/droxSdtcm.contribution.js';
import '../browser/gitGraph/droxGitGraph.contribution.js';
import '../browser/plan/droxPlan.contribution.js';

import { registerDroxCoreSingletons } from './droxCoreSingletons.js';

import { registerDroxUpdateActions } from './droxUpdateActions.js';



registerDroxUpdateActions();

registerDroxCoreSingletons();

