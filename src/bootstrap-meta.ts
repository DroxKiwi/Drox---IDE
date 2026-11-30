/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createRequire } from 'node:module';
import type { IProductConfiguration } from './vs/base/common/product.js';

const require = createRequire(import.meta.url);

let productObj: Partial<IProductConfiguration> & { BUILD_INSERT_PRODUCT_CONFIGURATION?: string } = { BUILD_INSERT_PRODUCT_CONFIGURATION: 'BUILD_INSERT_PRODUCT_CONFIGURATION' }; // DO NOT MODIFY, PATCHED DURING BUILD
if (productObj['BUILD_INSERT_PRODUCT_CONFIGURATION']) {
	productObj = require('../product.json'); // Running out of sources
}

let pkgObj = { BUILD_INSERT_PACKAGE_CONFIGURATION: 'BUILD_INSERT_PACKAGE_CONFIGURATION' }; // DO NOT MODIFY, PATCHED DURING BUILD
if (pkgObj['BUILD_INSERT_PACKAGE_CONFIGURATION']) {
	pkgObj = require('../package.json'); // Running out of sources
}

function mergeProductGallery(base: Record<string, unknown>, gallery: Record<string, unknown>): Record<string, unknown> {
	const merged: Record<string, unknown> = { ...base, ...gallery };
	const existing = Array.isArray(base.linkProtectionTrustedDomains) ? base.linkProtectionTrustedDomains as string[] : [];
	const extra = Array.isArray(gallery.linkProtectionTrustedDomains) ? gallery.linkProtectionTrustedDomains as string[] : [];
	if (existing.length || extra.length) {
		merged.linkProtectionTrustedDomains = [...new Set([...existing, ...extra])];
	}
	return merged;
}

// OSS product.json must not contain extensionsGallery (hygiene). Open VSX lives in
// product.gallery.json and is merged here for F5 / out-of-sources; packaged builds
// use scripts/lib/merge-product-gallery.mjs.
try {
	const galleryObj = require('../product.gallery.json') as Record<string, unknown>;
	productObj = mergeProductGallery(productObj as Record<string, unknown>, galleryObj) as typeof productObj;
} catch { /* ignore */ }

let productOverridesObj = {};
if (process.env['VSCODE_DEV']) {
	try {
		productOverridesObj = require('../product.overrides.json');
		productObj = Object.assign(productObj, productOverridesObj);
	} catch (error) { /* ignore */ }
}

export const product = productObj;
export const pkg = pkgObj;
