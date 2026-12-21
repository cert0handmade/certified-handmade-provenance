#!/usr/bin/env node
/**
 * build-chrome-collector — package the unpacked MV3 extension for a GitHub release.
 *
 * The previous zips were assembled by hand, which makes it hard to tell what a
 * release actually contained (the v1.4.1 zip shipped README.md, v1.4.2 did
 * not). This script reads connectors/chrome, includes exactly the runtime files
 * Chrome needs, refuses to build when the manifest version and the release tag
 * disagree, and writes a deterministic archive with file names sorted.
 *
 * Usage:
 *   node scripts/build-chrome-collector.mjs chrome-collector-v1.4.3
 *   node scripts/build-chrome-collector.mjs --version 1.4.3
 */
import { readdirSync, readFileSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { URL as NodeURL, fileURLToPath, pathToFileURL } from 'node:url';
import { zipSync } from 'fflate';

const EXT_DIR = fileURLToPath(new NodeURL('../connectors/chrome/', import.meta.url));
const RELEASE_DIR = fileURLToPath(new NodeURL('../release/', import.meta.url));

/** Files that are part of the unpacked extension. */
const ROOT_FILES = new Set(['manifest.json', 'popup.html']);
const ROOT_JS = /^[^/]+\.js$/;
/** Dev-only material that must never ship inside the zip. */
export const EXCLUDED = new Set(['STORE.md', 'sync-url.mjs', 'CHANGELOG.md', 'README.md', '.DS_Store']);

export function manifestVersion(dir = EXT_DIR) {
  return JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).version;
}

export function versionFromTag(tag) {
  const match = /^chrome-collector-v(\d+\.\d+\.\d+)$/.exec(tag);
  if (!match) throw new Error(`expected a chrome-collector-vX.Y.Z tag, got "${tag}"`);
  return match[1];
}

/** Sorted relative paths (posix separators) of the files to ship. */
export function listExtensionFiles(dir = EXT_DIR) {
  const files = [];
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (EXCLUDED.has(entry.name)) continue;
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      const rel = relative(dir, full).split(sep).join('/');
      if (rel.includes('/')) {
        // Only icons/ and _locales/ are expected below the root.
        if (!/^(icons|_locales)\//.test(rel)) {
          throw new Error(`unexpected nested file in the extension: ${rel}`);
        }
      } else if (!ROOT_FILES.has(rel) && !ROOT_JS.test(rel)) {
        throw new Error(`unexpected root file in the extension: ${rel}`);
      }
      files.push(rel);
    }
  };
  walk(dir);
  return files.sort();
}

export function buildChromeZip(tag, dir = EXT_DIR, outDir = RELEASE_DIR) {
  const version = versionFromTag(tag);
  const manifest = manifestVersion(dir);
  if (manifest !== version) {
    throw new Error(`manifest.json is ${manifest} but the tag is ${tag}; bump one of them`);
  }
  const files = listExtensionFiles(dir);
  const payload = {};
  for (const rel of files) payload[rel] = new Uint8Array(readFileSync(join(dir, rel)));
  const archive = zipSync(payload, { level: 9 });
  mkdirSync(outDir, { recursive: true });
  const out = join(outDir, `chm-chrome-collector-v${version}.zip`);
  writeFileSync(out, archive);
  return { out, files, bytes: statSync(out).size };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const tag = args[0] === '--version' ? `chrome-collector-v${args[1]}` : args[0];
  if (!tag) {
    console.error('usage: node scripts/build-chrome-collector.mjs <chrome-collector-vX.Y.Z> | --version X.Y.Z');
    process.exit(2);
  }
  const { out, files, bytes } = buildChromeZip(tag);
  console.log(`Built ${out} (${files.length} files, ${bytes} bytes) for ${tag}`);
  for (const file of files) console.log(`  ${file}`);
}