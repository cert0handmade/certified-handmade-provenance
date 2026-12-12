import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Code2,
  ExternalLink,
  Heart,
  Info,
  Mail,
  Map,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useI18n } from '../i18n/context';

const GITHUB_REPO_URL = 'https://github.com/cert0handmade/certified-handmade-provenance';
const GITHUB_ISSUES_URL = `${GITHUB_REPO_URL}/issues`;
const GITHUB_SECURITY_URL = `${GITHUB_REPO_URL}/blob/main/SECURITY.md`;
const SPONSOR_URL = 'https://www.yomiplush.dev/sponsor';

export function AboutPage() {
  const { locale } = useI18n();
  const isJa = locale === 'ja';

  return (
    <div className="space-y-8 min-w-0 w-full" data-testid="about-page">
      <header className="space-y-2.5 border-b ga-border pb-6 min-w-0">
        <p className="inline-flex items-center gap-2 text-xs font-mono ga-text-accent">
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{isJa ? '運営者情報・透明性レポート' : 'Operator & Transparency'}</span>
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold ga-text break-words">
          {isJa ? '運営者情報 / About Certified Handmade' : 'About Certified Handmade'}
        </h1>
        <p className="text-sm sm:text-base ga-text-secondary leading-relaxed max-w-3xl break-words">
          {isJa
            ? 'Certified Handmade は、イラストに改ざん検出できる Ed25519 署名と SHA-256 ハッシュを付与し、手描きの来歴を検証できる形で残すための無料・オープンソース（MIT）のローカルファースト PWA です。'
            : 'Certified Handmade is a free, open-source (MIT), local-first PWA for attaching tamper-evident Ed25519 signatures and SHA-256 hashes to digital artwork so handmade provenance stays verifiable.'}
        </p>
      </header>

      {/* Operator & Contact (P0-3) */}
      <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-4 min-w-0">
        <h2 className="text-base sm:text-lg font-semibold ga-text flex items-center gap-2">
          <Mail className="h-5 w-5 ga-text-accent shrink-0" aria-hidden="true" />
          <span>{isJa ? '運営者・連絡先' : 'Operator & Contact'}</span>
        </h2>
        <dl className="grid gap-3 sm:grid-cols-2 text-xs sm:text-sm">
          <div className="rounded-xl border ga-border ga-surface-subtle p-3.5 space-y-1">
            <dt className="text-[11px] font-semibold uppercase tracking-wider ga-text-muted">
              {isJa ? '運営名' : 'Maintainer'}
            </dt>
            <dd className="ga-text font-medium">YomiPlush / Certified Handmade Project (Personal / Independent)</dd>
          </div>
          <div className="rounded-xl border ga-border ga-surface-subtle p-3.5 space-y-1">
            <dt className="text-[11px] font-semibold uppercase tracking-wider ga-text-muted">
              {isJa ? '連絡先窓口' : 'Contact Channels'}
            </dt>
            <dd className="ga-text-secondary space-y-1">
              <p>
                {isJa
                  ? 'フッターの「お問い合わせ」フォーム（返信可能）または GitHub Issues'
                  : 'Footer Contact Form (reply-capable) or GitHub Issues'}
              </p>
            </dd>
          </div>
          <div className="rounded-xl border ga-border ga-surface-subtle p-3.5 space-y-1">
            <dt className="text-[11px] font-semibold uppercase tracking-wider ga-text-muted">
              {isJa ? '対応言語・対応目安' : 'Languages & Response Time'}
            </dt>
            <dd className="ga-text-secondary">
              {isJa
                ? '日本語 / English（個人運営のため通常 3〜7 営業日以内を目安に返信）'
                : 'Japanese / English (typically 3–7 business days; maintained independently)'}
            </dd>
          </div>
          <div className="rounded-xl border ga-border ga-surface-subtle p-3.5 space-y-1">
            <dt className="text-[11px] font-semibold uppercase tracking-wider ga-text-muted">
              {isJa ? 'ソースコード・セキュリティ' : 'Source & Security'}
            </dt>
            <dd className="flex flex-wrap gap-3 pt-0.5">
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 ga-text-accent underline underline-offset-4"
              >
                <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>GitHub</span>
                <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
              </a>
              <a
                href={GITHUB_ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 ga-text-accent underline underline-offset-4"
              >
                <span>Issues</span>
                <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
              </a>
              <a
                href={GITHUB_SECURITY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 ga-text-accent underline underline-offset-4"
              >
                <span>SECURITY.md</span>
                <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
              </a>
            </dd>
          </div>
        </dl>
      </section>

      {/* Local-First & Network Exceptions (P0-2) */}
      <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-4 min-w-0">
        <h2 className="text-base sm:text-lg font-semibold ga-text flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 ga-text-accent shrink-0" aria-hidden="true" />
          <span>
            {isJa
              ? '100% ローカル処理と外部通信の例外一覧'
              : '100% Local Processing & Network Exceptions'}
          </span>
        </h2>
        <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed">
          {isJa
            ? '原画データ・作業ファイル・未暗号化の秘密鍵は一切サーバーへ送信しません。QR コードもブラウザ内でローカル生成されます。以下の任意機能を利用した場合のみ外部通信が発生します。'
            : 'Artwork files, working project files, and unencrypted private keys are never uploaded to any server. QR codes are generated locally in your browser. External network requests occur only for the optional features below:'}
        </p>
        <ul className="space-y-2 text-xs sm:text-sm ga-text-secondary list-disc pl-5">
          <li>
            <strong className="ga-text">
              {isJa ? 'QR コード生成（ローカル・コード根拠あり）:' : 'QR Code Generation (Local, Code-Verifiable):'}
            </strong>{' '}
            {isJa
              ? 'src/core/qr/qrGenerator.ts 内で npm の qrcode ライブラリを用いてブラウザ内ローカル生成（外部 QR API 送信なし）。DevTools の Network タブで通信ゼロを確認できます。「QR 画像生成」と任意の「Nostr 公開・検索」は完全に分離されています。'
              : 'Generated locally in-browser via the npm qrcode package in src/core/qr/qrGenerator.ts (zero external QR API calls; verifiable in browser DevTools Network tab). QR image generation is completely separate from optional Nostr publishing.'}
          </li>
          <li>
            <strong className="ga-text">
              {isJa ? 'Google Drive 同期（任意）:' : 'Google Drive Sync (Optional):'}
            </strong>{' '}
            {isJa
              ? 'オプトイン時のみ、端末内で暗号化済みのバックアップを自身の appDataFolder へ送信。'
              : 'Opt-in only; sends client-side encrypted backups to your own appDataFolder.'}
          </li>
          <li>
            <strong className="ga-text">
              {isJa ? 'Nostr 公開ハッシュ検索・デバイス同期（任意）:' : 'Nostr Public Lookup & Device Sync (Optional):'}
            </strong>{' '}
            {isJa
              ? 'オプトイン時のみ、ハッシュや暗号化同期フレームを Nostr リレーへ送信。'
              : 'Opt-in only; publishes hashes or encrypted sync frames to configured Nostr relays.'}
          </li>
          <li>
            <strong className="ga-text">
              {isJa ? 'お問い合わせフォーム（任意）:' : 'Contact Form (Optional):'}
            </strong>{' '}
            {isJa
              ? '送信時のみ Formspree 経由で入力内容を運営者へ送信。'
              : 'Only when submitted; sends your message via Formspree.'}
          </li>
        </ul>
      </section>

      {/* Security Audit Status & Roadmap (P2-1 / v2 4.8) */}
      <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-3 min-w-0 border border-amber-500/30">
        <h2 className="text-base sm:text-lg font-semibold ga-text flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-amber-500 shrink-0" aria-hidden="true" />
          <span>{isJa ? 'セキュリティ監査の状況（未監査）とロードマップ' : 'Security Audit Status (Unaudited) & Roadmap'}</span>
        </h2>
        <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed">
          {isJa
            ? '本プロジェクトは現在、独立した第三者機関による正式なセキュリティ監査を受けていません（未監査）。ソースコードはすべて公開されており、GitHub Actions（Typecheck / ESLint / Vitest / Playwright E2E / CodeQL / Dependabot / テストベクタ検証）による継続的な品質ゲートを実施しています。'
            : 'This project has NOT yet undergone a formal independent third-party cryptographic security audit. All source code is open and continuously checked via GitHub Actions (Typecheck, ESLint, Vitest, Playwright E2E, CodeQL, Dependabot, and protocol test vectors).'}
        </p>
        <ol className="list-decimal pl-5 space-y-1 text-xs ga-text-secondary">
          <li>{isJa ? '完了: SECURITY.md 整備・CodeQL / Dependabot / テストベクタ自動化' : 'Done: SECURITY.md, CodeQL, Dependabot, and automated protocol test vectors'}</li>
          <li>{isJa ? '進行中: 外部の暗号コードレビュー（無償・有償）の募集と公開' : 'In Progress: Open call for independent cryptographic code review'}</li>
          <li>{isJa ? '予定: スポンサー資金の目標達成後、第三者監査を実施し結果を About / Changelog で公開' : 'Planned: Formal third-party audit once sponsor funding target is reached, with public report'}</li>
        </ol>
      </section>

      {/* Funding & Roadmap Transparency (P2-3) */}
      <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-4 min-w-0">
        <h2 className="text-base sm:text-lg font-semibold ga-text flex items-center gap-2">
          <Map className="h-5 w-5 ga-text-accent shrink-0" aria-hidden="true" />
          <span>{isJa ? 'ロードマップ・資金の使い道・継続性' : 'Roadmap, Funding & Continuity'}</span>
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 text-xs sm:text-sm ga-text-secondary">
          <div className="rounded-xl border ga-border ga-surface-subtle p-4 space-y-2">
            <h3 className="font-semibold ga-text flex items-center gap-1.5">
              <Heart className="h-4 w-4 text-rose-500 shrink-0" aria-hidden="true" />
              <span>{isJa ? 'スポンサー資金の使い道' : 'How Sponsor Funds Are Used'}</span>
            </h3>
            <ul className="list-disc pl-4 space-y-1">
              <li>{isJa ? '将来の第三者セキュリティ監査・暗号レビュー費用' : 'Future third-party security audit & crypto review'}</li>
              <li>{isJa ? 'ドメイン・ホスティング等のインフラ維持費' : 'Domain and hosting infrastructure costs'}</li>
              <li>{isJa ? '継続的なメンテナンス・ドキュメント整備' : 'Ongoing maintenance and documentation'}</li>
            </ul>
            <a
              href={SPONSOR_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 ga-text-accent underline underline-offset-4 pt-1"
            >
              <span>{isJa ? 'スポンサーページを見る' : 'View Sponsor Page'}</span>
              <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
            </a>
          </div>

          <div className="rounded-xl border ga-border ga-surface-subtle p-4 space-y-2">
            <h3 className="font-semibold ga-text flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 ga-text-accent shrink-0" aria-hidden="true" />
              <span>{isJa ? '開発が止まった場合の扱い' : 'Continuity Guarantee'}</span>
            </h3>
            <p className="leading-relaxed">
              {isJa
                ? 'ソースコードは MIT ライセンスで公開されており、中央サーバーに依存しない設計です。万が一開発・運営が停止しても、自己ホスト（Self-Hosting）およびオフライン検証 CLI（tools/chm-verify.mjs）によって署名・検証を永続的に使い続けられます。'
                : 'Licensed under MIT with zero central server dependency. Even if hosted maintenance stops, anyone can self-host the static app and verify proofs indefinitely using the offline CLI (tools/chm-verify.mjs).'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2 text-xs sm:text-sm">
          <Link to="/terms" className="ga-btn-secondary rounded-xl px-4 py-2 font-medium">
            {isJa ? '利用規約を読む' : 'Terms of Service'}
          </Link>
          <Link to="/privacypolicy" className="ga-btn-secondary rounded-xl px-4 py-2 font-medium">
            {isJa ? 'プライバシーポリシー' : 'Privacy Policy'}
          </Link>
          <Link to="/changelog" className="ga-btn-secondary rounded-xl px-4 py-2 font-medium">
            {isJa ? '更新履歴（Changelog）' : 'Changelog'}
          </Link>
        </div>
      </section>
    </div>
  );
}
