import { Link } from 'react-router-dom';
import { Check, Cookie, ExternalLink, KeyRound, ShieldCheck, Trash2, X } from 'lucide-react';
import type { ConsentStatus } from '../core/storage/consent';
import { useI18n } from '../i18n/context';

interface PrivacyPolicyPageProps {
  consentStatus: ConsentStatus;
  onAcceptConsent: () => void;
  onRejectConsent: () => void;
  onResetConsent: () => void;
  onOpenBanner: () => void;
}

export function PrivacyPolicyPage({
  consentStatus,
  onAcceptConsent,
  onRejectConsent,
  onResetConsent,
  onOpenBanner,
}: PrivacyPolicyPageProps) {
  const { t, locale } = useI18n();
  const isJa = locale === 'ja';
  const googlePolicy = t.googleCompliance.privacyPolicyGoogle;

  const statusText =
    consentStatus === 'accepted'
      ? t.consent.statusAccepted
      : consentStatus === 'rejected'
        ? t.consent.statusRejected
        : t.consent.statusUnset;

  const statusBadgeTone =
    consentStatus === 'accepted'
      ? 'ga-status-info'
      : consentStatus === 'rejected'
        ? 'ga-surface-subtle ga-border ga-text-secondary'
        : 'ga-status-warning';

  const inventoryRows = [
    ...t.privacyPolicy.tableRows,
    {
      name: googlePolicy.tableRowName,
      category: googlePolicy.tableRowCategory,
      purpose: googlePolicy.tableRowPurpose,
      retention: googlePolicy.tableRowRetention,
    },
  ];

  return (
    <div className="space-y-8 min-w-0 w-full" data-testid="privacy-policy-page">
      <header className="space-y-2.5 border-b ga-border pb-6 min-w-0">
        <p className="inline-flex items-center gap-2 text-xs font-mono ga-text-accent">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.privacyPolicy.lastUpdated}</span>
        </p>
        <p className="text-[11px] ga-text-muted">
          {isJa
            ? '変更履歴 (2026-12-12): 送信されないもの／任意送信されるもの一覧を追加し、QR ローカル生成と任意通信の例外を明確化しました。'
            : 'Change log (2026-12-12): Added unified "Never Sent vs. Optional Outbound Data" inventory and clarified local QR generation.'}
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold ga-text break-words">{t.privacyPolicy.title}</h1>
        <p className="text-sm leading-relaxed max-w-3xl">{isJa
          ? 'コレクションのURL、メモ、証明、受信記録はブラウザー内に平文で保存されます。任意のChrome拡張は送信待ちの情報を端末に保存し、このサイトのコレクション画面へ渡します。画像は初期状態で読み込みません。許可後は画像配信元に直接アクセスし、IP、画像URL、ブラウザー設定に応じてCookie等が伝わります。参照元は送りません。許可は画面を離れると解除されます。暗号化されるのは .chmsave ファイルのみです。'
          : 'Collection URLs, notes, proofs and receipts are stored unencrypted in this browser. The optional Chrome extension queues metadata locally for handoff to the collection page. Images are off by default. Allowing a site contacts the image host directly, exposing your IP, the image URL and possibly cookies depending on browser settings, without a referrer. Permission ends when you leave the gallery. Only .chmsave backups are encrypted.'}</p>
        <p className="text-sm sm:text-base ga-text-secondary leading-relaxed max-w-3xl break-words">
          {t.privacyPolicy.subtitle}
        </p>
        <div className="text-xs ga-text-muted flex flex-wrap items-center gap-2 min-w-0">
          <span>{t.privacyPolicy.gdprRefLabel}</span>
          <a
            href={t.privacyPolicy.gdprRefUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 ga-text-accent underline underline-offset-4 break-all"
          >
            <span>{t.privacyPolicy.gdprRefUrl}</span>
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </header>

      {/* v2 4.10: Unified What Is / Is Not Transmitted Summary */}
      <section
        data-testid="privacy-transmission-summary"
        className="ga-card rounded-2xl p-4 sm:p-5 space-y-3 min-w-0"
      >
        <h2 className="text-base sm:text-lg font-semibold ga-text">
          {isJa ? '送信されないもの / 外部送信されるもの一覧' : 'What Is Never Sent vs. Optional Outbound Data'}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 text-xs sm:text-sm">
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 space-y-1.5">
            <p className="font-semibold text-emerald-700 dark:text-emerald-300">
              {isJa ? '一切送信されないもの（100% 端末内処理）' : 'Never Sent (100% Local)'}
            </p>
            <ul className="list-disc pl-4 space-y-1 ga-text-secondary">
              <li>{isJa ? '原画画像（PNG / JPEG / WebP）' : 'Original artwork images (PNG / JPEG / WebP)'}</li>
              <li>{isJa ? '未暗号化の秘密鍵・パスフレーズ' : 'Unencrypted private keys and passphrases'}</li>
              <li>{isJa ? '作業ファイル（.psd / .clip / .procreate 等）' : 'Working project files (.psd / .clip / .procreate, etc.)'}</li>
              <li>{isJa ? 'ローカル生成される QR 画像（src/core/qr/qrGenerator.ts）' : 'Locally generated QR images (src/core/qr/qrGenerator.ts)'}</li>
            </ul>
          </div>
          <div className="rounded-xl border ga-border ga-surface-subtle p-3.5 space-y-1.5">
            <p className="font-semibold ga-text">
              {isJa ? '任意操作時のみ外部送信されるもの' : 'Sent Only When You Opt In'}
            </p>
            <ul className="list-disc pl-4 space-y-1 ga-text-secondary">
              <li>
                {isJa
                  ? 'Nostr 公開・同期: 任意設定時のみ、証明テキスト・ハッシュ・暗号化フレームを Nostr リレーへ送信'
                  : 'Nostr publish/sync: opt-in only; sends proof text, hashes, or encrypted frames to Nostr relays'}
              </li>
              <li>
                {isJa
                  ? 'Google Drive 同期: 任意連携時のみ、端末内で暗号化済みの保管庫データを自身の appDataFolder へ送信'
                  : 'Google Drive sync: opt-in only; sends client-side encrypted vault data to your appDataFolder'}
              </li>
              <li>
                {isJa
                  ? 'お問い合わせフォーム: 送信時のみ Formspree 経由で入力内容を運営者へ送信'
                  : 'Contact form: only on submission; sends entered fields via Formspree'}
              </li>
              <li>
                {isJa
                  ? 'Nostr への公開（任意）: 「Nostr に公開」を押した場合のみ、作品の SHA-256・TSA 時刻・トークンの SHA-256・発行元ホストを公開リレーへ送信します（原画・秘密鍵・トークン本体は送信しません。署名は NIP-07 拡張が行い、当方に秘密鍵は渡りません）'
                  : 'Nostr publication (optional): only when you press “Publish to Nostr”, the artwork SHA-256, TSA time, token SHA-256, and issuer host are sent to public relays (no artwork, keys, or token bytes; signing happens in your NIP-07 extension)'}
              </li>
              <li>
                {isJa
                  ? '第三者タイムスタンプ（任意）: 「TSA を取得」を押した場合のみ、作品の SHA-256 ハッシュだけを、同一オリジンの /api/tsa（当方の Cloudflare Pages Function。本文は記録しません）を経由して無料 TSA（Sectigo、失敗時は Open TSA）へ送信します。関数が未配置の環境では rfc3161.ai.moda を直接利用します。原画・秘密鍵・ファイル名は送信しません（送信先にはハッシュと接続元 IP が見えます）'
                  : 'Third-party timestamp (optional): only when you press “Get TSA stamp”, the artwork SHA-256 alone is sent through our same-origin /api/tsa (a Cloudflare Pages Function that never logs the body) to a free TSA (Sectigo, falling back to Open TSA). Where the function is not deployed, rfc3161.ai.moda is used directly. No artwork, keys, or file names are sent (the endpoint sees your hash and IP)'}
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className="ga-card rounded-2xl p-4 sm:p-5 space-y-4 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
          <h2 className="text-base sm:text-lg font-medium ga-text flex items-center gap-2 min-w-0">
            <Cookie className="h-5 w-5 ga-text-accent shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{t.privacyPolicy.controlsTitle}</span>
          </h2>
          <span
            data-testid="policy-consent-status"
            className={`inline-flex items-center rounded-lg border px-3 py-1 text-xs font-medium self-start sm:self-auto ${statusBadgeTone}`}
          >
            {t.consent.statusLabel}: {statusText}
          </span>
        </div>

        <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed break-words">
          {t.privacyPolicy.controlsDesc}
        </p>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onAcceptConsent}
            data-testid="policy-accept-btn"
            className="ga-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold min-h-[42px] cursor-pointer"
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.consent.acceptBtn}</span>
          </button>

          <button
            type="button"
            onClick={onRejectConsent}
            data-testid="policy-reject-btn"
            className="ga-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-medium min-h-[42px] cursor-pointer"
          >
            <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.consent.rejectBtn}</span>
          </button>

          <button
            type="button"
            onClick={onOpenBanner}
            className="ga-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-medium min-h-[42px] cursor-pointer"
          >
            <Cookie className="h-4 w-4 ga-text-accent shrink-0" aria-hidden="true" />
            <span>{t.privacyPolicy.reopenBannerBtn}</span>
          </button>

          <button
            type="button"
            onClick={onResetConsent}
            data-testid="policy-reset-btn"
            className="ga-status-error inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs sm:text-sm font-medium min-h-[42px] cursor-pointer"
          >
            <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.privacyPolicy.resetConsentBtn}</span>
          </button>

          <Link
            to="/keys"
            className="ga-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-medium min-h-[42px]"
          >
            <KeyRound className="h-4 w-4 ga-text-accent shrink-0" aria-hidden="true" />
            <span>{t.privacyPolicy.manageKeysBtn}</span>
          </Link>
        </div>
      </section>

      <div className="space-y-4 min-w-0">
        {t.privacyPolicy.sections.map((sec, idx) => (
          <section key={sec.title} className="ga-card rounded-2xl p-4 sm:p-5 space-y-3 min-w-0">
            <h2 className="text-base sm:text-lg font-medium ga-text break-words">{sec.title}</h2>
            <p className="text-sm ga-text-secondary leading-relaxed whitespace-pre-line break-words">
              {sec.body}
            </p>

            {idx === 3 && (
              <div className="overflow-x-auto pt-2 max-w-full">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b ga-border-strong ga-text">
                      <th className="py-2 pr-4 font-semibold">{t.privacyPolicy.tableHeaders.name}</th>
                      <th className="py-2 pr-4 font-semibold">
                        {t.privacyPolicy.tableHeaders.category}
                      </th>
                      <th className="py-2 pr-4 font-semibold">
                        {t.privacyPolicy.tableHeaders.purpose}
                      </th>
                      <th className="py-2 font-semibold">{t.privacyPolicy.tableHeaders.retention}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ga-border)] ga-text-secondary">
                    {inventoryRows.map((row) => (
                      <tr key={row.name}>
                        <td className="py-2.5 pr-4 font-mono text-xs ga-text-accent align-top break-all">
                          {row.name}
                        </td>
                        <td className="py-2.5 pr-4 align-top">{row.category}</td>
                        <td className="py-2.5 pr-4 align-top">{row.purpose}</td>
                        <td className="py-2.5 align-top ga-text-muted">{row.retention}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))}

        <section
          data-testid="privacy-google-drive-section"
          className="ga-card-solid rounded-2xl border ga-border-strong p-4 sm:p-5 space-y-3 min-w-0"
        >
          <h2 className="text-base sm:text-lg font-medium ga-text break-words">
            {googlePolicy.sectionTitle}
          </h2>
          <p className="text-sm ga-text-secondary leading-relaxed whitespace-pre-line break-words">
            {googlePolicy.sectionBody}
          </p>
        </section>
      </div>
    </div>
  );
}
