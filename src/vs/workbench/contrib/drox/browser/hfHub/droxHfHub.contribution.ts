/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Codicon } from '../../../../../base/common/codicons.js';
import { localize, localize2 } from '../../../../../nls.js';
import { SyncDescriptor } from '../../../../../platform/instantiation/common/descriptors.js';
import { Registry } from '../../../../../platform/registry/common/platform.js';
import { registerIcon } from '../../../../../platform/theme/common/iconRegistry.js';
import { ViewPaneContainer } from '../../../../browser/parts/views/viewPaneContainer.js';
import { IViewContainersRegistry, IViewsRegistry, Extensions as ViewExtensions, ViewContainerLocation } from '../../../../common/views.js';
import { DroxViews } from '../../common/drox.js';
import { DroxHfHubViewPane } from './droxHfHubViewPane.js';

const hfHubViewIcon = registerIcon(
	'drox-hf-hub-view-icon',
	Codicon.cloudDownload,
	localize('droxHfHubViewIcon', 'View icon of the Drox Hugging Face model catalog.'),
);

const hfHubViewContainer = Registry.as<IViewContainersRegistry>(ViewExtensions.ViewContainersRegistry).registerViewContainer({
	id: DroxViews.HfHubViewContainerId,
	title: localize2('drox.hfHubContainer.label', 'Models'),
	icon: hfHubViewIcon,
	ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [DroxViews.HfHubViewContainerId, { mergeViewWithContainerWhenSingleView: true }]),
	storageId: DroxViews.HfHubViewContainerId,
	hideIfEmpty: false,
	order: 3,
	openCommandActionDescriptor: {
		id: DroxViews.HfHubViewContainerId,
		mnemonicTitle: localize({ key: 'miDroxHfHub', comment: ['&& denotes a mnemonic'] }, "&&Models"),
		order: 3,
	},
}, ViewContainerLocation.Sidebar);

Registry.as<IViewsRegistry>(ViewExtensions.ViewsRegistry).registerViews([{
	id: DroxViews.HfHubViewId,
	name: localize2('drox.hfHubView.label', 'Models'),
	containerIcon: hfHubViewIcon,
	containerTitle: localize('drox.hfHubContainer.title', 'Models'),
	singleViewPaneContainerTitle: localize('drox.hfHubContainer.title', 'Models'),
	canToggleVisibility: false,
	canMoveView: false,
	weight: 100,
	order: 0,
	ctorDescriptor: new SyncDescriptor(DroxHfHubViewPane),
}], hfHubViewContainer);
