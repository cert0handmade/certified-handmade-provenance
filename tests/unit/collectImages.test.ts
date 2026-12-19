import { describe, expect, it } from 'vitest';
import { bookmark, decodeFile, encodeFile, makeMeta, MAX_ITEMS } from '../../src/core/collect/format';
import { removeItems, restoreItems, type Item } from '../../src/core/collect/store';
import { capturePageUrl, imageUrl, isDeviantArtPage, pageUrl, pixivEmbedImage } from '../../src/core/collect/url';

const url = 'https://example.org/post';
const image = 'https://img.example.org/1.webp';

const base = { id: '11111111-1111-4111-8111-111111111111', addedAt: 1, rooms: [] };
const otherId = '22222222-2222-4222-8222-222222222222';

describe('batch changes before storage', () => {
  const item: Item = { ...base, ...makeMeta({ source: 'manual', dedupKey: url }), url, verification: { status: 'unavailable' } };

  it('rejects oversized selections before opening a transaction', async () => {
    const oversized = Array<Item>(MAX_ITEMS + 1).fill(item);
    await expect(removeItems(oversized)).rejects.toThrow('Collection too large');
    await expect(restoreItems(oversized)).rejects.toThrow('Collection too large');
  });

  it('does not trust a verified label or claimed digest when undoing a deletion', async () => {
    const workKey = 'a'.repeat(64);
    const proof = { token: 'x'.repeat(2732), workKey, proofDigest: 'b'.repeat(64), title: '', author: '' };
    await expect(restoreItems([item, {
      ...base, id: otherId, ...makeMeta({ source: 'verify', dedupKey: `chm:${workKey}` }),
      proof, verification: { status: 'verified' },
    }])).rejects.toThrow(/proof token/i);
  });
});

describe('image bookmarks', () => {
  it('round-trips different images from one page without conflating their identities', () => {
    const items = decodeFile(encodeFile([
      { ...base, url, imageUrl: `${image}?utm_source=test` },
      { ...base, id: otherId, url, imageUrl: `${image}?size=2` },
    ])).items;
    expect(items[0]).toMatchObject({ url, imageUrl: image });
    expect(items[1]).toMatchObject({ url, imageUrl: `${image}?size=2` });
    expect(items[0].dedupKey).not.toBe(items[1].dedupKey);
    expect(items[0].dedupKey).not.toBe(url);
    expect(() => decodeFile(encodeFile(items).replace('size=2', 'size=3'))).toThrow();
  });

  it('does not attach images to proofs, accept signed references, or ignore a forged key', () => {
    const row = { ...base, ...makeMeta({ source: 'manual', dedupKey: url }), url };
    expect(() => bookmark({ ...row, imageUrl: image })).toThrow();
    expect(() => encodeFile([{ ...base, url, imageUrl: image + '?token=x' }])).toThrow();
    expect(() => encodeFile([{ ...base, url: url + '?token=x', imageUrl: image }])).toThrow();
    const mixed = { ...base, token: 'abcd', imageUrl: image };
    expect(() => encodeFile([mixed])).toThrow();
    const proof = encodeFile([{ ...base, token: 'abcd', dedupKey: `chm:${'a'.repeat(64)}` }]);
    expect(() => decodeFile(proof.replace('"abcd"', `"abcd","imageUrl":"${image}"`))).toThrow();
  });

  it('refuses exports beyond the restore byte budget', () => {
    const note = '絵'.repeat(1365);
    const rows = Array.from({ length: 5100 }, (_, i) => ({
      ...base, id: `${String(i).padStart(8, '0')}${base.id.slice(8)}`, url: `${url}/${i}`, note,
    }));
    expect(() => encodeFile(rows)).toThrow('File too large');
  });
});

