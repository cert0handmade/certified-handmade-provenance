// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearPwaAssetCaches,
  resetPwaAndReload,
} from '../../src/core/pwa';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
});

describe('PWA update reset', () => {
  it('deletes Cache Storage entries without touching IndexedDB or localStorage', async () => {
    const deleteCache = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('caches', {
      keys: vi.fn().mockResolvedValue(['workbox-precache-v2', 'chm-share-target-v1']),
      delete: deleteCache,
    });
    const deleteDatabase = vi.fn();
    vi.stubGlobal('indexedDB', { deleteDatabase });
    const clearLocal = vi.spyOn(Storage.prototype, 'clear');

    await expect(clearPwaAssetCaches()).resolves.toEqual([
      'workbox-precache-v2',
      'chm-share-target-v1',
    ]);
    expect(deleteCache).toHaveBeenCalledWith('workbox-precache-v2');
    expect(deleteCache).toHaveBeenCalledWith('chm-share-target-v1');
    expect(deleteDatabase).not.toHaveBeenCalled();
    expect(clearLocal).not.toHaveBeenCalled();
  });

  it('unregisters service workers and reloads without clearing GalleryDeck storage', async () => {
    const deleteCache = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('caches', {
      keys: vi.fn().mockResolvedValue(['workbox-precache-v2']),
      delete: deleteCache,
    });
    const unregister = vi.fn().mockResolvedValue(true);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistrations: vi.fn().mockResolvedValue([{ unregister }]) },
    });
    const deleteDatabase = vi.fn();
    vi.stubGlobal('indexedDB', { deleteDatabase });
    const clearLocal = vi.spyOn(Storage.prototype, 'clear');
    const reload = vi.fn();

    await resetPwaAndReload({ reload });

    expect(deleteCache).toHaveBeenCalledTimes(1);
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(deleteDatabase).not.toHaveBeenCalled();
    expect(clearLocal).not.toHaveBeenCalled();
  });
});
