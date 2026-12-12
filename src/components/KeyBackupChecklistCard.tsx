import { useState } from 'react';
import { CheckCircle2, Copy, KeyRound, ShieldAlert } from 'lucide-react';
import { useI18n } from '../i18n/context';

interface KeyBackupChecklistCardProps {
  publicKeyHex?: string;
  fingerprint?: string;
}

export function KeyBackupChecklistCard({
  publicKeyHex,
  fingerprint,
}: KeyBackupChecklistCardProps) {
  const { locale } = useI18n();
  const isJa = locale === 'ja';
  const [checks, setChecks] = useState<[boolean, boolean, boolean]>([false, false, false]);
  const [copied, setCopied] = useState(false);

  const toggle = (index: 0 | 1 | 2) => {
    setChecks((prev) => {
      const next: [boolean, boolean, boolean] = [...prev];
      next[index] = !next[index];
      return next;
    });
  };

  const allChecked = checks[0] && checks[1] && checks[2];

  const shareText = publicKeyHex
    ? `Certified Handmade Public Key (Ed25519): ${publicKeyHex}${fingerprint ? ` | Fingerprint: ${fingerprint}` : ''}`
    : fingerprint
      ? `Certified Handmade Key Fingerprint: ${fingerprint}`
      : '';

  const handleCopy = async () => {
    if (!shareText || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const steps: readonly string[] = isJa
    ? [
        '1. 秘密鍵（.chkey.json / .pem / .certhand）を 2 か所以上に保存した',
        '2. パスフレーズを秘密鍵とは別の場所（パスワード管理ツール等）に保管した',
        '3. 公開鍵を自分の SNS / サイト / GitHub プロフィール等に貼った',
      ]
    : [
        '1. Saved my private key backup (.chkey.json / .pem / .certhand) in at least 2 locations',
        '2. Stored my passphrase separately (e.g. password manager)',
        '3. Published my public key on my SNS / website / GitHub profile',
      ];

  return (
    <section
      data-testid="key-backup-checklist"
      className="ga-card rounded-2xl p-4 sm:p-5 space-y-3.5 border border-amber-500/30"
    >
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1 min-w-0">
          <h3 className="text-sm sm:text-base font-semibold ga-text">
            {isJa
              ? '鍵紛失・なりすまし防止 3 ステップチェックリスト'
              : '3-Step Key Backup & Anti-Impersonation Checklist'}
          </h3>
          <p className="text-xs ga-text-secondary leading-relaxed">
            {isJa
              ? '秘密鍵を紛失すると復旧できません。また、公開鍵を自分のプロフィールに載せておくことで、検証者が「作者本人の鍵か」を確認できるようになります。'
              : 'Lost private keys cannot be recovered. Publishing your public key on your profile lets verifiers confirm that a signature belongs to you.'}
          </p>
        </div>
      </div>

      <ul className="space-y-2">
        {steps.map((label, idx) => {
          const i = idx as 0 | 1 | 2;
          return (
            <li key={label}>
              <label className="flex items-start gap-2.5 cursor-pointer rounded-xl border ga-border ga-surface-subtle px-3 py-2.5 text-xs sm:text-sm ga-text">
                <input
                  type="checkbox"
                  checked={checks[i]}
                  onChange={() => toggle(i)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--ga-accent)]"
                />
                <span className={checks[i] ? 'line-through opacity-70' : ''}>{label}</span>
              </label>
            </li>
          );
        })}
      </ul>

      {allChecked && (
        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {isJa
              ? 'バックアップと公開鍵の公開準備が完了しました。'
              : 'Backup and public key publishing checklist complete.'}
          </span>
        </p>
      )}

      {shareText && (
        <div className="rounded-xl border ga-border ga-surface-subtle p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold ga-text">
              <KeyRound className="h-3.5 w-3.5 ga-text-accent" aria-hidden="true" />
              {isJa ? 'SNS / プロフィールに貼る公開鍵テキスト' : 'Public Key Snippet for Your Profile'}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="ga-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{copied ? (isJa ? 'コピー済み' : 'Copied') : isJa ? 'コピー' : 'Copy'}</span>
            </button>
          </div>
          <code className="block text-[11px] font-mono ga-text-secondary break-all select-all">
            {shareText}
          </code>
        </div>
      )}

      {/* 3.3 Key Lifecycle & Leak Response + 3.4 .well-known guidance */}
      <details className="rounded-xl border ga-border ga-surface-subtle p-3 text-xs">
        <summary className="cursor-pointer font-semibold ga-text">
          {isJa
            ? '鍵の失効・ローテーション・漏洩時の対応 / .well-known 公開ガイド'
            : 'Key Revocation, Rotation, Leak Response & .well-known Guide'}
        </summary>
        <div className="mt-2.5 space-y-2.5 ga-text-secondary leading-relaxed">
          <p>
            <strong className="ga-text">
              {isJa ? '鍵の状態（有効 / 旧鍵 / 失効）:' : 'Key States (Active / Rotated / Revoked):'}
            </strong>{' '}
            {isJa
              ? '鍵をローテーションした場合、過去の作品署名は「旧鍵」として有効のまま残ります。秘密鍵が漏洩した場合は、詳細モードの「失効・ローテーション通知」から署名付き失効通知を発行し、SNS・サイトの公開鍵を速やかに差し替えてください。'
              : 'When rotating keys, historical artwork signatures remain valid as rotated keys. If a private key leaks, issue a signed revocation notice in Advanced Keys and immediately replace the public key on your SNS/website.'}
          </p>
          <p>
            <strong className="ga-text">
              {isJa ? '独自ドメインでの公開（/.well-known/）:' : 'Domain Verification (/.well-known/):'}
            </strong>{' '}
            {isJa
              ? '自分のサイトに /.well-known/certified-handmade.json を配置し、公開鍵フィンガープリントと SNS プロフィール URL を併記することで、複数箇所での本人照合が可能になります。'
              : 'Host /.well-known/certified-handmade.json on your domain listing your public key fingerprint and SNS profile URLs so verifiers can cross-check your identity across multiple sources.'}
          </p>
        </div>
      </details>
    </section>
  );
}
