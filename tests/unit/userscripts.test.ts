import { describe, expect, it } from 'vitest';
import { DEFAULT_TAG, renderUserscript, targets } from '../../scripts/build-userscripts.mjs';

describe('mobile userscript builds', () => {
  it('builds iOS, Android and desktop variants with release update URLs', () => {
    for (const key of ['desktop', 'ios', 'android'] as const) {
      const target = targets[key];
      const output = renderUserscript(key);
      expect(output).toContain(`// @name         ${target.name}`);
      expect(output).toContain(
        `// @downloadURL  https://github.com/cert0handmade/certified-handmade-provenance/releases/download/${DEFAULT_TAG}/${target.asset}`,
      );
      expect(output).toContain(
        `// @updateURL    https://github.com/cert0handmade/certified-handmade-provenance/releases/download/${DEFAULT_TAG}/${target.asset}`,
      );
      expect(output).toContain('// @grant        none');
      expect(output).toContain('// @noframes');
      expect(output).toContain('// @run-at       document-idle');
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
    expect(output).toContain('/releases/download/userscripts-v9.9.9/chm-collect-ios.user.js');
  });
});
