import { describe, expect, it } from 'vitest';
import { DEFAULT_TAG, renderMeta, renderUserscript, targets } from '../../scripts/build-userscripts.mjs';

const BASE = 'https://github.com/cert0handmade/certified-handmade-provenance/releases/download';

describe('mobile userscript builds', () => {
  it('builds iOS, Android and desktop variants with release update URLs', () => {
    for (const key of ['desktop', 'ios', 'android'] as const) {
      const target = targets[key];
      const output = renderUserscript(key);
      const updateAsset = target.metaAsset ?? target.asset;
      expect(output).toContain(`// @name         ${target.name}`);
      expect(output).toContain(`// @downloadURL  ${BASE}/${DEFAULT_TAG}/${target.asset}`);
      expect(output).toContain(`// @updateURL    ${BASE}/${DEFAULT_TAG}/${updateAsset}`);
      expect(output).toContain('// @grant        none');
      expect(output).toContain('// @noframes');
      expect(output).toContain('// @match        https://www.deviantart.com/*');
      expect(output).toContain('// @exclude      https://chatgpt.com/c/*');
      expect(output).not.toMatch(/^\/\/ @match\s+(?:\*|https?):\/\/\*\/\*$/m);
      expect(output).not.toMatch(/\bGM_[A-Za-z]/);
    }
  });

  it('keeps the script body identical across platform variants', () => {
    const bodies = (['desktop', 'ios', 'android'] as const).map(key => {
      const output = renderUserscript(key);
      return output.slice(output.indexOf('// ==/UserScript=='));
    });
    expect(new Set(bodies).size).toBe(1);
  });

  it('uses the requested release tag in update URLs', () => {
    const output = renderUserscript('ios', 'userscripts-v9.9.9');
    expect(output).toContain(`/releases/download/userscripts-v9.9.9/chm-collect-ios.meta.js`);
    expect(output).toContain(`/releases/download/userscripts-v9.9.9/chm-collect-ios.user.js`);
  });

  describe('iOS / Userscripts app requirements', () => {
    it('injects into the content world and runs at document-end', () => {
      const ios = renderUserscript('ios');
      // Page-world injection is an inline <script>, which Safari refuses on
      // sites with a strict CSP. document-idle also waits for readyState
      // "complete", which heavy SPAs postpone.
      expect(ios).toMatch(/^\/\/ @inject-into\s+content$/m);
      expect(ios).toMatch(/^\/\/ @run-at\s+document-end$/m);
      expect(ios.indexOf('// @inject-into')).toBeLessThan(ios.indexOf('// @noframes'));
    });

    it('leaves the desktop and Android builds on document-idle without @inject-into', () => {
      for (const key of ['desktop', 'android'] as const) {
        const output = renderUserscript(key);
        expect(output).toMatch(/^\/\/ @run-at\s+document-idle$/m);
        expect(output).not.toMatch(/^\/\/ @inject-into\s+/m);
      }
    });

    it('ships a metadata-only asset because Userscripts only checks @updateURL for .meta.js', () => {
      const meta = renderMeta('ios');
      expect(meta.startsWith('// ==UserScript==')).toBe(true);
      expect(meta.trimEnd().endsWith('// ==/UserScript==')).toBe(true);
      expect(meta).toContain('// @updateURL');
      expect(meta).toContain('// @version');
      expect(meta).not.toContain('addStyle()');
      expect(meta.length).toBeLessThan(renderUserscript('ios').length);
    });
  });
});