import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  Database,
  Download,
  HardDrive,
  KeyRound,
  Lock,
  RefreshCw,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { useAppPreferences } from '../../components/useAppPreferences';
import { getCustomNostrProofRelays, setCustomNostrProofRelays } from '../../core/nostr/proofRelay';
import { useI18n } from '../../i18n/context';
import { GoogleDriveRiskConsentModal } from './GoogleDriveRiskConsentModal';
import { useGalleryStorage } from './useGalleryStorage';

/**
 * The single storage surface for both the proof vault and the GalleryDeck
 * library. GalleryDeck used to open this as its own modal while /vault showed a
 * second storage UI; the header button now navigates here instead.
 */
export function GalleryStoragePanel() {
  const { t, locale } = useI18n();
  const { isAdvanced } = useAppPreferences();
  const gd = t.galleryDeck;
  const isJa = locale === 'ja';
  const storage = useGalleryStorage();
  const archiveInputRef = useRef<HTMLInputElement | null>(null);

  const [driveResetStep, setDriveResetStep] = useState<0 | 1 | 2>(0);
  const [resettingDrive, setResettingDrive] = useState(false);
  const [drivePassphrase, setDrivePassphrase] = useState('');
  const [driveCryptoBusy, setDriveCryptoBusy] = useState<'upload' | 'restore' | null>(null);
  const [driveCryptoError, setDriveCryptoError] = useState<string | null>(null);
  const [customRelaysInput, setCustomRelaysInput] = useState<string>(() =>
    getCustomNostrProofRelays().join('\n'),
  );
  const [customRelaysSaved, setCustomRelaysSaved] = useState(false);

  const { itemCount, tierStatuses, driveConnected, syncing } = storage;

  const handleConfirmResetDrive = async () => {
    setResettingDrive(true);
    try {
      await storage.resetDriveSync();
      setDriveResetStep(0);
    } finally {
      setResettingDrive(false);
    }
  };

  return (
    <section
      id="gallery-storage"
      data-testid="gallery-storage-panel"
      aria-labelledby="gallery-storage-heading"
      className="min-w-0 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="gallery-storage-heading" className="text-lg font-bold ga-text">
            {gd.syncModalTitle}
          </h2>
          <p className="text-xs ga-text-secondary mt-0.5">{gd.syncModalSubtitle}</p>
        </div>
        <span className="rounded-full border ga-border-strong ga-surface-subtle px-2.5 py-1 text-xs ga-text-secondary">
          {itemCount} {gd.itemsCached}
        </span>
      </div>

      <div className="space-y-3">
        {/* Tier 1: IndexedDB */}
        <div className="rounded-xl border ga-border ga-card-solid p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Database className="h-5 w-5 shrink-0 ga-text-accent" />
              <div className="min-w-0">
                <p className="text-sm font-semibold ga-text">{gd.tierIndexedDb}</p>
                <p className="text-xs ga-text-secondary">
                  {itemCount} {gd.itemsCached}
                </p>
              </div>
            </div>
            <span className="rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-0.5 text-xs text-emerald-700 dark:text-emerald-300">
              {tierStatuses.indexeddb.state}
            </span>
          </div>
        </div>

        {/* Tier 2: Google Drive Encrypted Full Sync */}
        <div className="rounded-xl border ga-border-strong ga-card-solid p-3.5 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <Cloud className="mt-0.5 h-5 w-5 shrink-0 ga-text-accent" />
              <div className="min-w-0">
                <p className="text-sm font-semibold ga-text">
                  {isJa
                    ? 'Google Drive 暗号化フル同期（イラスト＋証明一括）'
                    : 'Google Drive Encrypted Full Sync'}
                </p>
                <p className="text-xs ga-text-secondary">
                  {isJa
                    ? 'イラストデータ・サムネイル・来歴証明をすべて端末内で AES-256-GCM 暗号化して保存します。復号すれば Web 版でもセルフホスト版でも利用できます。'
                    : 'Encrypts all artwork images, thumbnails, and provenance metadata locally with AES-256-GCM before saving to Google Drive. Decrypt in the web app or a self-hosted deployment.'}
                </p>
              </div>
            </div>
            <div className="flex w-full shrink-0 items-center justify-end gap-2 sm:w-auto">
              {!driveConnected && (
                <button
                  type="button"
                  disabled={syncing || resettingDrive || driveCryptoBusy !== null}
                  onClick={() => void storage.requestConnectDrive()}
                  data-testid="gallerydeck-connect-drive-btn"
                  className="ga-btn-primary rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-40"
                >
                  {gd.connectDrive}
                </button>
              )}
              {driveConnected && driveResetStep === 0 && (
                <button
                  type="button"
                  disabled={syncing || resettingDrive || driveCryptoBusy !== null}
                  onClick={() => setDriveResetStep(1)}
                  data-testid="gallerydeck-reset-drive-btn"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-rose-400/40 bg-rose-500/15 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-500/25 disabled:opacity-40 dark:text-rose-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{isJa ? '同期設定を削除' : 'Remove Sync'}</span>
                </button>
              )}
            </div>
          </div>

          {!driveConnected && (
            <p className="text-[11px] leading-relaxed ga-text-secondary">
              {isJa
                ? '※ Google の認証はこのページを開いている間だけ有効です（再読み込み後はもう一度接続してください）。'
                : 'Sign-in lasts only while this page stays open; reconnect after a reload.'}
            </p>
          )}

          {driveConnected && (
            <div className="rounded-xl border ga-border bg-[var(--ga-surface-subtle)] p-3 space-y-2.5">
              <label className="block space-y-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium ga-text-accent">
                  <KeyRound className="h-3.5 w-3.5" />
                  {isJa
                    ? '暗号化 / 復号パスフレーズ（8文字以上）'
                    : 'Encryption / Decryption Passphrase (8+ chars)'}
                </span>
                <input
                  type="password"
                  value={drivePassphrase}
                  onChange={(e) => {
                    setDrivePassphrase(e.target.value);
                    setDriveCryptoError(null);
                  }}
                  placeholder={isJa ? 'パスフレーズを入力…' : 'Enter passphrase…'}
                  data-testid="gallerydeck-drive-passphrase-input"
                  className="w-full rounded-lg border ga-border bg-[var(--ga-surface)] px-3 py-2 text-xs ga-text placeholder:opacity-60 focus:outline-none"
                />
              </label>

              {driveCryptoError && <p className="text-xs text-rose-600 dark:text-rose-300">{driveCryptoError}</p>}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={syncing || resettingDrive || driveCryptoBusy !== null}
                  data-testid="gallerydeck-drive-encrypt-upload-btn"
                  onClick={async () => {
                    if (drivePassphrase.trim().length < 8) {
                      setDriveCryptoError(
                        isJa
                          ? 'パスフレーズは8文字以上で入力してください。'
                          : 'Passphrase must be at least 8 characters.',
                      );
                      return;
                    }
                    setDriveCryptoError(null);
                    setDriveCryptoBusy('upload');
                    try {
                      await storage.uploadEncryptedDrive(drivePassphrase);
                    } catch (err) {
                      setDriveCryptoError(err instanceof Error ? err.message : String(err));
                    } finally {
                      setDriveCryptoBusy(null);
                    }
                  }}
                  className="ga-btn-primary inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>
                    {driveCryptoBusy === 'upload'
                      ? isJa
                        ? '暗号化して保存中…'
                        : 'Encrypting & Uploading…'
                      : isJa
                        ? 'すべて暗号化して Drive に保存'
                        : 'Encrypt All & Save to Drive'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={syncing || resettingDrive || driveCryptoBusy !== null}
                  data-testid="gallerydeck-drive-decrypt-restore-btn"
                  onClick={async () => {
                    if (drivePassphrase.trim().length < 8) {
                      setDriveCryptoError(
                        isJa
                          ? '復号パスフレーズ（8文字以上）を入力してください。'
                          : 'Enter your passphrase (8+ chars) to decrypt.',
                      );
                      return;
                    }
                    setDriveCryptoError(null);
                    setDriveCryptoBusy('restore');
                    try {
                      await storage.restoreEncryptedDrive(drivePassphrase);
                      setCustomRelaysInput(getCustomNostrProofRelays().join('\n'));
                      setCustomRelaysSaved(false);
                    } catch (err) {
                      setDriveCryptoError(err instanceof Error ? err.message : String(err));
                    } finally {
                      setDriveCryptoBusy(null);
                    }
                  }}
                  className="ga-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium disabled:opacity-50"
                >
                  <Unlock className="h-3.5 w-3.5 ga-text-accent" />
                  <span>
                    {driveCryptoBusy === 'restore'
                      ? isJa
                        ? '復号して復元中…'
                        : 'Decrypting & Restoring…'
                      : isJa
                        ? 'Drive から復号して復元'
                        : 'Decrypt & Restore from Drive'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {driveResetStep === 1 && (
            <div
              data-testid="gallerydeck-reset-drive-confirm-1"
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2.5"
            >
              <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <p className="font-medium">
                  {isJa
                    ? 'Google Drive の同期設定を削除しますか？'
                    : 'Remove Google Drive sync settings?'}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDriveResetStep(0)}
                  className="ga-btn-secondary rounded-lg px-3 py-1.5 text-xs cursor-pointer"
                >
                  {isJa ? 'キャンセル' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => setDriveResetStep(2)}
                  data-testid="gallerydeck-reset-drive-next-btn"
                  className="cursor-pointer rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  {isJa ? '削除する' : 'Continue'}
                </button>
              </div>
            </div>
          )}

          {driveResetStep === 2 && (
            <div
              data-testid="gallerydeck-reset-drive-confirm-2"
              className="rounded-xl border border-rose-500/50 bg-rose-500/15 p-3 space-y-2.5"
            >
              <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                <p className="font-semibold">
                  {isJa
                    ? '本当に削除しますか？Google Drive との連携トークンと同期設定が完全にリセットされます。'
                    : 'Are you really sure? This will revoke the Google Drive token and reset all sync settings.'}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={resettingDrive}
                  onClick={() => setDriveResetStep(0)}
                  className="ga-btn-secondary rounded-lg px-3 py-1.5 text-xs cursor-pointer"
                >
                  {isJa ? 'キャンセル' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={resettingDrive}
                  onClick={() => void handleConfirmResetDrive()}
                  data-testid="gallerydeck-reset-drive-final-btn"
                  className="cursor-pointer rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  {resettingDrive
                    ? isJa
                      ? '削除中…'
                      : 'Removing…'
                    : isJa
                      ? '本当に削除する'
                      : 'Yes, Remove Permanently'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Optional custom / paid Nostr relays */}
        <div className="rounded-xl border ga-border ga-card-solid p-3.5 space-y-2.5">
          <div>
            <p className="text-sm font-semibold ga-text">
              {isJa
                ? 'カスタム Nostr リレー（任意・有料リレー対応）'
                : 'Custom Nostr Relays (Optional / Paid Relay Support)'}
            </p>
            <p className="text-xs ga-text-secondary">
              {isJa
                ? '有料 Nostr リレーや自前リレーをお持ちの場合、wss:// URL を入力すると無料リレーより優先して超小型 QR の保存・取得に使います。'
                : 'Add your paid or self-hosted wss:// Nostr relay URLs (one per line) to prioritize them alongside free public relays.'}
            </p>
          </div>
          <textarea
            rows={2}
            value={customRelaysInput}
            onChange={(e) => {
              setCustomRelaysInput(e.target.value);
              setCustomRelaysSaved(false);
            }}
            placeholder="wss://your-paid-relay.example.com"
            data-testid="gallerydeck-custom-nostr-relays-input"
            className="w-full rounded-lg border ga-border bg-[var(--ga-surface)] px-3 py-2 font-mono text-xs ga-text placeholder:opacity-60 focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-emerald-700 dark:text-emerald-300">
              {customRelaysSaved ? (isJa ? '✓ 保存しました' : '✓ Saved') : ''}
            </span>
            <button
              type="button"
              data-testid="gallerydeck-save-nostr-relays-btn"
              onClick={() => {
                const urls = customRelaysInput
                  .split(/[\n,]+/)
                  .map((value) => value.trim())
                  .filter(Boolean);
                const saved = setCustomNostrProofRelays(urls);
                setCustomRelaysInput(saved.join('\n'));
                setCustomRelaysSaved(true);
              }}
              className="ga-btn-secondary cursor-pointer rounded-xl px-3 py-1.5 text-xs font-medium"
            >
              {isJa ? 'リレー設定を保存' : 'Save Relays'}
            </button>
          </div>
        </div>

        {/* Portable .chdeck archive fallback (Advanced Mode only) */}
        {isAdvanced && (
          <div className="rounded-xl border ga-border ga-card-solid p-3.5 space-y-3">
            <div className="flex items-center gap-3">
              <HardDrive className="h-5 w-5 shrink-0 text-amber-500" />
              <div>
                <p className="text-sm font-semibold ga-text">{gd.archiveTitle}</p>
                <p className="text-xs ga-text-secondary">{gd.archiveDesc}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void storage.exportArchive()}
                data-testid="gallerydeck-export-archive-btn"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-3 py-2 text-xs font-medium text-cyan-800 hover:bg-cyan-500/30 dark:text-cyan-200"
              >
                <Download className="h-3.5 w-3.5" />
                {gd.exportArchive}
              </button>
              <button
                type="button"
                onClick={() => archiveInputRef.current?.click()}
                data-testid="gallerydeck-import-archive-btn"
                className="ga-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium"
              >
                <Upload className="h-3.5 w-3.5" />
                {gd.importArchive}
              </button>
              <input
                ref={archiveInputRef}
                type="file"
                accept=".chdeck,.json,application/json"
                data-testid="gallerydeck-archive-file-input"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void storage.importArchive(file);
                    e.target.value = '';
                  }
                }}
              />
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t ga-border pt-3">
        <p
          data-testid="gallery-storage-status"
          className="text-[11px] ga-text-secondary"
          role="status"
          aria-live="polite"
        >
          {storage.toast ?? ''}
        </p>
        <button
          type="button"
          disabled={syncing || resettingDrive}
          onClick={() => void storage.syncAll()}
          data-testid="gallerydeck-sync-all-btn"
          className="ga-btn-primary inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? gd.syncing : gd.syncAllTiers}
        </button>
      </div>

      <GoogleDriveRiskConsentModal
        open={storage.riskConsentOpen}
        onCancel={storage.cancelDriveRiskConsent}
        onConfirmConsent={storage.confirmDriveRiskConsent}
      />
    </section>
  );
}