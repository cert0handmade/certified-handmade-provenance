import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import {
  EXCLUDED,
  buildChromeZip,
  listExtensionFiles,
  manifestVersion,
  versionFromTag,
} from '../../scripts/build-chrome-collector.mjs';

describe('Chrome Collector release zip', () => {
  it('ships the runtime files and none of the development material', () => {
    const files = listExtensionFiles();
    expect(files).toContain('manifest.json');
    expect(files).toContain('popup.html');
    expect(files).toContain('worker.js');
    expect(files).toContain('_locales/en/messages.json');
    expect(files).toContain('icons/icon128.png');
    for (const excluded of EXCLUDED) {
      expect(files).not.toContain(excluded);
    }
    expect(files.some((file) => file.includes('node_modules'))).toBe(false);
  });

  it('refuses to build when the tag and the manifest version disagree', () => {
    expect(manifestVersion()).toMatch(/^\d+\.\d+\.\d+$/);
    expect(() => buildChromeZip('chrome-collector-v0.0.1')).toThrow(/manifest\.json is .* but the tag is/);
    expect(() => versionFromTag('v1.2.3')).toThrow(/chrome-collector-vX\.Y\.Z/);
  });

  it('writes an archive whose manifest carries the release version', () => {
    const { out, bytes } = buildChromeZip(`chrome-collector-v${manifestVersion()}`);
    expect(bytes).toBeGreaterThan(10_000);
    const entries = unzipSync(new Uint8Array(readFileSync(out)));
    const manifest = JSON.parse(strFromU8(entries['manifest.json']));
    expect(manifest.version).toBe(manifestVersion());
    expect(Object.keys(entries)).toContain('popup.js');
    expect(Object.keys(entries)).not.toContain('STORE.md');
    expect(Object.keys(entries)).not.toContain('README.md');
  });
});