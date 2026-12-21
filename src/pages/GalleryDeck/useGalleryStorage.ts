import { useCallback, useEffect, useMemo, useState } from 'react';
import { googleAuthManager } from '../../core/google/gisAuth';
import { getCustomNostrProofRelays, setCustomNostrProofRelays } from '../../core/nostr/proofRelay';
import { useI18n } from '../../i18n/context';
import {
  buildEncryptedVaultChunks,
  openEncryptedVaultSession,
  packChunksToVaultBlob,
} from '../../services/galleryCrypto';
import type { VaultBuildInputItem } from '../../services/galleryCrypto';
import {
  GoogleDriveGalleryAdapter,
  IndexedDbGalleryAdapter,
  base64ToBytes,
  bytesToBase64,
  loadInitialCatalog,
  parseChdeckArchive,
  prepareChdeckRestore,
  serializeChdeckArchive,
  syncGalleryAdapters,
} from '../../services/galleryStorage';
import { createEmptyCatalog } from '../../types/gallerydeck';
import type { GalleryArtworkItem, GalleryDeckCatalog, SyncTierStatus } from '../../types/gallerydeck';
import { recoverProofFromImageBytes } from './galleryDeckHelpers';

/**
 * GalleryDeck library storage: the IndexedDB cache, the encrypted Google Drive
 * mirror, custom Nostr relays and the portable `.chdeck` archive.
 *
 * This used to live in the GalleryDeck page behind a "Storage & Sync" modal
 * while `/vault` offered a second, overlapping storage UI. Storage now has one
 * home (`/vault`); this hook owns the gallery side so the page and the vault
 * cannot drift apart again.
 */
