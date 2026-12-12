import { Link } from 'react-router-dom';
import { ExternalLink, FileText, ShieldAlert } from 'lucide-react';
import { useI18n } from '../i18n/context';

const GITHUB_SECURITY_URL =
  'https://github.com/cert0handmade/certified-handmade-provenance/blob/main/SECURITY.md';

export function TermsPage() {
  const { locale } = useI18n();
  const isJa = locale === 'ja';

  return (
    <div className="space-y-8 min-w-0 w-full" data-testid="terms-page">
      <header className="space-y-2.5 border-b ga-border pb-6 min-w-0">
        <p className="inline-flex items-center gap-2 text-xs font-mono ga-text-accent">
          <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{isJa ? '最終更新日: 2026年12月12日' : 'Last Updated: December 12, 2026'}</span>
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold ga-text break-words">
          {isJa ? '利用規約（Terms of Service）' : 'Terms of Service'}
        </h1>
        <p className="text-sm sm:text-base ga-text-secondary leading-relaxed max-w-3xl break-words">
          {isJa
            ? 'Certified Handmade をご利用いただく前に、本ツールの範囲・証明の限界・禁止事項をご確認ください。'
            : 'Please review the scope, limitations of cryptographic proofs, and prohibited uses before using Certified Handmade.'}
        </p>
      </header>

      <div className="space-y-4">
        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2.5">
          <h2 className="text-base sm:text-lg font-semibold ga-text">
            {isJa ? '1. サービスの範囲と免責' : '1. Scope of Service & Disclaimer'}
          </h2>
          <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed">
            {isJa
              ? 'Certified Handmade は MIT ライセンスに基づき「現状有姿（AS IS）」で無償提供されるローカルファーストの署名・検証ツールです。運営者は、本ツールの利用または利用不能（秘密鍵の紛失・SNS 再圧縮による検証不可を含む）から生じたいかなる損害についても責任を負いません。'
              : 'Certified Handmade is provided free of charge "AS IS" under the MIT License as a local-first signing and verification tool. The maintainer is not liable for any damages arising from use or inability to use the tool, including lost private keys or verification failures after social media recompression.'}
          </p>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2.5">
          <h2 className="text-base sm:text-lg font-semibold ga-text">
            {isJa ? '2. 証明の限界（法的効力なし）' : '2. Limitations of Proof (No Legal Effect)'}
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm ga-text-secondary leading-relaxed">
            <li>
              {isJa
                ? '本ツールは「署名されたファイルが署名後に改ざんされていないこと」と「署名に使われた鍵の持ち主」を確認するものであり、描いた工程そのものを証明するものではありません。'
                : 'This tool verifies that a signed file has not been altered since signing and identifies the signing key holder. It does not prove the physical drawing process itself.'}
            </li>
            <li>
              {isJa
                ? 'AI 生成画像の判定ツール、転載・保存を技術的に防ぐ DRM、または著作権の法的登録・公的証明ではありません。'
                : 'It is NOT an AI-generated image detector, anti-repost DRM, or legal copyright registration.'}
            </li>
            <li>
              {isJa
                ? '既定の署名日時は端末のローカル時計に基づく自己申告値です。'
                : 'Default signing timestamps are self-declared from the local device clock.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2.5">
          <h2 className="text-base sm:text-lg font-semibold ga-text">
            {isJa ? '3. 禁止事項' : '3. Prohibited Uses'}
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm ga-text-secondary leading-relaxed">
            <li>
              {isJa
                ? '第三者が制作した作品へ無断で署名する行為、および他者へのなりすまし'
                : 'Signing artwork created by others without authorization or impersonating another creator.'}
            </li>
            <li>
              {isJa
                ? '法令に違反するコンテンツ、違法・有害な画像の署名・配布'
                : 'Signing or distributing illegal or harmful content.'}
            </li>
            <li>
              {isJa
                ? '本ツールの証明書を「公的機関または第三者監査済みの法的証明」と偽って表示する行為'
                : 'Misrepresenting certificates as legally binding or third-party audited proof.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2.5">
          <h2 className="text-base sm:text-lg font-semibold ga-text">
            {isJa ? '4. 通報・なりすまし・紛争への対応手順' : '4. Abuse Reporting & Dispute Procedure'}
          </h2>
          <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed">
            {isJa
              ? '他人の作品への無断署名やなりすましを確認された場合は、フッターの「お問い合わせ」フォームより、①対象の証明ハッシュまたは URL、②理由、③元の作品・権利を示す証拠リンクを添えてご連絡ください。中央サーバーを持たない設計上、運営者が第三者の端末内ファイルを削除することはできませんが、確認できた悪用鍵については検証時の警告表示・失効情報の案内等の範囲で対応します。誤通報に対する異議申し立ても同じ窓口で受け付けます。'
              : 'To report unauthorized signing or impersonation, use the footer Contact Form with: (1) target proof hash/URL, (2) reason, and (3) supporting evidence link. Because Certified Handmade has no central server, the maintainer cannot delete files on third-party devices, but verified abuse keys may be flagged with verification warnings. Counter-notices / appeals are accepted through the same channel.'}
          </p>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2.5">
          <h2 className="text-base sm:text-lg font-semibold ga-text flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 ga-text-accent shrink-0" aria-hidden="true" />
            <span>{isJa ? '5. 脆弱性報告の手順' : '5. Vulnerability Reporting'}</span>
          </h2>
          <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed">
            {isJa
              ? '暗号実装やアプリケーションの脆弱性を発見された場合は、公開 Issue ではなく SECURITY.md に記載された手順に従ってご報告ください。'
              : 'If you discover a security or cryptographic vulnerability, please follow the responsible disclosure procedure in SECURITY.md rather than opening a public issue.'}
          </p>
          <a
            href={GITHUB_SECURITY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm ga-text-accent underline underline-offset-4"
          >
            <span>SECURITY.md</span>
            <ExternalLink className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
          </a>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2.5">
          <h2 className="text-base sm:text-lg font-semibold ga-text">
            {isJa ? '6. 利用年齢・準拠法' : '6. Age Requirement & Governing Law'}
          </h2>
          <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed">
            {isJa
              ? '未成年者が本ツールを利用する場合は、保護者の同意を得た上でご利用ください。本規約の解釈および適用は、日本法に準拠します。'
              : 'Minors should use this tool with the consent of a parent or legal guardian. These Terms are governed by and construed in accordance with the laws of Japan.'}
          </p>
        </section>
      </div>

      <div className="flex flex-wrap gap-3 text-xs sm:text-sm">
        <Link to="/about" className="ga-btn-secondary rounded-xl px-4 py-2 font-medium">
          {isJa ? '運営者情報 / About' : 'About & Transparency'}
        </Link>
        <Link to="/privacypolicy" className="ga-btn-secondary rounded-xl px-4 py-2 font-medium">
          {isJa ? 'プライバシーポリシー' : 'Privacy Policy'}
        </Link>
      </div>
    </div>
  );
}
