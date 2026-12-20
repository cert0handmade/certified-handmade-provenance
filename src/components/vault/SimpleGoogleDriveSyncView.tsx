import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Cloud, LogOut, RefreshCw, X } from 'lucide-react';
import {
  getLocalCollectSummary,
  syncCollectWithGoogleDrive,
  type LocalCollectSummary,
} from '../../core/collect/driveSync';
import {
  checkGoogleDriveEnvironmentSupport,
  defaultGoogleDriveProvider,
} from '../../core/google';
import type { GoogleAuthSessionState } from '../../core/google/gisAuth';
import { useI18n } from '../../i18n/context';

export function SimpleGoogleDriveSyncView() {
  const { locale } = useI18n();
  const ja = locale === 'ja';
  const envSupport = checkGoogleDriveEnvironmentSupport();

  const [authState, setAuthState] = useState<GoogleAuthSessionState>(() =>
    defaultGoogleDriveProvider.getAuthManager().getState(),
  );
  const [summary, setSummary] = useState<LocalCollectSummary | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsub = defaultGoogleDriveProvider.getAuthManager().subscribe(() => {
      setAuthState(defaultGoogleDriveProvider.getAuthManager().getState());
    });
    return unsub;
  }, []);

  useEffect(() => {
    let active = true;
    void getLocalCollectSummary()
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch(() => {
        // ignore if IndexedDB is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleConfirmSync = useCallback(async () => {
    setModalOpen(false);
    setAgreed(false);
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      if (!defaultGoogleDriveProvider.getAuthManager().getState().connected) {
        await defaultGoogleDriveProvider.connectAccount('select_account');
      }
      const res = await syncCollectWithGoogleDrive();
      const kb = (res.byteSize / 1024).toFixed(1);
      setSummary({ count: res.totalCount, estimatedBytes: res.byteSize });
      setStatusMsg(
        ja
          ? `Google Drive と同期しました（合計 ${res.totalCount}件 · ${kb} KB / Driveから ${res.addedFromDrive}件追加）。`
          : `Synced with Google Drive (${res.totalCount} items · ${kb} KB, ${res.addedFromDrive} added from Drive).`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : ja
            ? 'Google Drive との同期に失敗しました。'
            : 'Failed to sync with Google Drive.',
      );
    } finally {
      setBusy(false);
    }
  }, [ja]);

  const handleDisconnect = useCallback(async () => {
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await defaultGoogleDriveProvider.disconnect({ revokeAuthorization: false });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : ja
            ? '切断に失敗しました。'
            : 'Failed to disconnect.',
      );
    } finally {
      setBusy(false);
    }
  }, [ja]);

  return (
    <div
      data-testid="simple-drive-sync-view"
      className="space-y-6 max-w-xl mx-auto w-full min-w-0"
    >
      <header className="space-y-1.5 border-b ga-border pb-4">
        <h1 className="text-lg sm:text-2xl font-semibold ga-text flex items-center gap-2.5">
          <Cloud className="h-5 w-5 sm:h-6 sm:w-6 ga-text-accent shrink-0" aria-hidden="true" />
          <span>{ja ? 'Google Drive 同期' : 'Google Drive Sync'}</span>
        </h1>
        <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed">
          {ja
            ? '保存したブックマーク一覧を数キロバイトの軽量データとして Google Drive に保存し、PC・スマホ・タブレット間で同期します。画像本体はアップロードしません。'
            : 'Saves your Collect bookmarks as a compact few-KB file in Google Drive to sync across PC, phone, and tablet. Images are never uploaded.'}
        </p>
      </header>

      <section className="ga-card-solid rounded-2xl border ga-border-strong p-5 space-y-4">
        {summary && (
          <div className="ga-surface-subtle rounded-xl border ga-border px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="ga-text-secondary">
              {ja ? 'この端末のブックマーク' : 'Bookmarks on this device'}
            </span>
            <span className="font-mono font-semibold ga-text">
              {summary.count} {ja ? '件' : 'items'} · {(summary.estimatedBytes / 1024).toFixed(1)} KB
            </span>
          </div>
        )}

        {authState.connected && (
          <div className="ga-surface-subtle rounded-xl border ga-border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="ga-text-muted">{ja ? '接続中のアカウント' : 'Connected account'}</div>
              <div className="font-semibold ga-text truncate">
                {authState.account?.displayName
                  ? `${authState.account.displayName} (${authState.account.emailAddress ?? authState.account.accountKey})`
                  : authState.account?.emailAddress ?? authState.account?.accountKey}
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDisconnect()}
              className="ga-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs min-h-[36px] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{ja ? '切断' : 'Disconnect'}</span>
            </button>
          </div>
        )}

        {!envSupport.supported ? (
          <div className="ga-status-warning rounded-xl border p-3 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-medium">
                {ja
                  ? 'このオリジンでは Google Drive 同期を利用できません。'
                  : 'Google Drive sync is unavailable on this origin.'}
              </p>
              <p className="text-[11px] opacity-85 mt-0.5">{envSupport.message}</p>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            data-testid="simple-drive-save-btn"
            onClick={() => {
              setAgreed(false);
              setModalOpen(true);
            }}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold px-4 py-3 text-sm min-h-[48px] cursor-pointer disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>
              {ja ? 'Google Drive に保存・同期する' : 'Save & Sync to Google Drive'}
            </span>
          </button>
        )}

        {statusMsg && (
          <p role="status" className="ga-status-success rounded-xl border px-3.5 py-2.5 text-xs">
            {statusMsg}
          </p>
        )}
        {errorMsg && (
          <p role="alert" className="ga-status-error rounded-xl border px-3.5 py-2.5 text-xs">
            {errorMsg}
          </p>
        )}
      </section>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="simple-drive-consent-title"
          data-testid="simple-drive-consent-modal"
        >
          <div className="ga-card-solid rounded-2xl border ga-border-strong max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <h2
                id="simple-drive-consent-title"
                className="text-base font-semibold ga-text flex items-center gap-2"
              >
                <AlertTriangle className="h-5 w-5 text-red-500 shrink-0" aria-hidden="true" />
                <span>{ja ? 'Google Drive に保存しますか？' : 'Save to Google Drive?'}</span>
              </h2>
              <button
                type="button"
                aria-label={ja ? '閉じる' : 'Close'}
                onClick={() => setModalOpen(false)}
                className="ga-text-muted hover:ga-text p-1 rounded-lg cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="ga-status-warning rounded-xl border p-3.5 text-xs leading-relaxed space-y-1.5">
              <p className="font-semibold">
                {ja
                  ? '暗号化されていても、Google アカウントの BAN（停止）リスクはあります。'
                  : 'Even when encrypted, there is still a risk of Google account ban / suspension.'}
              </p>
              <p>
                {ja
                  ? 'Google Drive は外部クラウドサービスであり、自動審査や規約変更等によりアカウントが制限・停止される可能性をゼロにすることはできません。リスクを理解したうえで保存・同期を行ってください。'
                  : 'Google Drive is a third-party cloud service; automated policy checks or terms changes can still result in account restrictions or suspension. Proceed only if you accept this risk.'}
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs ga-text cursor-pointer select-none min-h-[44px]">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                data-testid="simple-drive-consent-checkbox"
                className="mt-0.5 size-4 shrink-0"
              />
              <span>
                {ja
                  ? '上記のリスクを理解し、Google Drive への保存・同期に同意します'
                  : 'I understand the risk and agree to save & sync to Google Drive'}
              </span>
            </label>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="ga-btn-secondary rounded-xl px-4 py-2 text-xs font-medium min-h-[44px] cursor-pointer"
              >
                {ja ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={!agreed}
                data-testid="simple-drive-consent-confirm"
                onClick={() => void handleConfirmSync()}
                className="rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold px-4 py-2 text-xs min-h-[44px] cursor-pointer disabled:opacity-40 transition-colors"
              >
                {ja ? '同意して保存・同期する' : 'I agree — Save & Sync'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
