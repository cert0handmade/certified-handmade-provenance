import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = 'connectors/chrome';
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const localesDir = join(root, '_locales');
const localeNames = readdirSync(localesDir, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name)
  .sort();
const messages = Object.fromEntries(localeNames.map(locale => [
  locale,
  JSON.parse(readFileSync(join(localesDir, locale, 'messages.json'), 'utf8')),
]));
const en = messages.en;

function pngSize(path: string) {
  const buf = readFileSync(path);
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function referencedKeys(source: string) {
  const keys = new Set<string>();
  for (const match of source.matchAll(/\bmsg\(\s*['"]([A-Za-z0-9_]+)['"]/g)) keys.add(match[1]);
  for (const match of source.matchAll(/chrome\.i18n\.getMessage\(\s*['"]([A-Za-z0-9_]+)['"]/g)) keys.add(match[1]);
  return keys;
}

describe('Chrome Collector manifest and localization', () => {
  it('uses Manifest V3 with minimal permissions and optional site access', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.default_locale).toBe('en');
    expect(manifest.permissions).toEqual(['activeTab', 'scripting', 'storage', 'contextMenus']);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.optional_host_permissions).toEqual(['https://*/*']);
    expect(manifest.content_scripts).toBeUndefined();
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.minimum_chrome_version).toBe('106');
    expect(manifest.homepage_url).toBe('https://www.certified-handmade.com/');
  });

  it('localizes manifest fields and ships icons for every declared size', () => {
    for (const field of [manifest.name, manifest.description, manifest.action.default_title]) {
      expect(field).toMatch(/^__MSG_[A-Za-z0-9_]+__$/);
      const key = field.slice(6, -2);
      expect(en[key]?.message).toBeTruthy();
    }
    expect(manifest.action.default_popup).toBe('popup.html');
    expect(existsSync(join(root, manifest.action.default_popup))).toBe(true);
    expect(manifest.background).toEqual({ service_worker: 'worker.js', type: 'module' });
    expect(existsSync(join(root, manifest.background.service_worker))).toBe(true);
    for (const size of ['16', '32', '48', '128']) {
      const path = manifest.icons[size];
      expect(path).toBe(`icons/icon${size}.png`);
      expect(manifest.action.default_icon[size]).toBe(path);
      expect(pngSize(join(root, path))).toEqual({ width: Number(size), height: Number(size) });
    }
  });

  it('provides the same message keys in every locale with valid placeholders', () => {
    expect(localeNames).toEqual([
      'ar', 'de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'pt_BR', 'pt_PT', 'ru', 'uk', 'zh_CN', 'zh_TW',
    ]);
    const expectedKeys = Object.keys(en).sort();
    for (const locale of localeNames) {
      expect(Object.keys(messages[locale]).sort(), locale).toEqual(expectedKeys);
      for (const key of expectedKeys) {
        expect(messages[locale][key].message, `${locale}:${key}`).toBeTruthy();
      }
      expect(messages[locale].extensionDescription.message.length, `${locale}:description`).toBeLessThanOrEqual(132);
      expect(messages[locale].extensionName.message.length, `${locale}:name`).toBeLessThanOrEqual(75);
      expect(messages[locale].localeCode.message, `${locale}:localeCode`).toBeTruthy();
      expect(messages[locale].textDirection.message, `${locale}:textDirection`).toBe(locale === 'ar' ? 'rtl' : 'ltr');
      for (const key of ['galleryStatusCurrent', 'galleryStatusSaved']) {
        expect(messages[locale][key].message, `${locale}:${key}`).toContain('$url$');
        expect(messages[locale][key].placeholders?.url?.content, `${locale}:${key}`).toBe('$1');
      }
      for (const key of ['siteToggleLabel', 'siteEnabled', 'siteDisabled']) {
        expect(messages[locale][key].message, `${locale}:${key}`).toContain('$host$');
        expect(messages[locale][key].placeholders?.host?.content, `${locale}:${key}`).toBe('$1');
      }
    }
  });

  it('references only defined messages from scripts and keeps popup CSP-safe', () => {
    const sources = ['popup.js', 'overlay.js', 'worker.js']
      .map(file => readFileSync(join(root, file), 'utf8'));
    const keys = new Set(sources.flatMap(source => [...referencedKeys(source)]));
    for (const key of keys) expect(en[key]?.message, key).toBeTruthy();
    for (const source of sources) expect(source).not.toContain("startsWith('ja')");
    const html = readFileSync(join(root, 'popup.html'), 'utf8');
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    expect(html.match(/<script[^>]*>/g)).toEqual(['<script type="module" src="popup.js">']);
  });
});
