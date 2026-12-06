import { describe, expect, it } from 'vitest';
import {
  IndexedDbGalleryAdapter,
  mapCreateModeToGalleryQrMode,
  saveSignedArtworkToGalleryDeck,
} from '../../src/services/galleryStorage';

function makeDummyRaster(width = 4, height = 4) {
  return {
    width,
    height,
    rgba: new Uint8ClampedArray(width * height * 4).fill(200),
  };
}

describe('saveSignedArtworkToGalleryDeck', () => {
  it('maps /create modes to GalleryDeck qrMode values', () => {
    expect(mapCreateModeToGalleryQrMode('outer-frame')).toBe('outer-border');
    expect(mapCreateModeToGalleryQrMode('in-image')).toBe('in-image-mask');
    expect(mapCreateModeToGalleryQrMode('hydra')).toBe('hydra');
  });

  it('automatically persists a certified artwork and PNG blob into GalleryDeck catalog', async () => {
    const adapter = new IndexedDbGalleryAdapter();
    const publicKey = new Uint8Array(32).fill(0x11);
    const sha256 = new Uint8Array(32).fill(0xab);
    const proofBytes = new Uint8Array([1, 2, 3, 4, 5, 6]);
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

    const res = await saveSignedArtworkToGalleryDeck({
      pngBytes,
      raster: makeDummyRaster(16, 12),
      proofBytes,
      proofUrl: 'https://www.certified-handmade.com/p/#2testseed',
      mode: 'outer-frame',
      sha256,
      publicKey,
      licenseId: 'ARR',
      title: 'Sunset Sketch',
      description: 'Hand-drawn illustration',
      authorName: 'Atelier Artist',
      tags: ['#handdrawn', 'sketch'],
      qrReadable: true,
      sourceProjectFormat: 'PSD',
      sourceLayerCount: 8,
      sourceCommitmentHash: '0123456789abcdef',
      idbAdapter: adapter,
    });

    expect(res.updatedExisting).toBe(false);
    expect(res.item.title).toBe('Sunset Sketch');
    expect(res.item.authorName).toBe('Atelier Artist');
    expect(res.item.provenanceStatus).toBe('signed');
    expect(res.item.qrMode).toBe('outer-border');
    expect(res.item.tags).toEqual(['handdrawn', 'sketch']);
    expect(res.item.sourceProjectFormat).toBe('PSD');
    expect(res.item.sourceLayerCount).toBe(8);
    expect(res.item.blobRef).toBe(`blob:${res.item.id}:signed`);

    const loadedCatalog = await adapter.loadCatalog();
    expect(loadedCatalog?.items).toHaveLength(1);
    expect(loadedCatalog?.items[0].id).toBe(res.item.id);

    const blob = await adapter.loadBlob(res.item.blobRef!);
    expect(blob).not.toBeNull();
    expect(Array.from(blob!.bytes)).toEqual(Array.from(pngBytes));
  });

  it('updates the existing entry idempotently instead of creating duplicates for the same artwork hash', async () => {
    const adapter = new IndexedDbGalleryAdapter();
    const publicKey = new Uint8Array(32).fill(0x11);
    const sha256 = new Uint8Array(32).fill(0xcd);
    const proofBytes = new Uint8Array([9, 8, 7, 6]);
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

    const first = await saveSignedArtworkToGalleryDeck({
      pngBytes,
      raster: makeDummyRaster(8, 8),
      proofBytes,
      proofUrl: 'https://www.certified-handmade.com/p/#2first',
      mode: 'in-image',
      sha256,
      publicKey,
      title: 'Initial Title',
      idbAdapter: adapter,
    });

    const second = await saveSignedArtworkToGalleryDeck({
      pngBytes,
      raster: makeDummyRaster(8, 8),
      proofBytes,
      proofUrl: 'https://www.certified-handmade.com/p/#2updated',
      mode: 'hydra',
      sha256,
      publicKey,
      title: 'Updated Title',
      idbAdapter: adapter,
    });

    expect(second.updatedExisting).toBe(true);
    expect(second.item.id).toBe(first.item.id);
    expect(second.item.title).toBe('Updated Title');
    expect(second.item.qrMode).toBe('hydra');

    const loadedCatalog = await adapter.loadCatalog();
    expect(loadedCatalog?.items).toHaveLength(1);
  });
});
