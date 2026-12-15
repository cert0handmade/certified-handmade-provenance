import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchNotePreview, parseNoteUrl } from '../../src/core/collect/preview';

const url = 'https://misskey.io/notes/aus84r3wx1pv4vw8';

function jsonResponse(body: unknown, ok = true) {
  return new Response(JSON.stringify(body), { status: ok ? 200 : 404, headers: { 'Content-Type': 'application/json' } });
}

describe('Collect note preview', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('accepts public HTTPS Misskey-compatible note URLs and rejects unsafe ones', () => {
    expect(parseNoteUrl(url)).toEqual({ host: 'misskey.io', noteId: 'aus84r3wx1pv4vw8' });
    for (const invalid of [
      'http://misskey.io/notes/aus84r3wx1pv4vw8',
      'https://localhost/notes/aus84r3wx1pv4vw8',
      'https://127.0.0.1/notes/aus84r3wx1pv4vw8',
      'https://[::1]/notes/aus84r3wx1pv4vw8',
      'https://printer.local/notes/aus84r3wx1pv4vw8',
      'https://misskey.io/notes/../../etc/passwd',
      'https://misskey.io/notes/aus84r3wx1pv4vw8?x=1',
      'https://misskey.io/notes/aus84r3wx1pv4vw8#frag',
      'https://user:pass@misskey.io/notes/aus84r3wx1pv4vw8',
      'https://misskey.io:8443/notes/aus84r3wx1pv4vw8',
      'https://example.org/work',
    ]) expect(parseNoteUrl(invalid), invalid).toBeNull();
  });

  it('fetches the note through the public API only when called', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({
      id: 'aus84r3wx1pv4vw8', text: 'なお', cw: null, createdAt: '2026-12-15T12:10:22.652Z',
      user: { name: 'Yomi', username: 'plushiesdealer', host: null },
      files: [{ type: 'image/webp' }, { type: 'image/png' }],
    }));
    vi.stubGlobal('fetch', fetchMock);
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(fetchNotePreview(url)).resolves.toEqual({
      host: 'misskey.io', author: 'Yomi', handle: '@plushiesdealer',
      text: 'なお', contentWarning: '', createdAt: '2026-12-15T12:10:22.652Z', fileCount: 2,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [endpoint, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(endpoint).toBe('https://misskey.io/api/notes/show');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');
    expect(init.referrerPolicy).toBe('no-referrer');
    expect(JSON.parse(String(init.body))).toEqual({ noteId: 'aus84r3wx1pv4vw8' });
  });

  it('keeps content warnings separate and truncates oversized text', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({
      id: 'aus84r3wx1pv4vw8', text: 'x'.repeat(5000), cw: 'spoiler', createdAt: 'bad date',
      user: { username: 'a', host: 'remote.example' }, files: [],
    }));
    vi.stubGlobal('fetch', fetchMock);
    const preview = await fetchNotePreview(url);
    expect(preview.contentWarning).toBe('spoiler');
    expect(preview.text.length).toBe(2000);
    expect(preview.author).toBe('@a@remote.example');
    expect(preview.createdAt).toBe('');
    expect(preview.fileCount).toBe(0);
  });

  it('rejects failed or unexpected API responses without network retries', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchNotePreview(url)).rejects.toThrow();
    fetchMock.mockResolvedValue(jsonResponse({ unexpected: true }) as never);
    await expect(fetchNotePreview(url)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
