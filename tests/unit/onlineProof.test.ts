import { describe, expect, it, vi } from 'vitest';
import { fetchOnlineProof, publishOnlineProof } from '../../src/core/nostr/proofRelay';
import type { NostrEvent } from '../../src/core/nostr/nip01';
import {
  ONLINE_PROOF_PREVIEW,
  buildOnlineProofUrlFromKey,
  onlineProofLookup,
  openOnlineProof,
  parseOnlineProofUrl,
  sealOnlineProof,
} from '../../src/core/nostr/onlineProof';

import { autoQrContrast, fitCameraQrOverlay, overlayQrIntoArtwork, sampleMaskLuma } from '../../src/core/image/inImageQr';
import { generateQrMatrix } from '../../src/core/qr/qrGenerator';

describe('online proof envelope', () => {
  it('chooses light modules on dark art and dark modules on light art', () => {
    const dark = { width: 40, height: 40, data: new Uint8Array(40 * 40 * 4) };
    const light = { width: 40, height: 40, data: new Uint8Array(40 * 40 * 4).fill(255) };
    expect(autoQrContrast(sampleMaskLuma(dark, [0, 0, 40, 40])).style).toBe('modules-light');
    expect(autoQrContrast(sampleMaskLuma(light, [0, 0, 40, 40])).style).toBe('modules-dark');
    expect(autoQrContrast(0).opacity).toBeLessThan(1);
  });

  it('renders the same QR at half width without painting its quiet zone', () => {
    const qr = generateQrMatrix(ONLINE_PROOF_PREVIEW, 'M', true);
    const source = { width: 240, height: 240, data: new Uint8Array(240 * 240 * 4) };
    for (let i = 0; i < source.data.length; i += 4) source.data.set([230, 220, 210, 255], i);
    const clamped = fitCameraQrOverlay(240, 240, qr.size, {
      x: 12, y: 14, boxSize: 82, opacity: 1, style: 'frosted-light', eccLevel: 'M', borderless: true,
    });
    expect(clamped.boxSize).toBe(82);
    // Baked borderless QR is always half opacity, whatever the caller asks for.
    for (const opacity of [1, 0.2]) {
      expect(fitCameraQrOverlay(240, 240, qr.size, {
        x: 12, y: 14, boxSize: 82, opacity, style: 'modules-dark', eccLevel: 'M', borderless: true,
      }).opacity).toBe(0.5);
    }
    const { raster } = overlayQrIntoArtwork(source, qr, clamped, false);
    const pixel = (x: number, y: number) => Array.from(raster.data.slice((y * 240 + x) * 4, (y * 240 + x) * 4 + 4));
    expect(pixel(12, 14)).toEqual([230, 220, 210, 255]);
    expect(pixel(19, 21)).toEqual([230, 220, 210, 255]);
    const module = pixel(20, 22);
    // 50% opacity blends with the artwork instead of stamping pure black.
    expect(module[0]).toBeGreaterThan(60);
    expect(module[0]).toBeLessThan(160);
    expect(module[3]).toBe(255);
  });
  it('retains the original proof format and fits new links into 37 modules at Q', async () => {
    const key = parseOnlineProofUrl('https://www.certified-handmade.com/p/#1BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc')!;
    expect(await onlineProofLookup(key)).toBe('68538724fc916ecb1346584b6ff3eb47ca645186e3524ab511e500272552ecf1');
    expect(await openOnlineProof('AwMDAwMDAwMDAwMDJPygkiyFgpWrO5Vtq_4_0WuMBw', key)).toEqual(Uint8Array.of(1, 2, 3));
    const sealed = await sealOnlineProof(Uint8Array.of(1));
    expect(generateQrMatrix(sealed.url, 'Q', true).size).toBe(37);
    expect(generateQrMatrix(sealed.url, 'Q', true).size).toBe(generateQrMatrix(ONLINE_PROOF_PREVIEW, 'Q', true).size);
    expect(parseOnlineProofUrl(`https://www.certified-handmade.com/p/#2${'9'.repeat(39)}`)).toBeNull();
  });
  it('uses a solid, quiet four-pixel module grid for minimum overlays', () => {
    const options = { x: 200, y: 180, boxSize: 96, opacity: 0.2, style: 'modules-light', eccLevel: 'M' } as const;
    expect(fitCameraQrOverlay(300, 240, 37, options)).toMatchObject({
      x: 120, y: 60, boxSize: 180, opacity: 1, style: 'frosted-light', quietZoneModules: 4,
    });
    expect(() => fitCameraQrOverlay(300, 120, 37, options)).toThrow(/outer frame/i);
  });
  it('requires matching read-back from two distinct relays before returning a URL', async () => {
    const relays = ['wss://one.example', 'wss://two.example'];
    const stored = new Map<string, NostrEvent>();
    let readable = false;
    class Socket {
      static OPEN = 1;
      readyState = 1;
      onopen?: () => void;
      onmessage?: (msg: { data: string }) => void;
      constructor(readonly url: string) { queueMicrotask(() => this.onopen?.()); }
      close() {}
      send(data: string) {
        const [type, value, filter] = JSON.parse(data);
        const reply = (frame: unknown[]) => queueMicrotask(() => this.onmessage?.({ data: JSON.stringify(frame) }));
        if (type === 'EVENT') {
          stored.set(this.url, value);
          reply(['OK', value.id, true, '']);
        } else if (type === 'REQ') {
          const event = stored.get(this.url);
          if (event && (readable || this.url === relays[0]) && filter['#d']?.includes(event.tags[0][1])) {
            reply(['EVENT', value, event]);
          }
          reply(['EOSE', value]);
        }
      }
    }
    vi.stubGlobal('WebSocket', Socket);
    try {
      const proof = Uint8Array.of(10, 20, 30);
      await expect(publishOnlineProof(proof, relays)).rejects.toThrow(/two relays/);
      readable = true;
      const url = await publishOnlineProof(proof, relays);
      expect(stored.get(relays[0])?.content).not.toBe('ChQe');
      expect(await fetchOnlineProof(url, relays)).toEqual(proof);
      stored.delete(relays[0]);
      expect(await fetchOnlineProof(url, relays)).toEqual(proof);
      stored.clear();
      await expect(fetchOnlineProof(url, relays)).rejects.toThrow(/unavailable/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('round trips with the fragment key, rejecting a different key', async () => {
    const proof = Uint8Array.of(1, 2, 3);
    const sealed = await sealOnlineProof(proof);
    const other = await sealOnlineProof(proof);
    const key = parseOnlineProofUrl(sealed.url)!;
    expect(new URL(sealed.url).pathname).toBe('/p/');
    expect(new URL(sealed.url).hash).toHaveLength(41);
    expect(await openOnlineProof(sealed.content, key)).toEqual(proof);
    expect(other.lookup).not.toBe(sealed.lookup);
    await expect(openOnlineProof(sealed.content, parseOnlineProofUrl(other.url)!)).rejects.toThrow();
  });

  it('builds the canonical URL for 16-byte and legacy 32-byte keys', () => {
    const key16 = Uint8Array.from({ length: 16 }, (_, i) => (i * 11 + 3) & 0xff);
    const url16 = buildOnlineProofUrlFromKey(key16);
    expect(url16).toMatch(/^https:\/\/www\.certified-handmade\.com\/p\/#2[0-9]{39}$/);
    expect(Array.from(parseOnlineProofUrl(url16)!)).toEqual(Array.from(key16));

    const key32 = Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 1) & 0xff);
    const url32 = buildOnlineProofUrlFromKey(key32);
    expect(url32).toMatch(/^https:\/\/www\.certified-handmade\.com\/p\/#1[A-Za-z0-9_-]{43}$/);
    expect(Array.from(parseOnlineProofUrl(url32)!)).toEqual(Array.from(key32));

    expect(() => buildOnlineProofUrlFromKey(new Uint8Array(15))).toThrow(/16 or 32 bytes/);
  });

  it('rejects missing, unknown-version and foreign fragments', () => {
    expect(parseOnlineProofUrl('https://www.certified-handmade.com/p/')).toBeNull();
    expect(parseOnlineProofUrl(`https://www.certified-handmade.com/p/#2${'A'.repeat(43)}`)).toBeNull();
    expect(parseOnlineProofUrl(`https://example.com/p/#1${'A'.repeat(43)}`)).toBeNull();
  });
});
