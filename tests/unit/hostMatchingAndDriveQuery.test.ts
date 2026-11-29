// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { appPropertyClause, driveParentsClause, escapeDriveQueryValue } from '../../src/core/google/driveQuery';
import {
  hostFirstLabel,
  hostMatchesAnyDomain,
  hostMatchesDomain,
  normalizeHostname,
  parseHostname,
} from '../../src/core/security/hostMatch';
import { supportPlatformLabel } from '../../src/pages/GalleryDeck/supportPlatforms';

/** Index of the closing `'` of the single-quoted literal that starts the query. */
function quotedLiteralEnd(query: string): number {
  if (!query.startsWith("'")) return -1;
  for (let i = 1; i < query.length; i++) {
    if (query[i] === '\\') {
      i++;
      continue;
    }
    if (query[i] === "'") return i;
  }
  return -1;
}

/** Reads the literal body between the opening quote and `endIndex`. */
function readQuotedLiteral(query: string, endIndex: number): string {
  let out = '';
  for (let i = 1; i < endIndex; i++) {
    if (query[i] === '\\') {
      out += query[i + 1];
      i++;
      continue;
    }
    out += query[i];
  }
  return out;
}

describe('hostname matching', () => {
  it('normalizes case, www prefixes and trailing dots', () => {
    expect(normalizeHostname('WWW.Pixiv.NET.')).toBe('pixiv.net');
    expect(normalizeHostname(' www.ko-fi.com ')).toBe('ko-fi.com');
    expect(normalizeHostname('ko-fi.com')).toBe('ko-fi.com');
  });

  it('parses only http(s) URLs and tolerates scheme-less input', () => {
    expect(parseHostname('https://www.pixiv.net/users/1')).toBe('pixiv.net');
    expect(parseHostname('http://ko-fi.com/yomi')).toBe('ko-fi.com');
    expect(parseHostname('ko-fi.com/yomi')).toBe('ko-fi.com');
    expect(parseHostname('javascript:alert(1)')).toBeUndefined();
    expect(parseHostname('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(parseHostname('   ')).toBeUndefined();
    expect(parseHostname('not a url at all')).toBeUndefined();
  });

  it('matches the exact domain and its subdomains only', () => {
    expect(hostMatchesDomain('pixiv.net', 'pixiv.net')).toBe(true);
    expect(hostMatchesDomain('www.pixiv.net', 'pixiv.net')).toBe(true);
    expect(hostMatchesDomain('accounts.pixiv.net', 'pixiv.net')).toBe(true);
    expect(hostMatchesDomain('PIXIV.NET', 'pixiv.net')).toBe(true);

    expect(hostMatchesDomain('evil-pixiv.net', 'pixiv.net')).toBe(false);
    expect(hostMatchesDomain('notpixiv.net', 'pixiv.net')).toBe(false);
    expect(hostMatchesDomain('pixiv.net.attacker.invalid', 'pixiv.net')).toBe(false);
    expect(hostMatchesDomain('pixiv.net', 'accounts.pixiv.net')).toBe(false);
    expect(hostMatchesDomain('', 'pixiv.net')).toBe(false);
    expect(hostMatchesDomain('pixiv.net', '')).toBe(false);
  });

  it('matches any domain in a list and exposes the first label', () => {
    expect(hostMatchesAnyDomain('x.com', ['x.com', 'twitter.com'])).toBe(true);
    expect(hostMatchesAnyDomain('mobile.twitter.com', ['x.com', 'twitter.com'])).toBe(true);
    expect(hostMatchesAnyDomain('twitter.com.evil.invalid', ['x.com', 'twitter.com'])).toBe(false);

    expect(hostFirstLabel('www.mastodon.art')).toBe('mastodon');
    expect(hostFirstLabel('misskey.io')).toBe('misskey');
    expect(hostFirstLabel('example.invalid')).toBe('example');
  });

  it('labels support links from the hostname, never from the URL text', () => {
    expect(supportPlatformLabel('https://ko-fi.com/yomi')).toBe('Ko-fi');
    expect(supportPlatformLabel('https://www.patreon.com/yomi')).toBe('Patreon');
    expect(supportPlatformLabel('https://shop.booth.pm/items/1')).toBe('BOOTH');
    expect(supportPlatformLabel('https://ci-en.dlsite.com/creator/1')).toBe('Ci-en');
    expect(supportPlatformLabel('https://www.dlsite.com/maniax/')).toBe('DLsite');

    // A host that merely mentions a platform is not that platform.
    expect(supportPlatformLabel('https://example.invalid/?next=https://ko-fi.com/yomi')).toBe('Support');
    expect(supportPlatformLabel('https://ko-fi.com.attacker.invalid/yomi')).toBe('Support');
    expect(supportPlatformLabel('https://notko-fi.com/yomi')).toBe('Support');
    expect(supportPlatformLabel('not a url')).toBe('Support');
    expect(supportPlatformLabel('javascript:alert(1)')).toBe('Support');
  });
});

describe('Google Drive query escaping', () => {
  it('escapes backslashes before quotes', () => {
    expect(escapeDriveQueryValue('plain-id_123')).toBe('plain-id_123');
    expect(escapeDriveQueryValue("abc'def")).toBe("abc\\'def");
    expect(escapeDriveQueryValue('abc\\')).toBe('abc\\\\');
    expect(escapeDriveQueryValue("x\\'")).toBe("x\\\\\\'");
  });

  it('keeps the quoted literal terminated for hostile values', () => {
    const hostileValues = [
      'plain-id',
      "abc'def",
      'abc\\',
      "abc\\' or name = 'leak",
      "' or trashed = true or '",
      "\\\\'",
      'a\\\'b',
    ];

    for (const value of hostileValues) {
      const query = driveParentsClause(value);
      const end = quotedLiteralEnd(query);

      // The literal must close exactly where the builder closed it, so an
      // injected quote can never escape into query syntax.
      expect(end).toBe(query.lastIndexOf("'"));
      expect(readQuotedLiteral(query, end)).toBe(value);
      expect(query).toContain("' in parents");
    }
  });

  it('builds parent and appProperties clauses', () => {
    expect(driveParentsClause('folder-1')).toBe("'folder-1' in parents");
    expect(appPropertyClause('chmApp', 'certified-handmade')).toBe(
      "appProperties has { key='chmApp' and value='certified-handmade' }",
    );
    expect(appPropertyClause('chmVaultId', "v'1")).toBe(
      "appProperties has { key='chmVaultId' and value='v\\'1' }",
    );
  });
});