export function useGalleryStorage() {
  const { t, locale } = useI18n();
  const gd = t.galleryDeck;
  const isJa = locale === 'ja';

  const [idbAdapter] = useState(() => new IndexedDbGalleryAdapter());
  const [gdriveAdapter] = useState(() => new GoogleDriveGalleryAdapter(googleAuthManager));
  const [catalog, setCatalog] = useState<GalleryDeckCatalog>(() => createEmptyCatalog());
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [driveConnected, setDriveConnected] = useState<boolean>(
    () => googleAuthManager.getState().connected,
  );
  const [riskConsentOpen, setRiskConsentOpen] = useState(false);
  const [riskConsentAccepted, setRiskConsentAccepted] = useState(false);
  const [tierStatuses, setTierStatuses] = useState<
    Record<'indexeddb' | 'filesystem' | 'gdrive', SyncTierStatus>
  >({
    indexeddb: { tier: 'indexeddb', state: 'synced', lastSyncedAt: null },
    filesystem: { tier: 'filesystem', state: 'disconnected', lastSyncedAt: null },
    gdrive: { tier: 'gdrive', state: 'disconnected', lastSyncedAt: null },
  });

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 4000);
  }, []);

  const reload = useCallback(async () => {
    const loaded = await loadInitialCatalog(idbAdapter);
    setCatalog(loaded);
    setCatalogLoaded(true);
    setTierStatuses((prev) => ({
      ...prev,
      indexeddb: { tier: 'indexeddb', state: 'synced', lastSyncedAt: Date.now() },
    }));
    return loaded;
  }, [idbAdapter]);

  useEffect(() => {
    let active = true;
    void loadInitialCatalog(idbAdapter).then((loaded) => {
      if (!active) return;
      setCatalog(loaded);
      setCatalogLoaded(true);
      setTierStatuses((prev) => ({
        ...prev,
        indexeddb: { tier: 'indexeddb', state: 'synced', lastSyncedAt: Date.now() },
      }));
    });
    return () => {
      active = false;
    };
  }, [idbAdapter]);

  // GIS must be fetched before the consent popup is requested, and the popup
  // itself has to open inside the original tap on iOS.
  useEffect(() => {
    if (!riskConsentOpen) return;
    void googleAuthManager.preloadGis();
  }, [riskConsentOpen]);

  const persistCatalog = useCallback(
    async (nextCatalog: GalleryDeckCatalog) => {
      setCatalog(nextCatalog);
      await syncGalleryAdapters(nextCatalog, [idbAdapter]);
    },
    [idbAdapter],
  );

  const handleSyncAll = useCallback(
    async (allowDriveOverride = false) => {
      setSyncing(true);
      try {
        const canUseDrive =
          (riskConsentAccepted || allowDriveOverride) && gdriveAdapter.isAvailable();
        const adapters = [idbAdapter, ...(canUseDrive ? [gdriveAdapter] : [])];
        const result = await syncGalleryAdapters(catalog, adapters);
        setCatalog(result.catalog);
        const now = Date.now();
        setTierStatuses((prev) => ({
          ...prev,
          indexeddb: {
            ...prev.indexeddb,
            state: result.syncedTiers.includes('indexeddb') ? 'synced' : prev.indexeddb.state,
            lastSyncedAt: now,
          },
          gdrive: {
            ...prev.gdrive,
            state: gdriveAdapter.isAvailable()
              ? result.syncedTiers.includes('gdrive')
                ? 'synced'
                : 'error'
              : 'disconnected',
            lastSyncedAt: result.syncedTiers.includes('gdrive') ? now : prev.gdrive.lastSyncedAt,
          },
        }));
        // Never report success when a tier failed; the Drive push is the one
        // that fails most often on flaky mobile networks.
        const failed = result.errors.find((entry) => entry.tier === 'gdrive') ?? result.errors[0];
        showToast(failed ? `${gd.toastSyncFailed}: ${failed.message}` : gd.toastSynced);
      } finally {
        setSyncing(false);
      }
    },
    [catalog, gdriveAdapter, gd.toastSyncFailed, gd.toastSynced, idbAdapter, riskConsentAccepted, showToast],
  );

  const executeConnectDrive = useCallback(async () => {
    if (!googleAuthManager.getState().connected) {
      try {
        void googleAuthManager.preloadGis();
        await googleAuthManager.connectInteractive({ prompt: 'consent' });
      } catch (err) {
        showToast(err instanceof Error ? err.message : gd.toastSyncFailed);
        return;
      }
    }
    setDriveConnected(true);
    await handleSyncAll(true);
  }, [gd.toastSyncFailed, handleSyncAll, showToast]);

  const requestConnectDrive = useCallback(async () => {
    if (!riskConsentAccepted) {
      setRiskConsentOpen(true);
      return;
    }
    await executeConnectDrive();
  }, [executeConnectDrive, riskConsentAccepted]);

  const confirmDriveRiskConsent = useCallback(() => {
    setRiskConsentAccepted(true);
    setRiskConsentOpen(false);
    void executeConnectDrive();
  }, [executeConnectDrive]);

  const resetDriveSync = useCallback(async () => {
    await googleAuthManager.disconnect({ revokeAuthorization: true });
    setDriveConnected(false);
    setRiskConsentAccepted(false);
    setTierStatuses((prev) => ({
      ...prev,
      gdrive: { tier: 'gdrive', state: 'disconnected', lastSyncedAt: null },
    }));
    showToast(isJa ? 'Google Drive の同期設定を削除しました' : 'Google Drive sync settings removed');
  }, [isJa, showToast]);

  const uploadEncryptedDrive = useCallback(
    async (passphrase: string) => {
      const active = catalog.items.filter((item) => !item.deleted);
      const inputs: VaultBuildInputItem[] = [];
      for (const item of active) {
        if (!item.blobRef) continue;
        const stored = await idbAdapter.loadBlob(item.blobRef);
        if (!stored) continue;
        inputs.push({
          item,
          fullBytes: stored.bytes,
          fullMimeType: stored.mimeType || item.mimeType || 'image/png',
        });
      }
      const customNostrRelays = getCustomNostrProofRelays();
      if (inputs.length === 0 && customNostrRelays.length === 0) {
        throw new Error(
          isJa
            ? '暗号化して保存できるイラスト画像やカスタム Nostr リレー設定がローカルにありません。'
            : 'No local artwork images or custom Nostr relay settings found to encrypt and upload.',
        );
      }
      const built = await buildEncryptedVaultChunks({
        vaultName: 'GalleryDeck Drive Sync',
        items: inputs,
        passphrase,
        customNostrRelays,
      });
      const bundleBlob = packChunksToVaultBlob(built.chunks);
      await gdriveAdapter.saveEncryptedBundle(bundleBlob);
      setTierStatuses((prev) => ({
        ...prev,
        gdrive: { tier: 'gdrive', state: 'synced', lastSyncedAt: Date.now() },
      }));
      showToast(
        isJa
          ? customNostrRelays.length > 0
            ? `${inputs.length}件の作品とカスタム Nostr リレー ${customNostrRelays.length}件を暗号化して Google Drive に保存しました`
            : `${inputs.length}件の作品を暗号化して Google Drive に保存しました`
          : customNostrRelays.length > 0
            ? `Encrypted and saved ${inputs.length} artwork(s) and ${customNostrRelays.length} custom Nostr relay(s) to Google Drive`
            : `Encrypted and saved ${inputs.length} artwork(s) to Google Drive`,
      );
    },
    [catalog.items, gdriveAdapter, idbAdapter, isJa, showToast],
  );

  const restoreEncryptedDrive = useCallback(
    async (passphrase: string) => {
      const bundleBlob = await gdriveAdapter.loadEncryptedBundle();
      if (!bundleBlob) {
        throw new Error(
          isJa
            ? 'Google Drive に暗号化データが見つかりませんでした。先に暗号化して保存してください。'
            : 'No encrypted bundle found on Google Drive. Encrypt and save first.',
        );
      }
      const bundleFile = new File([bundleBlob], 'gallerydeck-encrypted-bundle.gdvault', {
        type: 'application/octet-stream',
      });
      const session = await openEncryptedVaultSession({ files: [bundleFile], passphrase });
      try {
        const restoredItems: GalleryArtworkItem[] = [];
        for (const entry of session.manifest.items) {
          const full = await session.decryptFullImage(entry.id);
          URL.revokeObjectURL(full.blobUrl);
          const fullBytes = full.bytes;
          const blobRef = `blob:${entry.id}`;
          await idbAdapter.saveBlob(blobRef, fullBytes, full.mimeType);
          const thumbBlob = session.thumbnailBlobs?.[entry.id];
          let thumbDataUrl = '';
          if (thumbBlob) {
            thumbDataUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
              reader.onerror = () => resolve('');
              reader.readAsDataURL(thumbBlob);
            });
          }
          const existing = catalog.items.find((item) => item.id === entry.id);
          // Legacy `.gdvault` bundles stored only metadata, so a restored item
          // could claim "signed" while carrying no proof. Prefer the manifest
          // proof and recover it from the burned QR for older bundles.
          let proofToken = entry.proofToken ?? existing?.proofToken;
          let proofUrl = entry.proofUrl ?? existing?.proofUrl;
          if (!proofToken && !proofUrl) {
            const recovered = await recoverProofFromImageBytes(
              fullBytes,
              full.mimeType,
              entry.title || 'artwork',
            );
            if (recovered) {
              proofToken = recovered.token;
              proofUrl = recovered.url;
            }
          }
          const declaredStatus = entry.provenanceStatus ?? existing?.provenanceStatus ?? 'unverified';
          const provenanceStatus: GalleryArtworkItem['provenanceStatus'] =
            declaredStatus === 'signed' && !proofToken && !proofUrl ? 'unverified' : declaredStatus;
          restoredItems.push({
            id: entry.id,
            title: entry.title,
            authorName: entry.authorName,
            createdAt: entry.createdAt,
            importedAt: existing?.importedAt ?? entry.createdAt,
            updatedAt: Date.now(),
            width: entry.width,
            height: entry.height,
            mimeType: full.mimeType,
            fileSizeBytes: fullBytes.byteLength,
            thumbnailDataUrl: thumbDataUrl,
            blobRef,
            provenanceStatus,
            qrMode: entry.qrMode ?? existing?.qrMode ?? 'none',
            publicKeyFingerprint: entry.publicKeyFingerprint ?? existing?.publicKeyFingerprint,
            artworkSha256Hex: entry.artworkSha256Hex ?? existing?.artworkSha256Hex,
            licenseId: entry.licenseId ?? existing?.licenseId,
            tags: entry.tags,
            collections: entry.collections,
            description: entry.description ?? existing?.description,
            proofToken,
            proofUrl,
            verifiedAt: entry.verifiedAt ?? existing?.verifiedAt,
            verificationSummary: entry.verificationSummary ?? existing?.verificationSummary,
            qrReadable: entry.qrReadable ?? existing?.qrReadable,
          });
        }
        const byId = new Map(catalog.items.map((item) => [item.id, item]));
        for (const item of restoredItems) byId.set(item.id, item);
        const nextCatalog: GalleryDeckCatalog = {
          ...catalog,
          updatedAt: Date.now(),
          items: Array.from(byId.values()).sort((a, b) => b.importedAt - a.importedAt),
        };
        await persistCatalog(nextCatalog);
        const restoredRelays = Array.isArray(session.manifest.customNostrRelays)
          ? setCustomNostrProofRelays(session.manifest.customNostrRelays)
          : [];
        setTierStatuses((prev) => ({
          ...prev,
          gdrive: { tier: 'gdrive', state: 'synced', lastSyncedAt: Date.now() },
        }));
        showToast(
          isJa
            ? restoredRelays.length > 0
              ? `Google Drive から ${restoredItems.length}件の作品とカスタム Nostr リレー ${restoredRelays.length}件を復号して復元しました`
              : `Google Drive から ${restoredItems.length}件の作品を復号して復元しました`
            : restoredRelays.length > 0
              ? `Decrypted and restored ${restoredItems.length} artwork(s) and ${restoredRelays.length} custom Nostr relay(s) from Google Drive`
              : `Decrypted and restored ${restoredItems.length} artwork(s) from Google Drive`,
        );
        return restoredItems.length;
      } finally {
        session.dispose();
      }
    },
    [catalog, gdriveAdapter, idbAdapter, isJa, persistCatalog, showToast],
  );

  const exportArchive = useCallback(async () => {
    const assets: Record<string, { mimeType: string; base64: string }> = {};
    for (const item of catalog.items) {
      if (item.deleted || !item.blobRef) continue;
      const blob = await idbAdapter.loadBlob(item.blobRef);
      if (blob) {
        assets[item.id] = { mimeType: blob.mimeType, base64: bytesToBase64(blob.bytes) };
      }
    }
    const json = serializeChdeckArchive(catalog, assets);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `gallerydeck-backup-${new Date().toISOString().slice(0, 10)}.chdeck`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(gd.toastExported);
  }, [catalog, gd.toastExported, idbAdapter, showToast]);

  const importArchive = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const { catalog: merged, assets } = prepareChdeckRestore(catalog, parseChdeckArchive(text));
        for (const asset of assets) {
          await idbAdapter.saveBlob(asset.key, base64ToBytes(asset.base64), asset.mimeType);
        }
        await persistCatalog(merged);
        showToast(gd.toastRestored);
      } catch (err) {
        showToast(err instanceof Error ? err.message : gd.toastRestoreFailed);
      }
    },
    [catalog, gd.toastRestoreFailed, gd.toastRestored, idbAdapter, persistCatalog, showToast],
  );

  const itemCount = useMemo(
    () => catalog.items.filter((item) => !item.deleted).length,
    [catalog.items],
  );

  return {
    locale: isJa,
    itemCount,
    catalogLoaded,
    tierStatuses,
    driveConnected,
    syncing,
    toast,
    riskConsentOpen,
    confirmDriveRiskConsent,
    cancelDriveRiskConsent: () => setRiskConsentOpen(false),
    requestConnectDrive,
    resetDriveSync,
    uploadEncryptedDrive,
    restoreEncryptedDrive,
    exportArchive,
    importArchive,
    syncAll: handleSyncAll,
    reload,
  };
}