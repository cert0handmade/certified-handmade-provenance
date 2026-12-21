import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { URL as NodeURL, fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const SOURCE = fileURLToPath(new NodeURL('../connectors/userscripts/chm-collect.user.js', import.meta.url));
const RELEASE_DIR = fileURLToPath(new NodeURL('../release/', import.meta.url));
const REPO = 'cert0handmade/certified-handmade-provenance';
export const DEFAULT_TAG = 'chrome-collector-v1.4.3';

/*
 * Platform builds differ only where the host browser actually differs:
 *
 * - iOS (Userscripts app) injects a <script> element into the page world by
 *   default. Safari refuses that inline script on sites with a strict CSP, and
 *   `@run-at document-idle` waits for readyState "complete", which heavy
 *   single-page apps can postpone indefinitely. The iOS build therefore asks
 *   for the content world and fires at DOMContentLoaded.
 * - The Userscripts app only reads `@updateURL` when the URL ends in `.meta.js`;
 *   the iOS build gets a matching metadata-only asset.
 * - The script itself also detects iOS at runtime (same-tab navigation, raised
 *   panel) so someone who installs the generic build on an iPhone gets that
 *   behaviour too.
 */
export const targets = {
  desktop: {
    asset: 'chm-collect.user.js',
    name: 'CHM Collect',
    description: 'Adds mobile-friendly CHM Collect buttons on public HTTPS artwork pages. Opens the Collect confirmation screen; nothing is saved until you confirm.',
    runAt: 'document-idle',
  },
  ios: {
    asset: 'chm-collect-ios.user.js',
    metaAsset: 'chm-collect-ios.meta.js',
    name: 'CHM Collect (iOS Userscripts)',
    description: 'iOS Userscripts build: adds CHM Collect buttons on public HTTPS artwork pages. Opens the Collect confirmation screen; nothing is saved until you confirm.',
    runAt: 'document-end',
    injectInto: 'content',
  },
  android: {
    asset: 'chm-collect-android.user.js',
    name: 'CHM Collect (Android Tampermonkey)',
    description: 'Android Firefox Tampermonkey build: adds CHM Collect buttons on public HTTPS artwork pages. Opens the Collect confirmation screen; nothing is saved until you confirm.',
    runAt: 'document-idle',
  },
};

export function metadataBlockOf(output) {
  const start = output.indexOf('// ==UserScript==');
  const end = output.indexOf('// ==/UserScript==');
  if (start === -1 || end === -1) throw new Error('userscript metadata block not found');
  return `${output.slice(start, end + '// ==/UserScript=='.length)}\n`;
}

function validate(output, target, tag) {
  const base = `https://github.com/${REPO}/releases/download/${tag}`;
  const updateUrl = target.metaAsset ? `${base}/${target.metaAsset}` : `${base}/${target.asset}`;
  const checks = [
    [output.includes('// ==UserScript==') && output.includes('// ==/UserScript=='), 'metadata block'],
    [/^\/\/ @grant\s+none$/m.test(output), '@grant none'],
    [/^\/\/ @noframes$/m.test(output), '@noframes'],
    [new RegExp(`^// @run-at\\s+${target.runAt}$`, 'm').test(output), `@run-at ${target.runAt}`],
    [/^\/\/ @match\s+https:\/\/www\.deviantart\.com\/\*$/m.test(output), 'DeviantArt @match'],
    [/^\/\/ @exclude\s+https:\/\/chatgpt\.com\/c\/\*$/m.test(output), 'private chat @exclude'],
    [output.includes(`// @name         ${target.name}`), '@name'],
    [output.includes(`// @description  ${target.description}`), '@description'],
    [output.includes(`// @downloadURL  ${base}/${target.asset}`), '@downloadURL'],
    [output.includes(`// @updateURL    ${updateUrl}`), '@updateURL'],
    [!/^\/\/ @match\s+(?:\*|https?):\/\/\*\/\*$/m.test(output), 'no wildcard @match'],
    [!/\bGM_[A-Za-z]/.test(output), 'no GM_* APIs'],
  ];
  if (target.injectInto) {
    checks.push([
      new RegExp(`^// @inject-into\\s+${target.injectInto}$`, 'm').test(output),
      `@inject-into ${target.injectInto}`,
    ]);
    checks.push([
      output.indexOf('// @inject-into') < output.indexOf('// @noframes'),
      '@inject-into before @noframes',
    ]);
  } else {
    checks.push([!/^\/\/ @inject-into\s+/m.test(output), 'no @inject-into on this target']);
  }
  for (const [ok, label] of checks) {
    if (!ok) throw new Error(`${target.asset}: ${label} check failed`);
  }
  new vm.Script(output, { filename: target.asset });
}

export function renderUserscript(targetKey, tag = DEFAULT_TAG) {
  const target = targets[targetKey];
  if (!target) throw new Error(`Unknown userscript target: ${targetKey}`);
  const base = `https://github.com/${REPO}/releases/download/${tag}`;
  const updateUrl = target.metaAsset ? `${base}/${target.metaAsset}` : `${base}/${target.asset}`;
  const source = readFileSync(SOURCE, 'utf8');
  let output = source
    .replace(/^\/\/ @name\s+.*$/m, `// @name         ${target.name}`)
    .replace(/^\/\/ @description\s+.*$/m, `// @description  ${target.description}`)
    .replace(/^\/\/ @downloadURL\s+.*$/m, `// @downloadURL  ${base}/${target.asset}`)
    .replace(/^\/\/ @updateURL\s+.*$/m, `// @updateURL    ${updateUrl}`)
    .replace(/^\/\/ @run-at\s+.*$/m, `// @run-at       ${target.runAt}`);
  if (target.injectInto) {
    output = output.replace(/^\/\/ @noframes$/m, `// @inject-into  ${target.injectInto}\n// @noframes`);
  }
  validate(output, target, tag);
  return output;
}

export function renderMeta(targetKey, tag = DEFAULT_TAG) {
  const target = targets[targetKey];
  if (!target) throw new Error(`Unknown userscript target: ${targetKey}`);
  if (!target.metaAsset) throw new Error(`Target ${targetKey} has no meta asset`);
  const meta = metadataBlockOf(renderUserscript(targetKey, tag));
  if (!/^\/\/ @updateURL/m.test(meta) || !/^\/\/ @version/m.test(meta)) {
    throw new Error(`${target.metaAsset}: metadata must carry @version and @updateURL`);
  }
  return meta;
}

export function buildUserscripts(tag = DEFAULT_TAG) {
  mkdirSync(RELEASE_DIR, { recursive: true });
  const written = [];
  for (const key of Object.keys(targets)) {
    const target = targets[key];
    writeFileSync(join(RELEASE_DIR, target.asset), renderUserscript(key, tag));
    written.push(target.asset);
    if (target.metaAsset) {
      writeFileSync(join(RELEASE_DIR, target.metaAsset), renderMeta(key, tag));
      written.push(target.metaAsset);
    }
  }
  return written;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tag = process.argv[2] || DEFAULT_TAG;
  const written = buildUserscripts(tag);
  console.log(`Built ${written.length} userscript assets for ${tag}: ${written.join(', ')}`);
  console.log('Upload all of them to the release: the iOS build updates itself from the .meta.js asset.');
}