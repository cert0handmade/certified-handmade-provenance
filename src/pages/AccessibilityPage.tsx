import { Link } from 'react-router-dom';
import { Accessibility, CheckCircle2, ExternalLink, Mail, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n/context';

const GITHUB_ISSUES_URL =
  'https://github.com/cert0handmade/certified-handmade-provenance/issues';

/**
 * Accessibility statement (v5 P2).
 *
 * Kept deliberately concrete: which standard, what is verified by automated
 * tests, what is known to be incomplete, and how to report a barrier. Claiming
 * full conformance would be dishonest — the project has automated axe checks
 * and keyboard paths, but no assistive-technology audit.
 */
export function AccessibilityPage() {
  const { locale } = useI18n();
  const isJa = locale === 'ja';

  return (
    <div className="space-y-8 min-w-0 w-full" data-testid="accessibility-page">
      <header className="space-y-2.5 border-b ga-border pb-6 min-w-0">
        <p className="inline-flex items-center gap-2 text-xs font-mono ga-text-accent">
          <Accessibility className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{isJa ? '最終確認日: 2026年12月12日' : 'Last reviewed: December 12, 2026'}</span>
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold ga-text break-words">
          {isJa ? 'アクセシビリティ宣言' : 'Accessibility Statement'}
        </h1>
        <p className="text-sm sm:text-base ga-text-secondary leading-relaxed max-w-3xl break-words">
          {isJa
            ? 'Certified Handmade は、作品の証明が「見る人」に届くことを重視しています。キーボードだけでも、スクリーンリーダーでも、検証の結論にたどり着けることを目標にしています。'
            : 'Certified Handmade is built so that a proof reaches the person checking it. Our goal is that the verdict is reachable with a keyboard alone, and understandable with a screen reader.'}
        </p>
      </header>

      <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-3">
        <h2 className="text-base sm:text-lg font-semibold ga-text">
          {isJa ? '目標としている基準' : 'Target standard'}
        </h2>
        <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed">
          {isJa
            ? 'WCAG 2.2 レベル AA を目標にしています。ただし、後述のとおり「完全に適合している」とまでは確認できていません。'
            : 'We target WCAG 2.2 Level AA. As noted below, we cannot yet claim full conformance.'}
        </p>
      </section>

      <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-3">
        <h2 className="text-base sm:text-lg font-semibold ga-text flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" aria-hidden="true" />
          <span>{isJa ? '実施していること' : 'What is in place'}</span>
        </h2>
        <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm ga-text-secondary leading-relaxed">
          <li>
            {isJa
              ? '主要ページ（/、/create、/verify、/keys、/exchange、/storage、/tutorial）に対して、axe-core による自動監査を CI で毎回実行し、critical / serious の違反が出ないことを確認しています。'
              : 'Every CI run audits the primary pages (/, /create, /verify, /keys, /exchange, /storage, /tutorial) with axe-core and fails on critical or serious violations.'}
          </li>
          <li>
            {isJa
              ? '「メインコンテンツへスキップ」リンク、モーダルのフォーカストラップと Escape / フォーカス復帰、ルート遷移時のフォーカス移動と読み上げ通知を実装しています。'
              : 'A skip-to-content link, modal focus trapping with Escape and focus restoration, and route-change focus plus screen-reader announcements are implemented.'}
          </li>
          <li>
            {isJa
              ? '操作要素は 44px 以上のタップ領域を確保し、色だけに依存しない状態表示（アイコン・文言）を併用しています。'
              : 'Interactive targets keep a 44px touch area, and status is conveyed with text and icons, not colour alone.'}
          </li>
          <li>
            {isJa
              ? '「視差・点滅を減らす」設定（prefers-reduced-motion）に追従します。'
              : 'Motion respects prefers-reduced-motion.'}
          </li>
        </ul>
      </section>

      <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-3 border border-amber-500/30">
        <h2 className="text-base sm:text-lg font-semibold ga-text flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-amber-500 shrink-0" aria-hidden="true" />
          <span>{isJa ? 'まだ確認できていないこと' : 'What is not yet verified'}</span>
        </h2>
        <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm ga-text-secondary leading-relaxed">
          <li>
            {isJa
              ? '実際のスクリーンリーダー（NVDA / VoiceOver 等）やスイッチデバイスによる手動の利用者テストは、まだ行っていません。'
              : 'No manual assistive-technology testing (NVDA, VoiceOver, switch devices) has been carried out yet.'}
          </li>
          <li>
            {isJa
              ? '自動監査は「重大な違反がない」ことの確認であり、完全な適合の証明ではありません。'
              : 'Automated audits show the absence of critical violations; they are not proof of full conformance.'}
          </li>
          <li>
            {isJa
              ? '暗号処理の進行状況など、一部の動的な状態は読み上げが粗い場合があります。'
              : 'Some dynamic states (for example cryptographic progress) may be announced coarsely.'}
          </li>
        </ul>
      </section>

      <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-3">
        <h2 className="text-base sm:text-lg font-semibold ga-text flex items-center gap-2">
          <Mail className="h-5 w-5 ga-text-accent shrink-0" aria-hidden="true" />
          <span>{isJa ? 'アクセシビリティの不具合を報告する' : 'Report an accessibility barrier'}</span>
        </h2>
        <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed">
          {isJa
            ? '「この操作がキーボードでできない」「読み上げで意味が伝わらない」といった具体的な状況を、GitHub Issues またはフッターのお問い合わせフォームでお知らせください。再現手順（URL・操作・利用環境）があると助かります。'
            : 'Tell us the concrete situation — “this action cannot be completed by keyboard”, “the announcement is unintelligible” — via GitHub Issues or the footer contact form. Reproduction steps (URL, action, environment) help a lot.'}
        </p>
        <a
          href={GITHUB_ISSUES_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm ga-text-accent underline underline-offset-4"
        >
          <span>GitHub Issues</span>
          <ExternalLink className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        </a>
      </section>

      <div className="flex flex-wrap gap-3 text-xs sm:text-sm">
        <Link to="/about" className="ga-btn-secondary rounded-xl px-4 py-2 font-medium">
          {isJa ? '運営者情報 / About' : 'About'}
        </Link>
        <Link to="/terms" className="ga-btn-secondary rounded-xl px-4 py-2 font-medium">
          {isJa ? '利用規約' : 'Terms'}
        </Link>
      </div>
    </div>
  );
}
