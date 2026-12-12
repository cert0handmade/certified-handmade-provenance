import { Link } from 'react-router-dom';
import { Code2, ExternalLink, History } from 'lucide-react';
import { useI18n } from '../i18n/context';

const GITHUB_CHANGELOG_URL =
  'https://github.com/cert0handmade/certified-handmade-provenance/blob/main/CHANGELOG.md';

export function ChangelogPage() {
  const { t, locale } = useI18n();
  const isJa = locale === 'ja';

  return (
    <div className="space-y-8 min-w-0 w-full" data-testid="changelog-page">
      <header className="space-y-2.5 border-b ga-border pb-6 min-w-0">
        <p className="inline-flex items-center gap-2 text-xs font-mono ga-text-accent">
          <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{isJa ? 'バージョン履歴' : 'Release History'}</span>
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold ga-text break-words">
          {t.a11y.changelogLabel}
        </h1>
        <p className="text-sm sm:text-base ga-text-secondary leading-relaxed max-w-3xl break-words">
          {isJa
            ? 'Certified Handmade の主なアップデート履歴です。このページの URL はそのまま共有できます。'
            : 'Release history of Certified Handmade. This page has a dedicated shareable URL.'}
        </p>
      </header>

      <div className="space-y-4">
        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.6.4 — 2026-12-12</h2>
            <span className="rounded-full border ga-border-strong ga-surface-subtle px-2.5 py-0.5 text-[11px] font-mono ga-text-accent">
              Latest
            </span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '「手描き証明」の表現を見直し、できること／できないこと（AI判定・DRM・法的証明ではない旨）を明確化。'
                : 'Clarified honest boundaries (not AI detection, DRM, or legal copyright proof).'}
            </li>
            <li>
              {isJa
                ? '運営者情報（/about）、利用規約（/terms）、更新履歴専用ページ（/changelog）、/privacy リダイレクトを追加。'
                : 'Added dedicated /about, /terms, /changelog pages and fixed /privacy redirect.'}
            </li>
            <li>
              {isJa
                ? '鍵作成時の 3 ステップバックアップチェックリストと公開鍵 URL 公開導線を追加。'
                : 'Added 3-step key backup checklist and public key URL guidance during key setup.'}
            </li>
            <li>
              {isJa
                ? '検証画面に 3 段階チェック（改ざんなし・署名有効・作者確認）と 1 行要約、C2PA 併用・SNS 再圧縮ガイドを追加。'
                : 'Added 3-stage verification summary with 1-line plain summary, C2PA comparison, and SNS recompression guide.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <h2 className="text-base font-semibold ga-text">v1.6.0 — 2026-12-10</h2>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'Ed25519 署名・SHA-256 ハッシュ・ローカル QR 生成・GalleryDeck・SQLite3 .clip レイヤー検証・オフライン検証 CLI を公開。'
                : 'Initial release with Ed25519 signing, SHA-256 hashing, local QR generation, GalleryDeck, .clip layer inspection, and offline verification CLI.'}
            </li>
          </ul>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
        <a
          href={GITHUB_CHANGELOG_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="ga-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-medium"
        >
          <Code2 className="h-4 w-4" aria-hidden="true" />
          <span>{isJa ? 'GitHub で全履歴（CHANGELOG.md）を見る' : 'View full CHANGELOG.md on GitHub'}</span>
          <ExternalLink className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        </a>
        <Link to="/about" className="ga-btn-secondary rounded-xl px-4 py-2 font-medium">
          {isJa ? '運営者情報 / About' : 'About'}
        </Link>
      </div>
    </div>
  );
}