describe('public capture URLs', () => {
  it('removes known tracking without rewriting functional query parameters or legacy URLs', () => {
    const raw = `${url}?q=a%20b&UTM_source=x&w=1&w=2&fbclid=id&flag#part`;
    expect(pageUrl(raw)).toBe(raw);
    for (const normalize of [capturePageUrl, imageUrl]) {
      expect(normalize(raw)).toBe(`${url}?q=a%20b&w=1&w=2&flag#part`);
      expect(normalize(`${image}?gclid=id`)).toBe(image);
    }
  });

  it('rejects private, signed, token-bearing and personal URLs, including fragment queries', () => {
    for (const normalize of [capturePageUrl, imageUrl]) {
      for (const raw of ['blob:https://example.org/x', 'data:,abc', 'http://example.org/', 'https://127.1/',
        'https://[::ffff:10.0.0.1]/', 'https://printer.local/', 'https://a:b@example.org/',
        ...['?X-Amz-Signature=x', '?sig=x', '?%74oken=x', '?API_Key=x', '?Key-Pair-Id=x',
          '?to=a%40example.com', '#access_token=x', '#/path?sessionId=x', '?redirect=%3Ftoken%3Dx'].map(s => image + s)]) {
        expect(() => normalize(raw), raw).toThrow('Invalid Collect URL');
      }
    }
  });
});

describe('DeviantArt public CDN image URLs', () => {
  const path = '/f/fcdd50ba-6241-472d-aaa5-08654a175254/dkzbwmn-9cb6be39-fe45-493c-9ba2-47ff9798f8c6.jpg';
  const makeToken = (aud: string[], tokenPath = path) => {
    const payload = btoa(JSON.stringify({ aud, obj: [[{ path: tokenPath }]] }))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `eyJhbGciOiJIUzI1NiJ9.${payload}.signature`;
  };
  const token = makeToken(['urn:service:image.operations']);
  const image = `https://images-wixmp-ed30a86b8c4ca887773594c2.wixmp.com${path}/v1/fill/w_802,h_996,q_70,strp/bubble_tea_by_h0ll0wl_dkzbwmn-pre.jpg?token=${token}`;

  it('accepts the signed public CDN image URL only through imageUrl', () => {
    expect(imageUrl(image)).toBe(image);
    expect(() => capturePageUrl(image)).toThrow('Invalid Collect URL');
    expect(pageUrl(image)).toBe(image);
    expect(imageUrl(`https://images-wixmp-ed30a86b8c4ca887773594c2.wixmp.com${path}?token=${token}`)).toBe(
      `https://images-wixmp-ed30a86b8c4ca887773594c2.wixmp.com${path}?token=${token}`,
    );
  });

  it('rejects tokens for other hosts, paths, audiences or extra parameters', () => {
    for (const raw of [
      image.replace('images-wixmp-', 'evil-'),
      image.replace('/f/', '/x/'),
      image.replace(token, makeToken(['urn:other'])),
      image.replace(token, makeToken(['urn:service:image.operations'], '/f/other.jpg')),
      image.replace('token=', 'token=x&sig='),
      image.replace(token, 'not-a-jwt'),
      image.replace('?token=', '?token=') + '#fragment',
    ]) expect(() => imageUrl(raw), raw).toThrow('Invalid Collect URL');
  });

  it('recognizes DeviantArt artwork pages and short links', () => {
    expect(isDeviantArtPage('https://www.deviantart.com/h0ll0wl/art/Bubble-Tea-1268665583')).toBe(true);
    expect(isDeviantArtPage('https://deviantart.com/h0ll0wl/art/Bubble-Tea-1268665583')).toBe(true);
    expect(isDeviantArtPage('https://fav.me/dkzbwmn')).toBe(true);
    expect(isDeviantArtPage('http://www.deviantart.com/art')).toBe(false);
    expect(isDeviantArtPage('https://evil.example/deviantart.com')).toBe(false);
  });
});

describe('Pixiv official embed previews', () => {
  it('derives the official embed URL only for public Pixiv artwork pages', () => {
    expect(pixivEmbedImage('https://www.pixiv.net/en/artworks/14876315?utm_source=x')).toBe(
      'https://embed.pixiv.net/decorate.php?illust_id=14876315',
    );
    expect(pixivEmbedImage('https://www.pixiv.net/artworks/14876315#section')).toBe(
      'https://embed.pixiv.net/decorate.php?illust_id=14876315',
    );
    expect(pixivEmbedImage('https://www.pixiv.net/users/12345')).toBeNull();
    expect(pixivEmbedImage('https://www.pixiv.net/artworks/not-a-number')).toBeNull();
    expect(pixivEmbedImage('https://i.pximg.net/img-original/14876315.jpg')).toBeNull();
    expect(pixivEmbedImage('http://www.pixiv.net/artworks/14876315')).toBeNull();
    expect(pixivEmbedImage('https://evil.example/artworks/14876315')).toBeNull();
  });
});
