import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildCaptureUrl, clearCaptureFragment, parseCaptureHash } from '../../src/core/collect/capture';
import { pageUrl } from '../../src/core/collect/url';

const vectors = JSON.parse(readFileSync('docs/collect/capture-v1-vectors.json', 'utf8')) as {
  fragments: Array<{ id: string; input: string; valid: boolean; url?: string }>;
};

describe('Capture Protocol v1', () => {
  it.each(vectors.fragments)('$id', (vector) => {
    const result = parseCaptureHash(vector.input);
    if (vector.valid) {
      expect(result).toEqual({ status: 'valid', url: vector.url });
    } else {
      expect(result.status).toBe('invalid');
    }
  });

  it('ignores unrelated anchors and page fragments', () => {
    for (const hash of ['', '#', '#section', '#self-hosting', '#1-key', '#proof=abc']) {
      expect(parseCaptureHash(hash), hash).toEqual({ status: 'none' });
    }
  });

  it('rejects oversized fragments and malformed percent encoding', () => {
    expect(parseCaptureHash(`#v=1&add=${'a'.repeat(17000)}`)).toEqual({ status: 'invalid', reason: 'size' });
    expect(parseCaptureHash('#v=1&add=%E0%A4%A')).toEqual({ status: 'invalid', reason: 'format' });
  });

  it('builds and parses capture URLs for custom self-hosted bases', () => {
    const capture = buildCaptureUrl('https://archive.example/chm', 'https://example.org/art?x=1#part');
    expect(capture).toBe('https://archive.example/chm/collect#v=1&add=https%3A%2F%2Fexample.org%2Fart%3Fx%3D1%23part');
    expect(parseCaptureHash(new URL(capture).hash)).toEqual({ status: 'valid', url: 'https://example.org/art?x=1#part' });
    expect(() => buildCaptureUrl('http://archive.example', 'https://example.org/art')).toThrow();
    expect(() => buildCaptureUrl('https://archive.example/?x=1', 'https://example.org/art')).toThrow();
  });

  it('clears only the capture fragment', () => {
    expect(clearCaptureFragment('https://www.certified-handmade.com/collect?x=1#v=1&add=https%3A%2F%2Fexample.org'))
      .toBe('https://www.certified-handmade.com/collect?x=1');
  });
});

describe('pageUrl validation', () => {
  it('normalizes public HTTPS URLs and keeps query/fragment distinctions', () => {
    expect(pageUrl('https://Example.ORG:443/Art/Path?b=2&a=1#Part')).toBe('https://example.org/Art/Path?b=2&a=1#Part');
    expect(pageUrl('https://example.org/Art/')).not.toBe(pageUrl('https://example.org/Art'));
    expect(pageUrl('https://example.org/idn-IDN.example')).toBe('https://example.org/idn-IDN.example');
  });

  it.each([
    'http://example.org/', 'ftp://example.org/a', 'javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd',
    'blob:https://example.org/1', 'https://user:pass@example.org/', 'https://example.org:8443/', 'https://example.org:0/',
    'https://localhost/', 'https://foo.localhost/', 'https://printer.local/', 'https://intranet/',
    'https://127.0.0.1/', 'https://0x7f000001/', 'https://2130706433/', 'https://0177.0.0.1/', 'https://10.1.2.3/',
    'https://172.16.0.1/', 'https://192.168.1.1/', 'https://169.254.169.254/', 'https://100.64.0.1/',
    'https://224.0.0.1/', 'https://255.255.255.255/', 'https://[::1]/', 'https://[::]/', 'https://[fe80::1]/',
    'https://[fc00::1]/', 'https://[::ffff:127.0.0.1]/', 'https://[::ffff:8.8.8.8]/', 'https://[64:ff9b::1]/',
    'https://[2001:db8::1]/', 'https://example.org/a b', 'https://example.org/a\\b', 'https://example.org/\u0000',
    'https://example.org/a\nb', `https://example.org/${'a'.repeat(4096)}`,
  ])('rejects %s', (raw) => {
    expect(() => pageUrl(raw)).toThrow();
  });

  it('accepts public IPv4 and IPv6 literals', () => {
    expect(pageUrl('https://8.8.8.8/art')).toBe('https://8.8.8.8/art');
    expect(pageUrl('https://[2606:4700:4700::1111]/art')).toBe('https://[2606:4700:4700::1111]/art');
  });
});
