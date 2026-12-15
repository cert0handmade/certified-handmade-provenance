import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchEmbedImage } from '../../src/core/collect/embed';
import { isPrivateChatUrl } from '../../src/core/collect/url';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function html(body: string) {
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/html' } });
}

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

describe('image preview resolution', () => {
  it('reads a social page image metadata with credentials and referrer omitted', async () => {
    const fetchMock = vi.fn(async () => html(
      '<meta property="og:image" content="/preview.jpg"><meta name="twitter:image" content="https://img.example.org/other.jpg">',
    ));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchEmbedImage('https://x.com/artist/status/123')).resolves.toEqual({
      imageUrl: 'https://x.com/preview.jpg',
      provider: 'Page metadata',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://x.com/artist/status/123',
      expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer' }),
    );
  });

  it('skips a page URL returned as its own image and uses the next image metadata', async () => {
    const fetchMock = vi.fn(async () => html(
      '<meta property="og:image" content="https://x.com/artist/status/123">' +
      '<meta name="twitter:image" content="https://img.example.org/artwork.jpg">',
    ));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchEmbedImage('https://x.com/artist/status/123')).resolves.toEqual({
      imageUrl: 'https://img.example.org/artwork.jpg',
      provider: 'Page metadata',
    });
  });

  it('uses Misskey note attachments', async () => {
    const fetchMock = vi.fn(async () => json({
      files: [
        { type: 'image/webp', thumbnailUrl: 'https://media.example.org/thumb.webp', url: 'https://media.example.org/original.webp' },
      ],
    }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchEmbedImage('https://misskey.io/notes/abc123')).resolves.toEqual({
      imageUrl: 'https://media.example.org/thumb.webp',
      provider: 'Misskey',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://misskey.io/api/notes/show',
      expect.objectContaining({ method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer' }),
    );
  });

  it('derives a YouTube thumbnail without a network request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchEmbedImage('https://youtu.be/dQw4w9WgXcQ')).resolves.toEqual({
      imageUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      provider: 'YouTube',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reads video poster metadata from a public page', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => html(
      '<meta property="og:video:image" content="https://cdn.example.org/poster.jpg">',
    )));
    await expect(fetchEmbedImage('https://x.com/artist/status/123')).resolves.toEqual({
      imageUrl: 'https://cdn.example.org/poster.jpg',
      provider: 'Page metadata',
    });
  });

  it('uses Mastodon status media previews', async () => {
    const fetchMock = vi.fn(async () => json({
      media_attachments: [{
        type: 'image',
        preview_url: 'https://files.example.org/small.jpg',
        url: 'https://files.example.org/original.jpg',
      }],
    }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchEmbedImage('https://mastodon.social/@artist/123456789')).resolves.toEqual({
      imageUrl: 'https://files.example.org/small.jpg',
      provider: 'Mastodon',
    });
  });

  it('resolves a Bluesky handle and reads its post image', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('resolveHandle')) return json({ did: 'did:plc:artist' });
      if (url.includes('getPostThread')) {
        return json({
          thread: {
            post: {
              embed: {
                images: [{
                  thumb: 'https://cdn.bsky.app/thumb.jpg',
                  fullsize: 'https://cdn.bsky.app/full.jpg',
                }],
              },
            },
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchEmbedImage('https://bsky.app/profile/artist.bsky.social/post/abc123')).resolves.toEqual({
      imageUrl: 'https://cdn.bsky.app/thumb.jpg',
      provider: 'Bluesky',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reports when a public page has no image metadata', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => html('<html><body>No preview</body></html>')));

    await expect(fetchEmbedImage('https://x.com/artist/status/123')).rejects.toThrow('No image preview available');
  });

  it('does not fetch an invalid or private page URL', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchEmbedImage('http://x.com/artist/status/123')).rejects.toThrow('Invalid Collect URL');
    await expect(fetchEmbedImage('https://127.0.0.1/art')).rejects.toThrow('Invalid Collect URL');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('excludes known private AI chats from preview fetching without a network request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    for (const url of [
      'https://chatgpt.com/c/6b21c4f3-9078-83ee-88ec-2939d8c6f969',
      'https://chat.openai.com/c/abc',
      'https://chatgpt.com/g/g-art/c/abc',
      'https://claude.ai/chat/abc',
      'https://gemini.google.com/app/abc',
      'https://grok.com/chat/abc',
      'https://chat.deepseek.com/a/chat/s/abc',
      'https://copilot.microsoft.com/chats/abc',
      'https://poe.com/chat/123',
    ]) expect(isPrivateChatUrl(url), url).toBe(true);
    for (const url of [
      'https://chatgpt.com/share/abc',
      'https://claude.ai/share/abc',
      'https://gemini.google.com/share/abc',
      'https://grok.com/share/abc',
      'https://example.org/chats/abc',
    ]) expect(isPrivateChatUrl(url), url).toBe(false);

    await expect(fetchEmbedImage('https://chatgpt.com/c/6b21c4f3-9078-83ee-88ec-2939d8c6f969'))
      .rejects.toThrow('Private chat preview disabled');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
