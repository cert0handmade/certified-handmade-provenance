import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, Layers, QrCode, Share2, ShieldAlert, XCircle } from 'lucide-react';
import { useI18n } from '../i18n/context';

export function DocsPracticalGuidesSection() {
  const { locale } = useI18n();
  const isJa = locale === 'ja';

  return (
    <div className="space-y-6" data-testid="docs-practical-guides" id="docs-top">
      {/* v3 #16: Compact Table of Contents */}
      <nav
        aria-label={isJa ? 'ドキュメント目次' : 'Documentation Table of Contents'}
        className="ga-card rounded-2xl p-4 flex flex-wrap items-center gap-2 text-xs"
      >
        <span className="font-semibold ga-text mr-1">{isJa ? '目次:' : 'Contents:'}</span>
        <a href="#can-cannot" className="rounded-lg border ga-border ga-surface-subtle px-2.5 py-1 ga-text-secondary hover:ga-text">
          {isJa ? 'できること／できないこと' : 'Can / Cannot'}
        </a>
        <a href="#c2pa-comparison" className="rounded-lg border ga-border ga-surface-subtle px-2.5 py-1 ga-text-secondary hover:ga-text">
          {isJa ? 'C2PA 比較・併用' : 'C2PA Comparison'}
        </a>
        <a href="#sns-recompression-guide" className="rounded-lg border ga-border ga-surface-subtle px-2.5 py-1 ga-text-secondary hover:ga-text">
          {isJa ? 'SNS・QR 配置ガイド' : 'SNS & QR Guide'}
        </a>
        <a href="#free-tsa" className="rounded-lg border ga-border ga-surface-subtle px-2.5 py-1 ga-text-secondary hover:ga-text">
          {isJa ? '無料 TSA（Lv3）' : 'Free TSA (Lv3)'}
        </a>
        <a href="#docs-glossary" className="rounded-lg border ga-border ga-surface-subtle px-2.5 py-1 ga-text-secondary hover:ga-text">
          {isJa ? '用語集' : 'Glossary'}
        </a>
        <a href="#self-hosting" className="rounded-lg border ga-border ga-surface-subtle px-2.5 py-1 ga-text-secondary hover:ga-text">
          {isJa ? '自己ホスト' : 'Self-Hosting'}
        </a>
      </nav>
      {/* P0-1: 3-line Can / Cannot fixed summary */}
      <section className="ga-card rounded-2xl p-5 space-y-3" id="can-cannot">
        <h2 className="text-base sm:text-lg font-semibold ga-text">
          {isJa ? 'できること / できないこと（3行まとめ）' : 'What It Can & Cannot Do (3-Line Summary)'}
        </h2>
        <ul className="space-y-2 text-xs sm:text-sm ga-text-secondary">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong className="ga-text">{isJa ? 'できること:' : 'Can do:'}</strong>{' '}
              {isJa
                ? '署名後のファイル改ざん検出（SHA-256）と、署名に使われた鍵の持ち主確認（Ed25519）、作業ファイル来歴の記録。'
                : 'Detect post-signing tampering (SHA-256), verify the signing key holder (Ed25519), and record working-file provenance.'}
            </span>
          </li>
          <li className="flex items-start gap-2">
            <XCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong className="ga-text">{isJa ? 'できないこと:' : 'Cannot do:'}</strong>{' '}
              {isJa
                ? 'AI 生成画像の判定、転載・保存を技術的に防ぐ DRM、著作権の法的証明・登録代行。'
                : 'AI-image detection, anti-repost DRM, or legal copyright registration.'}
            </span>
          </li>
          <li className="flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong className="ga-text">
                {isJa ? 'オフラインの範囲:' : 'Offline scope:'}
              </strong>{' '}
              {isJa
                ? '署名と検証はオフラインで完結します。新しい QR の発行・開封だけがネットを必要とします（送るのは署名済みの暗号化証明のみ）。'
                : 'Signing and verification complete offline. Only issuing or opening a new QR needs the network (only the signed, encrypted proof is sent).'}
            </span>
          </li>
          <li className="flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong className="ga-text">{isJa ? '前提:' : 'Premise:'}</strong>{' '}
              {isJa
                ? '自己申告ベースかつ現在未監査のオープンソース（MIT）ツールです。公開鍵を自分の SNS 等に掲示することで信頼性が高まります。'
                : 'Self-declared and currently unaudited open-source (MIT) tool. Publishing your public key on your profile strengthens verifier trust.'}
            </span>
          </li>
        </ul>
      </section>

      {/* v4 2.4: Static Proof Strength Levels (Lv1 / Lv2 / Lv3) Table */}
      <section className="ga-card rounded-2xl p-5 space-y-3" id="proof-levels">
        <h2 className="text-base sm:text-lg font-semibold ga-text">
          {isJa ? '証明の強さ（Lv1 / Lv2 / Lv3）の定義' : 'Proof Strength Levels (Lv1 / Lv2 / Lv3)'}
        </h2>
        <p className="text-xs sm:text-sm ga-text-secondary">
          {isJa
            ? '検証画面では、証明の内容に応じて以下の 3 段階のレベルバッジが表示されます。'
            : 'The verification screen displays one of three strength badges depending on what evidence is attached:'}
        </p>
        <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-1">
            <p className="font-semibold text-amber-800 dark:text-amber-300">
              {isJa ? 'Lv1 — 署名のみ（自己申告）' : 'Lv1 — Signature Only (Self-Declared)'}
            </p>
            <p className="ga-text-secondary">
              {isJa
                ? 'Ed25519 署名と SHA-256 ハッシュのみ。改ざん検出と鍵の持ち主確認は可能ですが、制作過程の証拠は未添付です。'
                : 'Ed25519 signature + SHA-256 hash only. Detects tampering and identifies the key holder, without process provenance.'}
            </p>
          </div>
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-3 space-y-1">
            <p className="font-semibold text-sky-700 dark:text-sky-300">
              {isJa ? 'Lv2 — 来歴付き' : 'Lv2 — With Provenance'}
            </p>
            <p className="ga-text-secondary">
              {isJa
                ? '署名に加え、作業ファイル（.psd / .clip 等）の構造・ハッシュや制作証拠メタデータが紐付けられています。'
                : 'Signature plus working-file (.psd / .clip, etc.) structure/hash or process provenance metadata.'}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1">
            <p className="font-semibold text-emerald-700 dark:text-emerald-300">
              {isJa ? 'Lv3 — 第三者時刻付き' : 'Lv3 — Third-Party Timestamped'}
            </p>
            <p className="ga-text-secondary">
              {isJa
                ? '署名・来歴に加え、RFC 3161 TSA による第三者時刻証明が確認された最高水準の証明です。'
                : 'Signature, provenance, and verified third-party RFC 3161 TSA timestamp.'}
            </p>
          </div>
        </div>
      </section>

      {/* P1-4: C2PA Comparison & Co-use Guide */}
      <section className="ga-card rounded-2xl p-5 space-y-4" id="c2pa-comparison">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-semibold ga-text flex items-center gap-2">
            <Layers className="h-4 w-4 ga-text-accent shrink-0" aria-hidden="true" />
            <span>
              {isJa
                ? 'C2PA / Content Credentials との違い・併用ガイド'
                : 'C2PA / Content Credentials Comparison & Co-use Guide'}
            </span>
          </h2>
          <p className="text-xs sm:text-sm ga-text-secondary">
            {isJa
              ? 'どちらか一方だけで十分ではなく、用途に応じた「併用」をおすすめします。'
              : 'Neither alone covers every scenario — we recommend using both together.'}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="border-b ga-border text-[11px] uppercase tracking-wider ga-text-muted">
                <th className="py-2 pr-3">{isJa ? '項目' : 'Aspect'}</th>
                <th className="py-2 px-3">C2PA / Content Credentials</th>
                <th className="py-2 pl-3">Certified Handmade</th>
              </tr>
            </thead>
            <tbody className="divide-y ga-border ga-text-secondary">
              <tr>
                <td className="py-2.5 pr-3 font-medium ga-text">{isJa ? '規格・基盤' : 'Standard'}</td>
                <td className="py-2.5 px-3">
                  {isJa ? '業界標準（Adobe / CAI 等の中央認証基盤に依存）' : 'Industry standard (relies on central CA / CAI)'}
                </td>
                <td className="py-2.5 pl-3">
                  {isJa ? 'オープン仕様の独自 QR / Ed25519（自己申告ベース）' : 'Open QR / Ed25519 spec (self-declared, local-first)'}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-medium ga-text">{isJa ? 'SNS 投稿時の耐性' : 'SNS Survival'}</td>
                <td className="py-2.5 px-3">
                  {isJa ? '多くの SNS でメタデータが剥離されやすい' : 'Metadata is frequently stripped by SNS platforms'}
                </td>
                <td className="py-2.5 pl-3">
                  {isJa ? '視覚 QR は画像内に残りやすい（原本ハッシュ照合は原本 PNG が必要）' : 'Visual QR often survives; exact pixel hash still needs original PNG'}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-medium ga-text">{isJa ? 'おすすめ運用' : 'Recommended Use'}</td>
                <td className="py-2.5 px-3" colSpan={2}>
                  {isJa
                    ? '制作アプリ側で C2PA を付与しつつ、配布・検証用に Certified Handmade の署名 PNG と証明書 PDF を併用するのが最も堅実です。'
                    : 'Attach C2PA in your drawing app if supported, and pair it with Certified Handmade signed PNG + certificate PDF for independent verification.'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* P2-4: SNS & Recompression Guide + QR Placement Guide */}
      <section className="ga-card rounded-2xl p-5 space-y-4" id="sns-recompression-guide">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-semibold ga-text flex items-center gap-2">
            <Share2 className="h-4 w-4 ga-text-accent shrink-0" aria-hidden="true" />
            <span>{isJa ? 'SNS・再圧縮への対応ガイド' : 'SNS & Image Recompression Guide'}</span>
          </h2>
          <p className="text-xs sm:text-sm ga-text-secondary">
            {isJa
              ? 'X / Instagram 等で画像が再圧縮されるとピクセルが変化し、原本ハッシュ検証が通らなくなります。配布方法に合わせて使い分けてください。'
              : 'Social platforms recompress uploaded images, changing pixel hashes. Choose a distribution pattern that keeps verification intact.'}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 text-xs">
          <div className="rounded-xl border ga-border ga-surface-subtle p-3.5 space-y-1">
            <p className="font-semibold ga-text">{isJa ? '1. 原本 PNG + 証明書 PDF' : '1. Original PNG + PDF'}</p>
            <p className="ga-text-secondary">
              {isJa
                ? 'クライアント納品や販売時は、再圧縮されない原本 PNG と証明書 PDF をセットで配布（検証可能）。'
                : 'Best for commissions/sales: deliver lossless PNG + certificate PDF together.'}
            </p>
          </div>
          <div className="rounded-xl border ga-border ga-surface-subtle p-3.5 space-y-1">
            <p className="font-semibold ga-text">{isJa ? '2. QR 付き画像 + 自サイト原本' : '2. QR Image + Hosted Original'}</p>
            <p className="ga-text-secondary">
              {isJa
                ? 'SNS には QR 付き画像を投稿し、検証用の原本 PNG は自分のサイトやポートフォリオに配置。'
                : 'Post the QR-stamped image on SNS and host the original PNG on your own site.'}
            </p>
          </div>
          <div className="rounded-xl border ga-border ga-surface-subtle p-3.5 space-y-1">
            <p className="font-semibold ga-text">{isJa ? '3. プロフィールに検証リンク' : '3. Profile Verification Link'}</p>
            <p className="ga-text-secondary">
              {isJa
                ? 'SNS プロフィールに公開鍵と検証ページへのリンクを置き、なりすまし防止と検証導線を確保。'
                : 'Place your public key and verification link in your SNS bio.'}
            </p>
          </div>
        </div>

        <div className="rounded-xl border ga-border ga-surface-subtle p-3.5 space-y-1.5 text-xs">
          <p className="font-semibold ga-text flex items-center gap-1.5">
            <QrCode className="h-3.5 w-3.5 ga-text-accent shrink-0" aria-hidden="true" />
            <span>{isJa ? 'QR 配置（Frame / Seal / In-Image）の選び方' : 'Choosing QR Placement (Frame / Seal / In-Image)'}</span>
          </p>
          <ul className="list-disc pl-4 space-y-1 ga-text-secondary">
            <li>
              <strong className="ga-text">Frame:</strong>{' '}
              {isJa ? '作品の外枠に配置。絵を一切隠したくない納品・展示向け。' : 'Outside the artwork; keeps pixels untouched for delivery.'}
            </li>
            <li>
              <strong className="ga-text">Seal:</strong>{' '}
              {isJa ? '角にスタンプ状に配置。SNS 投稿やポートフォリオ向け。' : 'Corner badge style; ideal for SNS and portfolios.'}
            </li>
            <li>
              <strong className="ga-text">In-Image:</strong>{' '}
              {isJa ? '絵の中に半透明で配置。トリミング耐性を高めたい場合向け。' : 'Semi-transparent inside the canvas; more resilient against cropping.'}
            </li>
          </ul>
        </div>

        <div className="rounded-xl border ga-border ga-surface-subtle p-3.5 space-y-1.5 text-xs">
          <p className="font-semibold ga-text">
            {isJa ? 'Nostr への公開（任意・無料）' : 'Publishing to Nostr (optional, free)'}
          </p>
          <p className="ga-text-secondary leading-relaxed">
            {isJa
              ? 'Lv3 の証明は、NIP-78（kind 30078）の記録として公開リレーへ出せます。公開するのは「作品ハッシュ・TSA 時刻・トークンの SHA-256・発行元ホスト」だけで、トークン本体や原画は含みません。署名は NIP-07 拡張（Alby / nos2x 等）が行うため、当方に秘密鍵は渡りません。'
              : 'An Lv3 proof can be published as a NIP-78 (kind 30078) record. Only the artwork hash, TSA time, the token SHA-256, and the issuer host are published — never the token itself or the artwork. Signing is done by a NIP-07 extension (Alby / nos2x); we never receive the key.'}
          </p>
          <p className="ga-text-muted leading-relaxed">
            {isJa
              ? '第三者は `#d = chm-tsa:<hash>` で検索し、手元の .tsr の SHA-256 と照合できます。拡張がない場合は公開用 JSON を保存し、任意のクライアントで署名・投稿できます。'
              : 'A third party can query `#d = chm-tsa:<hash>` and compare it against the SHA-256 of their .tsr. Without an extension, save the attestation JSON and sign it in any Nostr client.'}
          </p>
          <p className="ga-text-muted leading-relaxed">
            {isJa
              ? '可用性の確認: npm run tsa:health で Sectigo / Open TSA / ai.moda の応答を確認できます（最終確認 2026-12-13: 3 社すべて 200、853–1245ms）。毎週 GitHub Actions でも自動確認しています。'
              : 'Availability check: `npm run tsa:health` probes Sectigo, Open TSA, and ai.moda (last checked 2026-12-13: all three returned 200, 853–1245 ms). A weekly GitHub Actions job re-checks this automatically.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-3 text-xs">
          <Link to="/about" className="ga-text-accent underline underline-offset-4">
            {isJa ? '運営者情報・未監査ステータス・資金透明性を見る →' : 'View Operator Info, Audit Status & Transparency →'}
          </Link>
        </div>
      </section>

      {/* v6: Free RFC 3161 TSA (Lv3) */}
      <section className="ga-card rounded-2xl p-5 space-y-4" id="free-tsa">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-semibold ga-text flex items-center gap-2">
            <Clock className="h-4 w-4 ga-text-accent shrink-0" aria-hidden="true" />
            <span>
              {isJa
                ? '無料 TSA（RFC 3161）で Lv3 にする — 送るのはハッシュだけ'
                : 'Reaching Lv3 with a free TSA (RFC 3161) — hash only'}
            </span>
          </h2>
          <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed">
            {isJa
              ? 'タイムスタンプは既定では端末のローカル時計による自己申告です。無料の RFC 3161 TSA に「作品の SHA-256」だけを送ってトークン（.tsr）を受け取り、/verify で添付すると、時刻が第三者に裏付けられて Lv3 になります。'
              : 'Timestamps default to your device clock (self-declared). Send only the artwork SHA-256 to a free RFC 3161 TSA, receive a .tsr token, and attach it in /verify to have the time corroborated by a third party (Lv3).'}
          </p>
        </div>

        <div className="rounded-xl border ga-border ga-surface-subtle p-3.5 space-y-2 text-xs">
          <p className="font-semibold ga-text">{isJa ? '手順' : 'How to'}</p>
          <ol className="list-decimal pl-4 space-y-1 ga-text-secondary">
            <li>{isJa ? '/verify で署名済み作品を開く' : 'Open the signed artwork in /verify'}</li>
            <li>
              {isJa
                ? '「TSA を取得」を押す → ブラウザから直接トークンを取得（送信は SHA-256 のみ）'
                : 'Press “Get TSA stamp” → the token is fetched straight from the browser (only the SHA-256 is sent)'}
            </li>
            <li>
              {isJa
                ? 'オフライン・自己ホスト時は CLI: node scripts/chm-tsa.mjs --file <署名済みファイル> → 生成した .tsr を「.tsr を添付」で読み込む'
                : 'Offline / self-hosted: node scripts/chm-tsa.mjs --file <signed file>, then load the .tsr with “Attach .tsr”'}
            </li>
            <li className="break-all">
              {isJa
                ? '完全な検証（任意）: openssl ts -verify -in token.tsr -data <file> -CAfile <tsa-chain.pem>'
                : 'Full verification (optional): openssl ts -verify -in token.tsr -data <file> -CAfile <tsa-chain.pem>'}
            </li>
          </ol>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 text-xs ga-text-secondary">
          <div className="rounded-xl border ga-border ga-surface-subtle p-3 space-y-1">
            <p className="font-semibold ga-text">{isJa ? '既定の送信先' : 'Default endpoints'}</p>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                {isJa
                  ? '第1候補: 同一オリジンの /api/tsa（Cloudflare Pages Functions）。上流は Sectigo → Open TSA の順に切り替えます。CORS 不要で第三者ゲートウェイに依存しません。'
                  : 'First: same-origin /api/tsa (Cloudflare Pages Function), trying Sectigo then Open TSA upstream. No CORS, no third-party gateway.'}
              </li>
              <li>
                {isJa
                  ? '第2候補: rfc3161.ai.moda（CORS 対応ゲートウェイ／DigiCert 署名チェーン）。関数を配置していない自己ホスト向け。'
                  : 'Second: rfc3161.ai.moda (CORS gateway, DigiCert chain) for self-hosters who do not deploy the function.'}
              </li>
              <li>
                {isJa
                  ? 'CLI: Sectigo（https）／DigiCert（http）／Open TSA（https）'
                  : 'CLI: Sectigo (https) / DigiCert (http) / Open TSA (https)'}
              </li>
            </ul>
          </div>
          <div className="rounded-xl border amber-500/30 border p-3 space-y-1">
            <p className="font-semibold ga-text">{isJa ? '限界（正直な注記）' : 'Limits (disclosed)'}</p>
            <ul className="list-disc pl-4 space-y-1">
              <li>{isJa ? '無料 TSA は eIDAS の「適格タイムスタンプ」ではありません（法的効力は別途有料 TSA が必要）。' : 'Free TSAs are not eIDAS “qualified” timestamps; legal-grade timing needs a paid TSA.'}</li>
              <li>{isJa ? 'SLA はありません。TSA が落ちているときは Lv2 のまま署名を続けられます。' : 'No SLA. If a TSA is down you simply stay at Lv2 and can still sign.'}</li>
              <li>
                {isJa
                  ? 'Sectigo や DigiCert 本体は CORS ヘッダーを返さないため、ブラウザからは直接呼べません。CORS 対応のゲートウェイ（rfc3161.ai.moda）または CLI を使います。ゲートウェイにはハッシュと IP が見えます。'
                  : 'Sectigo and DigiCert proper send no CORS headers, so the browser cannot call them directly. Use the CORS-enabled gateway (rfc3161.ai.moda) or the CLI. The gateway sees your hash and IP.'}
              </li>
              <li>
                {isJa
                  ? '中継サーバーを自前で運用する必要はありません（Nostr リレーを中継に使う案も不要）。取得したトークンは第三者が独立検証できます。'
                  : 'No relay of our own is required (a Nostr relay is not needed as transport). Anyone can verify the obtained token independently.'}
              </li>
              <li>{isJa ? 'ブラウザ内では CMS 署名チェーンを検証しません（openssl で実施）。' : 'The CMS chain is not verified in-browser; use openssl.'}</li>
            </ul>
          </div>
        </div>
      </section>

      {/* v3 #16: Concise Glossary */}
      <section className="ga-card rounded-2xl p-5 space-y-3" id="docs-glossary">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-semibold ga-text">
            {isJa ? '用語集（Glossary）' : 'Glossary'}
          </h2>
          <a href="#docs-top" className="text-xs ga-text-accent underline underline-offset-4">
            {isJa ? '↑ トップへ戻る' : '↑ Back to top'}
          </a>
        </div>
        <dl className="grid gap-2.5 sm:grid-cols-2 text-xs ga-text-secondary">
          <div className="rounded-xl border ga-border ga-surface-subtle p-3">
            <dt className="font-semibold ga-text">Ed25519</dt>
            <dd>{isJa ? '署名作成と検証に使う公開鍵暗号方式。秘密鍵で署名し、公開鍵で誰でも検証できます。' : 'Public-key signature algorithm used to sign and verify proofs.'}</dd>
          </div>
          <div className="rounded-xl border ga-border ga-surface-subtle p-3">
            <dt className="font-semibold ga-text">SHA-256</dt>
            <dd>{isJa ? '画像のピクセルから計算する一意の指紋（ハッシュ）。1 ピクセルでも変わると一致しなくなります。' : 'Cryptographic hash of image pixels; any 1-pixel edit breaks the match.'}</dd>
          </div>
          <div className="rounded-xl border ga-border ga-surface-subtle p-3">
            <dt className="font-semibold ga-text">C2PA / Content Credentials</dt>
            <dd>{isJa ? 'Adobe 等が推進するコンテンツ来歴の業界標準。本ツールとの併用を推奨しています。' : 'Industry standard for content provenance; recommended alongside Certified Handmade.'}</dd>
          </div>
          <div className="rounded-xl border ga-border ga-surface-subtle p-3">
            <dt className="font-semibold ga-text">.af（Affinity）</dt>
            <dd>
              {isJa
                ? 'Affinity Designer / Photo のネイティブ作業ファイル。署名前にレイヤー構造をローカル検証するために使います（本体は保存・送信しません）。'
                : 'Affinity Designer / Photo native project file. Used for local layer-structure verification before signing (never saved or uploaded).'}
            </dd>
          </div>
          <div className="rounded-xl border ga-border ga-surface-subtle p-3">
            <dt className="font-semibold ga-text">TSA（RFC 3161）</dt>
            <dd>{isJa ? '第三者機関による時刻証明。未適用の署名は「ローカル時刻（自己申告）」として区別されます。' : 'Third-party timestamp authority; signatures without TSA are marked as self-declared local clock.'}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
