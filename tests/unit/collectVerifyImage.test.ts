import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyImageWithEmbeddedQr } from '../../src/core/verify/verifier';
import { verifyCollectImage } from '../../src/core/collect/verifyImage';

vi.mock('../../src/core/verify/verifier', () => ({ verifyImageWithEmbeddedQr: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function imageResponse() {
  return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
}

function verification(overrides: Record<string, unknown> = {}) {
  return {
    qrRawText: 'proof',
    qrStrategy: 'qr',
    imageWidth: 10,
    imageHeight: 10,
    sourceFormat: 'browser-raster',
    raster: { width: 10, height: 10, data: new Uint8Array() },
    verification: { signatureStatus: 'valid', integrityStatus: 'matched', ...overrides },
  } as never;
}

describe('automatic embedded CHM verification', () => {
  it('marks only a valid CHM signature with matching artwork as verified', async () => {
    const fetchMock = vi.fn(async () => imageResponse());
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(verifyImageWithEmbeddedQr).mockResolvedValue(verification());

    await expect(verifyCollectImage('https://media.example.org/art-1.png')).resolves.toMatchObject({
      status: 'verified',
      scope: 'embedded-qr-or-hydra',
      method: 'qr',
      integrityStatus: 'matched',
      signatureStatus: 'valid',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://media.example.org/art-1.png',
      expect.objectContaining({ mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' }),
    );
    expect(verifyImageWithEmbeddedQr).toHaveBeenCalledWith(expect.objectContaining({ allowPerceptualDiscovery: false }));
  });

  it('does not mark an invalid signature or mismatched artwork as verified', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => imageResponse()));
    vi.mocked(verifyImageWithEmbeddedQr).mockResolvedValueOnce(verification({ signatureStatus: 'invalid' }));
    await expect(verifyCollectImage('https://media.example.org/art-2.png')).resolves.toMatchObject({ status: 'failed' });

    vi.mocked(verifyImageWithEmbeddedQr).mockResolvedValueOnce(verification({ integrityStatus: 'mismatched' }));
    await expect(verifyCollectImage('https://media.example.org/art-3.png')).resolves.toMatchObject({ status: 'failed' });
  });

  it('leaves images without readable CHM data or with CORS failures unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => imageResponse()));
    vi.mocked(verifyImageWithEmbeddedQr).mockRejectedValueOnce(new Error('No readable Certified Handmade QR code or Hydra Shield watermark found'));
    await expect(verifyCollectImage('https://media.example.org/art-4.png')).resolves.toMatchObject({ status: 'unavailable' });

    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('CORS blocked'); }));
    await expect(verifyCollectImage('https://media.example.org/art-5.png')).resolves.toMatchObject({ status: 'unavailable' });
  });

  it('does not fetch non-image media or invalid URLs', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(verifyCollectImage('https://media.example.org/anim.gif')).resolves.toMatchObject({ status: 'unavailable' });
    await expect(verifyCollectImage('http://media.example.org/art.png')).resolves.toMatchObject({ status: 'unavailable' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shares one verification request for the same image URL', async () => {
    const fetchMock = vi.fn(async () => imageResponse());
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(verifyImageWithEmbeddedQr).mockResolvedValue(verification());
    const url = 'https://media.example.org/cache.png';
    await Promise.all([verifyCollectImage(url), verifyCollectImage(url)]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
