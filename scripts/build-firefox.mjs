#!/usr/bin/env node
// Emits a Firefox (AMO-ready) build of extension/ into dist/firefox/.
// The Chrome build stays extension/ as-is; only the manifest and a small shim differ.
//
//   node scripts/build-firefox.mjs          → dist/firefox/
//   npx web-ext lint  -s dist/firefox       → AMO validator, locally
//   npx web-ext build -s dist/firefox -a dist --overwrite-dest → zip to upload
//   npx web-ext run   -s dist/firefox       → try it in a throwaway Firefox profile
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// ---- per-repo config -------------------------------------------------------
const CONFIG = {
  geckoId: 'instagram-moodboard@juansilva.design',
  strictMinVersion: '140.0', // data_collection_permissions + MAIN-world scripts
  // Chrome-only permissions Firefox rejects or lacks.
  dropPermissions: [],
  dropOptionalPermissions: [],
  // Files swapped for a Firefox variant: { 'shipped.js': 'variant.firefox.js' }.
  replaceFiles: {},
};
// ---------------------------------------------------------------------------

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'extension');
const out = join(root, 'dist', 'firefox');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(src, out, { recursive: true, filter: (p) => !p.endsWith('.DS_Store') });

for (const [target, variant] of Object.entries(CONFIG.replaceFiles)) {
  cpSync(join(src, variant), join(out, target));
  rmSync(join(out, variant));
}

const manifest = JSON.parse(readFileSync(join(src, 'manifest.json'), 'utf8'));
delete manifest.minimum_chrome_version;

const without = (list, drop) => (list || []).filter((p) => !drop.includes(p));
manifest.permissions = without(manifest.permissions, CONFIG.dropPermissions);
if (manifest.optional_permissions) {
  manifest.optional_permissions = without(manifest.optional_permissions, CONFIG.dropOptionalPermissions);
  if (!manifest.optional_permissions.length) delete manifest.optional_permissions;
}

// Firefox MV3 has no service workers for extensions: it runs an event page.
const bg = manifest.background || {};
if (bg.service_worker) {
  const isModule = bg.type === 'module';
  manifest.background = isModule ? { scripts: [bg.service_worker], type: 'module' } : { scripts: [bg.service_worker] };
}

manifest.browser_specific_settings = {
  gecko: {
    id: CONFIG.geckoId,
    strict_min_version: CONFIG.strictMinVersion,
    data_collection_permissions: { required: ['none'] },
  },
  // data_collection_permissions only exists from Firefox for Android 142.
  gecko_android: { strict_min_version: '142.0' },
};

writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Firefox build → ${out} (${CONFIG.geckoId})`);
if (!existsSync(join(out, 'manifest.json'))) process.exit(1);
