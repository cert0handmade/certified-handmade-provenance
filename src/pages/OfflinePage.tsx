import { HardDriveDownload, KeyRound, ShieldCheck, WifiOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SelfHostingSection } from '../components/SelfHostingSection';
import { useI18n } from '../i18n/context';

export function OfflinePage() {
  const { locale } = useI18n();
  const isJa = locale === 'ja';

  return (
    <div className="space-y-8 min-w-0">
      <header className="space-y-2 border-b ga-border pb-5 min-w-0">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--ga-accent)]">
          <HardDriveDownload className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Web/PWA · Offline-capable · Source-only</span>
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold ga-text break-words">
          {isJa ? 'オフライン利用とセルフホスト' : 'Offline Use & Self-Hosting'}
        </h1>
        <p className="text-sm sm:text-base ga-text-secondary break-words">
          {isJa
            ? '公式配布は Web/PWA のみです。PWA をインストールすると初回読み込み後はオフラインで署名・検証できます。専用サーバーが必要な場合は、ソースからビルドしてご自身のインフラへ配備してください。'
            : 'Official distribution is Web/PWA only. Install the PWA and signing and verification keep working offline after the first load. If you need a private deployment, build from source and host it on your own infrastructure.'}
        </p>
      </header>

      <section className="ga-card rounded-2xl p-5 space-y-4" data-testid="offline-pwa-section">
        <h2 className="text-base sm:text-lg font-medium ga-text flex items-center gap-2">
          <WifiOff className="h-4 w-4 text-[var(--ga-accent)] shrink-0" aria-hidden="true" />
          <span>{isJa ? 'PWA のオフライン機能' : 'Offline PWA capabilities'}</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="ga-surface-subtle rounded-xl p-4 space-y-1.5">
            <h3 className="text-sm font-medium ga-text">{isJa ? '初回読み込み後' : 'After first load'}</h3>
            <p className="text-xs ga-text-secondary leading-relaxed">
              {isJa
                ? 'Service Worker が JS・CSS・HTML・アイコンをキャッシュし、署名・検証・既存証明の確認をオフラインで実行できます。'
                : 'The Service Worker caches JS, CSS, HTML and icons, so signing, verification and existing certificate checks work offline.'}
            </p>
          </div>
          <div className="ga-surface-subtle rounded-xl p-4 space-y-1.5">
            <h3 className="text-sm font-medium ga-text">{isJa ? 'ネットワークが必要な操作' : 'Network required'}</h3>
            <p className="text-xs ga-text-secondary leading-relaxed">
              {isJa
                ? '新しい QR の発行と Nostr 証明の検索にはネットワーク接続が必要です。既存の署名済み証拠のローカル検証は不要です。'
                : 'New QR issuance and Nostr proof lookup require network access. Local verification of existing signed proofs does not.'}
            </p>
          </div>
          <div className="ga-surface-subtle rounded-xl p-4 space-y-1.5">
            <h3 className="text-sm font-medium ga-text">{isJa ? 'データの引き継ぎ' : 'Keeping your data'}</h3>
            <p className="text-xs ga-text-secondary leading-relaxed">
              {isJa
                ? 'ブラウザ保存領域はオリジン単位です。移行前に .chkey.json と .chmvault.json の暗号化バックアップを書き出してください。'
                : 'Browser storage is origin-isolated. Export encrypted .chkey.json and .chmvault.json backups before moving origins.'}
            </p>
          </div>
        </div>
      </section>

      <div id="self-hosting">
        <SelfHostingSection variant="docs" />
      </div>

      <section className="ga-card rounded-2xl p-5 space-y-3">
        <h2 className="text-base sm:text-lg font-medium ga-text flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[var(--ga-accent)] shrink-0" aria-hidden="true" />
          <span>{isJa ? '検証とバックアップ' : 'Verification and backups'}</span>
        </h2>
        <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed">
          {isJa
            ? '既存の署名済み PNG・/p/ 証明 URL・暗号化バックアップはそのまま検証できます。プロトコルや署名の仕様は変更していません。'
            : 'Existing signed PNGs, /p/ proof URLs and encrypted backups keep verifying. Protocol and signature behaviour is unchanged.'}
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            to="/keys"
            className="ga-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium min-h-[40px]"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isJa ? 'マイ鍵管理でバックアップ (.chkey.json) を作成' : 'Back up keys (.chkey.json) in My Keys'}</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
