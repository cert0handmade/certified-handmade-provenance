import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { URL as NodeURL, fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const SOURCE = fileURLToPath(new NodeURL('../connectors/userscripts/chm-collect.user.js', import.meta.url));
const RELEASE_DIR = fileURLToPath(new NodeURL('../release/', import.meta.url));
const REPO = 'cert0handmade/certified-handmade-provenance';
export const DEFAULT_TAG = 'chrome-collector-v1.4.0';

export const targets = {
  desktop: {
    asset: 'chm-collect.user.js',
    name: 'CHM Collect',
    description: 'Adds mobile-friendly CHM Collect buttons on public HTTPS artwork pages. Opens the Collect confirmation screen; nothing is saved until you confirm.',
  },
  ios: {
    asset: 'chm-collect-ios.user.js',
    name: 'CHM Collect (iOS Userscripts)',
    description: 'iOS Userscripts build: adds CHM Collect buttons on public HTTPS artwork pages. Opens the Collect confirmation screen; nothing is saved until you confirm.',
  },
  android: {
    asset: 'chm-collect-android.user.js',
    name: 'CHM Collect (Android Tampermonkey)',
    description: 'Android Firefox Tampermonkey build: adds CHM Collect buttons on public HTTPS artwork pages. Opens the Collect confirmation screen; nothing is saved until you confirm.',
  },
};

function validate(output, target, tag) {
  const base = `https://github.com/${REPO}/releases/download/${tag}`;
  const checks = [
    [output.includes('// ==UserScript==') && output.includes('// ==/UserScript=='), 'metadata block'],
    [/^\/\/ @grant\s+none$/m.test(output), '@grant none'],
    [/^\/\/ @noframes$/m.test(output), '@noframes'],
    [/^\/\/ @run-at\s+document-idle$/m.test(output), '@run-at document-idle'],
    [/^\/\/ @match\s+https:\/\/www\.deviantart\.com\/\*$/m.test(output), 'DeviantArt @match'],
    [/^\/\/ @exclude\s+https:\/\/chatgpt\.com\/c\/\*$/m.test(output), 'private chat @exclude'],
    [output.includes(`// @name         ${target.name}`), '@name'],
    [output.includes(`// @description  ${target.description}`), '@description'],
    [output.includes(`// @downloadURL  ${base}/${target.asset}`), '@downloadURL'],
    [output.includes(`// @updateURL    ${base}/${target.asset}`), '@updateURL'],
    [!/^\/\/ @match\s+(?:\*|https?):\/\/\*\/\*$/m.test(output), 'no wildcard @match'],
    [!/\bGM_[A-Za-z]/.test(output), 'no GM_* APIs'],
  ];
  for (const [ok, label] of checks) {
    if (!ok) throw new Error(`${target.asset}: ${label} check failed`);
  }
  new vm.Script(output, { filename: target.asset });
}

export function renderUserscript(targetKey, tag = DEFAULT_TAG) {
  const target = targets[targetKey];
  if (!target) throw new Error(`Unknown userscript target: ${targetKey}`);
  const base = `https://github.com/${REPO}/releases/download/${tag}`;
  const source = readFileSync(SOURCE, 'utf8');
  const output = source
    .replace(/^\/\/ @name\s+.*$/m, `// @name         ${target.name}`)
    .replace(/^\/\/ @description\s+.*$/m, `// @description  ${target.description}`)
    .replace(/^\/\/ @downloadURL\s+.*$/m, `// @downloadURL  ${base}/${target.asset}`)
    .replace(/^\/\/ @updateURL\s+.*$/m, `// @updateURL    ${base}/${target.asset}`);
  validate(output, target, tag);
  return output;
}

export function buildUserscripts(tag = DEFAULT_TAG) {
  mkdirSync(RELEASE_DIR, { recursive: true });
  const written = [];
  for (const key of Object.keys(targets)) {
    const target = targets[key];
    const output = renderUserscript(key, tag);
    writeFileSync(join(RELEASE_DIR, target.asset), output);
    written.push(target.asset);
  }
  return written;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tag = process.argv[2] || DEFAULT_TAG;
  const written = buildUserscripts(tag);
  console.log(`Built ${written.length} userscripts for ${tag}: ${written.join(', ')}`);
}
