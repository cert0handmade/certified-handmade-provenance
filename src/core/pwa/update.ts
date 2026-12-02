/**
 * PWA update reset.
 *
 * This deliberately touches ONLY Cache Storage and service-worker
 * registrations. GalleryDeck catalogs, author keys, vault proofs and user
 * preferences live in IndexedDB / localStorage and must survive a site update.
 */
export interface ResetPwaOptions {
  /** Injectable for tests; defaults to a normal page reload. */
  reload?: () => void;
}

export async function clearPwaAssetCaches(): Promise<string[]> {
  if (typeof caches === 'undefined') return [];
  const names = await caches.keys();
  await Promise.all(
    names.map(async (name) => {
      try {
        await caches.delete(name);
      } catch {
        // A cache can be locked by another tab; continue and let the reload
        // fetch fresh hashed assets.
      }
    }),
  );
  return names;
}

export async function unregisterPwaServiceWorkers(): Promise<number> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return 0;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    const results = await Promise.all(
      registrations.map((registration) => registration.unregister().catch(() => false)),
    );
    return results.filter(Boolean).length;
  } catch {
    return 0;
  }
}

/**
 * Clears cached PWA assets and service workers, then reloads so the next visit
 * installs the current deployment from the network. IndexedDB and
 * localStorage are intentionally not touched.
 */
export async function resetPwaAndReload(options: ResetPwaOptions = {}): Promise<void> {
  await clearPwaAssetCaches();
  await unregisterPwaServiceWorkers();
  const reload = options.reload ?? (() => window.location.reload());
  reload();
}
