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
          <span>{isJa ? 'バージョン履歴（GitHub CHANGELOG.md と同期）' : 'Release History (Synced with CHANGELOG.md)'}</span>
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold ga-text break-words">
          {t.a11y.changelogLabel}
        </h1>
        <p className="text-sm sm:text-base ga-text-secondary leading-relaxed max-w-3xl break-words">
          {isJa
            ? 'Certified Handmade のバージョン履歴です。package.json および GitHub CHANGELOG.md と同じバージョン・日付で管理しています。'
            : 'Version history of Certified Handmade, aligned with package.json and GitHub CHANGELOG.md.'}
        </p>
      </header>

      <div className="space-y-4">
        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.21.1 — 2026-12-13</h2>
            <span className="rounded-full border ga-border-strong ga-surface-subtle px-2.5 py-0.5 text-[11px] font-mono ga-text-accent">
              Current
            </span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'リリースゲートを改善。タグ直後は CI がまだ実行中のため v1.21.0 の公開が止まっていましたが、最大30分待ってから判定する方式に変更しました（赤なら失敗、緑なら公開）。'
                : 'Refined the release gate: it now waits up to 30 minutes for CI on the tagged commit instead of treating “still running” as a failure — the reason v1.21.0 was blocked.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.21.0 — 2026-12-13</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'v1.6.5〜v1.6.10 の自己ホスト手順が旧リポジトリ名を指していた問題を修正し、現在の certified-handmade-provenance に更新（URL は 200 を確認）。'
                : 'Fixed self-host instructions in the v1.6.5–v1.6.10 notes that still pointed at the retired repository name; they now use certified-handmade-provenance (URL verified 200).'}
            </li>
            <li>
              {isJa
                ? 'actions/setup-node を v7.2.0 に統一。コンフリクトした Dependabot PR #44 は同一 SHA を直接適用してクローズ。'
                : 'Pinned actions/setup-node to v7.2.0 across workflows; the conflicting Dependabot PR #44 was closed as superseded.'}
            </li>
            <li>
              {isJa
                ? 'リリース手順を更新（CI グリーン、check:version、自己ホスト URL、TSA ヘルスチェックの4点を必須化）。'
                : 'Extended the release checklist: green CI, check:version, current self-host URLs, and a TSA health check no older than a week.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.20.0 — 2026-12-13</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '赤い CI ではリリースを出さないゲートを追加。タグ先コミットのチェック結果を確認し、失敗または実行中なら公開を中止します。'
                : 'Added a release gate: publishing aborts when the tagged commit has any failed or still-running CI job.'}
            </li>
            <li>
              {isJa
                ? 'ヒーロー直下に限定文を1行追加（署名が示すのは「どの鍵で署名され、以後バイトが変わっていないか」であり、誰が描いたか・AI 不使用ではない）。'
                : 'Added a one-line qualifier under the hero: a signature proves which key signed the file and that its bytes are unchanged — not who drew it or that AI was not used.'}
            </li>
            <li>
              {isJa
                ? '/changelog の最新ラベル重複を解消し、バージョン一致ゲートで一意性も検査。Go キャッシュ警告を解消し、actions/checkout を v7 に更新しました。'
                : 'Removed the duplicate “latest” badge (the gate now asserts uniqueness), silenced the Go cache warning, and updated actions/checkout to v7.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.19.1 — 2026-12-13</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '780px でナビの行き先が隠れていた問題を修正。全11リンクを常に描画して折り返す方式にし、スクロールしないと見えない／クリックできないリンクを無くしました（横スクロールも発生しません）。'
                : 'Fixed destinations hidden at 780px: all eleven links are now always rendered and wrap, so nothing sits behind a scroll edge (and no horizontal overflow).'}
            </li>
            <li>
              {isJa
                ? '780px の回帰テストを追加（全11リンクが表示され、横スクロールが出ないことを検証）。'
                : 'Added a 780px regression test asserting all eleven links are visible with no horizontal overflow.'}
            </li>
            <li>
              {isJa
                ? '（v1.19.0 の内容: CI のバージョン一致検査、ナビの展開、/vault 見出し修正、TSA 週次ヘルスチェック）'
                : '(v1.19.0 content: version-consistency CI gate, nav expander, /vault heading fix, weekly TSA health check.)'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.19.0 — 2026-12-13</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'バージョン一致を CI で検査。package.json・フッター・/changelog・CHANGELOG.md が食い違うと Lint ジョブが落ちます。'
                : 'CI fails when package.json, the footer, /changelog, and CHANGELOG.md disagree on the version.'}
            </li>
            <li>
              {isJa
                ? '780px のナビに「もっと見る（+7）」を追加。主要4件＋展開で全11リンクに到達できます。'
                : 'Added a “More (+7)” expander to the narrow-screen nav: four primary links inline, all eleven reachable.'}
            </li>
            <li>
              {isJa
                ? '/vault の見出しが単語の途中で折れる問題を修正。TSA ヘルスチェックを 2026-12-13 に更新し、毎週の自動確認を追加。'
                : 'Fixed the /vault mid-word heading break, refreshed the TSA health date, and added a weekly automated check.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.18.1 — 2026-12-13</h2>
            <span className="rounded-full border ga-border-strong ga-surface-subtle px-2.5 py-0.5 text-[11px] font-mono ga-text-accent">
              {isJa ? 'ホスティング修正' : 'Hosting fix'}
            </span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '/create・/verify・/docs・/keys が 308 の自己ループで開けなくなった問題を修正。ルート別 HTML への _redirects マッピングを撤回し、SPA フォールバックに戻しました（v1.18.0 で発生、約3分で復旧）。'
                : 'Fixed a self-referential 308 loop on /create, /verify, /docs, and /keys by reverting the per-route _redirects mapping (introduced in v1.18.0, resolved in ~3 minutes).'}
            </li>
            <li>
              {isJa
                ? '静的ファーストペイント（JS 実行前の見出し・要約・主要リンク）はそのまま維持されています。'
                : 'The static first paint (heading, summary, main links before JS runs) is unaffected.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.18.0 — 2026-12-13</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'JS 実行前の静的表示を追加。見出し・要約・主要リンクが最初の描画から読めるので、空の画面やスピナーだけにならず、スクリーンリーダーでも内容が伝わります。'
                : 'Added a static first paint: heading, summary, and main links are readable before JS runs, so a cold load is never an empty shell or a lone spinner.'}
            </li>
            <li>
              {isJa
                ? 'ルート別シェルを実際に配信するよう修正（/create・/verify などが専用の title・説明・骨組みを持つ HTML を返します）。未知のパスは従来どおりアプリの 404 ページへ。'
                : 'Known routes now serve their own generated shell (route-specific title, description, and skeleton); unknown paths still fall through to the in-app 404 page.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.17.0 — 2026-12-13</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'GalleryDeck の初回ヘルプを追加。GalleryDeck とは何か、.af（Affinity の作業ファイル）とは何か、最初に何を入れるかをその場で説明します。'
                : 'Added first-visit help on GalleryDeck: what the deck is, what a .af (Affinity project) file is, and what to add first.'}
            </li>
            <li>
              {isJa
                ? '自己ホスト手順を強化。スクリプトをダウンロードし、リポジトリ原本と diff で照合してから実行する形に変更（curl を直接 bash へ渡しません）。スクリプトを使わない手動手順も併記。'
                : 'Hardened self-hosting: the script is downloaded, diffed against the repository copy, then inspected and run — nothing is piped straight into a shell. A manual git-clone path is documented too.'}
            </li>
            <li>
              {isJa
                ? '旧リリース（v1.3.0〜v1.5.0）のバイナリ名とチェックサムを「履歴記録のみ・ダウンロード不可」と明示しました。'
                : 'Retired binary names and checksums in the v1.3.0–v1.5.0 notes are now marked as historical records only, with no download available.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.16.0 — 2026-12-13</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '/verify を開いた時点で TSA が見えるように。Lv1〜Lv3 の説明に「RFC 3161 の .tsr トークン」を明記し、結果バッジも「Lv3 — 第三者時刻付き（TSA / RFC 3161）」に。'
                : 'TSA is now visible on /verify before uploading: the Lv1–Lv3 panel names the RFC 3161 .tsr token, and the badge reads “Lv3 — Third-Party Timestamped (TSA / RFC 3161)”.'}
            </li>
            <li>
              {isJa
                ? 'npm run tsa:health を追加。無料 TSA の応答を確認でき（最終確認 3 社すべて 200）、/docs に上流順（Sectigo → Open TSA）を明記しました。'
                : 'Added npm run tsa:health to probe the free TSAs (all three returned 200), and documented the upstream order (Sectigo → Open TSA) in /docs.'}
            </li>
            <li>
              {isJa
                ? '読み込み表示をスケルトンに変更（見出し・本文・カードの形＋aria-busy）。/vault の見出しが単語の途中で折れる問題と、780px でナビが2行になる問題も修正。'
                : 'Loading now renders a skeleton (title/body/card shapes + aria-busy). Also fixed the /vault heading splitting mid-word and the nav wrapping to two rows at 780px.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.15.0 — 2026-12-12</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '「TSA なし」という記述の矛盾を解消。/docs と README と /verify を「Lv1/Lv2 は自己申告、Lv3 のみ RFC 3161 TSA 時刻」に統一しました。'
                : 'Removed the “no TSA” contradiction: /docs, /verify, and the README now say Lv1/Lv2 timestamps are self-declared and only Lv3 carries an RFC 3161 TSA timestamp.'}
            </li>
            <li>
              {isJa
                ? '「Offline Ready」の範囲を明示。ヘッダーは「オフライン可（署名・検証）」となり、QR の発行・開封にはネットが必要だと同じ場所で分かります。'
                : '“Offline Ready” now states its scope: the badge reads “Offline: sign & verify” and says issuing/opening a QR needs the network.'}
            </li>
            <li>
              {isJa
                ? '404 ページを追加。存在しない URL はホームへ黙って飛ばさず、「このページは存在しません」と主要4導線を表示します。'
                : 'Added a 404 page: unknown URLs now show “This page does not exist” with four main destinations instead of silently redirecting home.'}
            </li>
            <li>
              {isJa
                ? 'CI を 5 ジョブ（Typecheck / Lint / Unit / Build / E2E）に分割し、どの工程で落ちたか一覧で分かるようにしました。'
                : 'CI split into five jobs (Typecheck / Lint / Unit / Build / E2E) so a red run names the failing stage.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.14.0 — 2026-12-12</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'アクセシビリティ宣言（/accessibility）を追加。目標基準・自動監査で確認できていること・未確認のこと（スクリーンリーダー手動テスト未実施）・不具合の報告先を明記。'
                : 'Added an accessibility statement (/accessibility): target standard, what automated checks cover, what is not verified (no manual screen-reader testing), and how to report barriers.'}
            </li>
            <li>
              {isJa
                ? '/devices に3ステップのペアリング手順を追加（追加 → QR/コード受け渡し → 承認）。タブの順番が初見で分かるようになりました。'
                : 'Added a three-step pairing guide to /devices (Add → hand over QR/code → approve) so the tab order is clear on first visit.'}
            </li>
            <li>
              {isJa
                ? 'ライトテーマで CHM Exchange の accent / trust / danger ボタンが 1.1:1 のコントラストだった問題を修正し、/devices が axe の critical/serious 違反ゼロになりました。'
                : 'Fixed CHM Exchange accent/trust/danger buttons measuring 1.1:1 contrast in the light theme; /devices now has zero axe critical/serious violations.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.13.0 — 2026-12-12</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '検証の入力ミスを、その場で具体的に案内するように。画像URL・通常のページURL・作品ハッシュ・空白混入などを判別し、正しい次の操作を示します。'
                : 'Verification input mistakes are now diagnosed specifically: image URLs, plain page URLs, a bare artwork hash, and stray whitespace each get the correct next step.'}
            </li>
            <li>
              {isJa
                ? '取得失敗も「オフライン／見つからない／複数の競合した証明／復号不可／通信・CORS」に分類し、汎用エラーに潰さないようにしました。'
                : 'Fetch failures are classified as offline, not found, conflicting publications, undecryptable, or network/CORS instead of collapsing into one generic error.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.12.1 — 2026-12-12</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '鍵のライフサイクル E2E を、新しい削除確認ダイアログ（未チェック時は無効 → チェック → 削除）に追従させました。'
                : 'The /keys lifecycle E2E now drives the guarded delete dialog (disabled until acknowledged, then delete).'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.12.0 — 2026-12-12</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '鍵の削除を確認ダイアログ方式に変更。バックアップの有無・最終エクスポート・指紋を表示し、理解のチェックなしでは削除ボタンが押せません。'
                : 'Key deletion now uses a confirmation dialog showing backup status, last export, and fingerprint; the destructive button stays disabled until acknowledged.'}
            </li>
            <li>
              {isJa
                ? 'パスフレーズとバックアップの両方を失うと誰も復旧できないこと、ブラウザによる保存領域の削除リスクを明記。'
                : 'States plainly that losing both the passphrase and the backup makes recovery impossible, and warns that browsers can clear site storage.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.11.0 — 2026-12-12</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '/verify に「改ざん例を見る」を追加。署名済みサンプルの作品領域だけを数ピクセル変更し、実際の検証器で「署名後に変更あり」となる様子を確認できます。'
                : 'Added “See a tampered example” on /verify: a few pixels inside the artwork region are changed so the real verifier reports “modified after signing”.'}
            </li>
            <li>
              {isJa
                ? '改ざんされた画像が「Lv1 自己申告」と表示されないよう修正し、「署名後に変更あり（証明レベル対象外）」という独立状態にしました。'
                : 'A modified image no longer reads as “Lv1 self-declared”; it now has its own state, “Modified After Signing (No Proof Level)”.'}
            </li>
            <li>
              {isJa
                ? '/docs の用語集に .af（Affinity の作業ファイル）を追加。署名前のローカル構造検証に使う形式だと分かります。'
                : 'Added .af (Affinity project file) to the /docs glossary, explaining the pre-signing structure check.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.10.0 — 2026-12-12</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'Lv3 の証明を NIP-78（kind 30078）として Nostr に公開できるように。`#d = chm-tsa:<hash>` で第三者が取得・照合できます。'
                : 'Lv3 proofs can be published to Nostr as NIP-78 (kind 30078); third parties can fetch them via `#d = chm-tsa:<hash>`.'}
            </li>
            <li>
              {isJa
                ? '署名は NIP-07 拡張（Alby / nos2x）が実施。当方に秘密鍵は渡らず、拡張が無い場合は公開用 JSON を保存できます。'
                : 'Signing is delegated to a NIP-07 extension (Alby / nos2x); no key reaches this app, and without one you can save the JSON for external signing.'}
            </li>
            <li>
              {isJa
                ? '公開されるのは作品ハッシュ・TSA 時刻・トークンの SHA-256・発行元ホストのみ（原画・鍵・トークン本体は含みません）。'
                : 'Only the artwork hash, TSA time, token digest, and issuer host are published — not the artwork, keys, or token bytes.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.9.0 — 2026-12-12</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '同一オリジンの /api/tsa（Cloudflare Pages Function）を追加。ブラウザは CORS も第三者ゲートウェイも不要になりました。'
                : 'Added a same-origin /api/tsa Pages Function: the browser now needs neither CORS nor a third-party gateway.'}
            </li>
            <li>
              {isJa
                ? 'POST・専用 Content-Type・4KiB 上限・同一オリジン検査・簡易レート制限で、オープンリレー化を防止。転送先は Sectigo（失敗時 Open TSA）、本文は記録しません。'
                : 'POST + dedicated content type, 4 KiB cap, same-origin check, and a light rate limit prevent open-relay abuse. Upstream is Sectigo (fallback Open TSA) and bodies are never logged.'}
            </li>
            <li>
              {isJa
                ? 'クライアントの優先順位を /api/tsa → rfc3161.ai.moda → CLI に変更。'
                : 'Client priority is now /api/tsa → rfc3161.ai.moda → CLI.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.8.0 — 2026-12-12</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'ブラウザから直接 TSA トークンを取得できるように。「TSA を取得」を押すだけで Lv3 になり、自前の中継サーバーは不要です。'
                : 'TSA tokens can now be obtained directly in the browser: press “Get TSA stamp” to reach Lv3, with no self-hosted relay.'}
            </li>
            <li>
              {isJa
                ? '取得先: rfc3161.ai.moda（CORS 対応ゲートウェイ／DigiCert 署名チェーン）→ 同一オリジンの /api/tsa（任意・Sectigo）。CLI も引き続き利用可能。'
                : 'Chain: rfc3161.ai.moda (CORS gateway / DigiCert chain) → same-origin /api/tsa (optional, Sectigo). The CLI still works.'}
            </li>
            <li>
              {isJa
                ? 'Nostr は中継には使いません（非同期で応答者が必要）。公開・裏付け用のレイヤーとしてロードマップに記載。'
                : 'Nostr is not used as transport (async, needs an online responder); it stays on the roadmap as a publication layer.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.7.1 — 2026-12-12</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'TSA パネルの検証結果を親へ伝播させ、トークンが「付与済み・同一ハッシュ」のときだけ Lv3 バッジが出るよう修正（以前はレベルが上がらなかった）。'
                : 'The TSA panel now propagates its result, so the Lv3 badge appears only when the token is granted and stamps the same hash (previously the level never advanced).'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.7.0 — 2026-12-12</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '無料 RFC 3161 TSA を実装。Sectigo（フォールバック: Open TSA）からトークンを取得する CLI（npm run tsa）と、/verify で .tsr を添付して Lv3 にする検証パネルを追加。'
                : 'Implemented free RFC 3161 TSA: a CLI (npm run tsa) that requests a token from Sectigo (fallback Open TSA), plus a /verify panel that attaches a .tsr to reach Lv3.'}
            </li>
            <li>
              {isJa
                ? '送信するのは作品の SHA-256 のみ。原画・秘密鍵・ファイル名は送信せず、依頼したときだけ送信します（プライバシーポリシーにも追記）。'
                : 'Only the artwork SHA-256 is sent, never the artwork, keys, or file names, and only on explicit request. Privacy policy updated.'}
            </li>
            <li>
              {isJa
                ? 'ブラウザは公開 TSA の CORS 制約で直接呼べないため、取得は CLI・検証はオフラインで行う構成。CMS 署名チェーンはブラウザで検証しない旨を /docs に明記（openssl ts -verify を案内）。'
                : 'Public TSAs lack CORS headers, so the CLI requests and the browser verifies offline. The CMS chain is not verified in-browser and this is stated in /docs (openssl ts -verify).'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold ga-text">v1.6.10 — 2026-12-12</h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '/keys の PC レイアウトを修正。チェックリストのラッパーがヒーロー全体を狭めていた問題を解消し、ヒーローは本来の幅、チェックリストは鍵フォームと同じ幅に揃えました。'
                : 'Fixed the /keys desktop layout: the checklist wrapper no longer squeezes the onboarding hero, and the checklist aligns with the key-form column.'}
            </li>
            <li>
              {isJa
                ? '「信頼済み公開鍵」フォームの 3 列表記をやめ、公開鍵は全幅・ラベルとメモは 2 列に再配置して、プレースホルダーの文字切れを解消。'
                : 'Reworked the trusted-key form so the public key spans the full row and the label/note pair sits below it, eliminating truncated placeholders.'}
            </li>
            <li>
              {isJa
                ? '鍵生成／復元カードの高さを揃える伸長をやめ、余白の間延びを解消。'
                : 'Stopped the generate/restore cards from stretching to equal height, removing the dead space.'}
            </li>
            <li>
              {isJa
                ? 'プライバシーポリシーの §8 重複を修正。Google OAuth／Drive 開示を §9 に振り直し、全 13 言語で通し番号に統一。'
                : 'Fixed the duplicated §8 in the privacy policy; the Google OAuth/Drive disclosure is now §9 across all 13 locales.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <h2 className="text-base font-semibold ga-text">v1.6.9 — 2026-12-12</h2>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '/verify に、アップロード前から読める「証明の強さ（Lv1 / Lv2 / Lv3）」の静的注記を追加（/docs の定義表と同一の尺度）。'
                : 'Added a static Lv1 / Lv2 / Lv3 proof-strength legend on /verify, readable before any upload and matching the /docs table.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <h2 className="text-base font-semibold ga-text">v1.6.8 — 2026-12-12</h2>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'CI をグリーン化。残っていた旧アサーション（verify-no-local-notice-note）を現行の信頼カード検証へ置き換え、デスクトップ／モバイル双方の E2E 全 132 件が成功。'
                : 'CI is now green: replaced the final stale assertion (verify-no-local-notice-note) with current trust-card checks so all 132 E2E checks pass on desktop and mobile.'}
            </li>
            <li>
              {isJa
                ? 'v1.6.4 / v1.6.5 のタグと GitHub Release を補完し、サイトの更新履歴と GitHub のリリース一覧を一致させました。'
                : 'Backfilled v1.6.4 / v1.6.5 tags and GitHub Releases so the site changelog matches GitHub releases with no gaps.'}
            </li>
            <li>
              {isJa
                ? 'リリース手順（CI グリーン → タグ → Release → README → /changelog → フッター）を明文化。'
                : 'Documented the release checklist: green CI → tag → Release → README → /changelog → footer check.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <h2 className="text-base font-semibold ga-text">v1.6.7 — 2026-12-12</h2>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'Playwright E2E テストの旧文言アサーションを最新仕様へ更新し、CI 全チェックをグリーン化。'
                : 'Updated Playwright E2E assertions to match v1.6.4+ copy and verification UI so CI passes green.'}
            </li>
            <li>
              {isJa
                ? 'モバイル画面で /create・/verify の 3 ステップ表示が途中で切れないよう縦並び・折り返し表示に改善。'
                : 'Fixed mobile step label truncation in /create and /verify by stacking cleanly on small screens.'}
            </li>
            <li>
              {isJa
                ? '/tutorial の「Works completely offline」表記を「100% ローカル処理」へ統一し、/docs に Lv1〜Lv3 の静的定義表を追加。'
                : 'Unified remaining offline wording in /tutorial and added a static Lv1/Lv2/Lv3 Proof Strength table to /docs.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <h2 className="text-base font-semibold ga-text">v1.6.6 — 2026-12-12</h2>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '「100% offline」「only you can prove」等の残存表現を「100% ローカル処理」「公開鍵による改ざん検出」へ統一。'
                : 'Unified remaining "100% offline" and "only you can prove" copy to "100% local processing" and tamper-evident public-key wording.'}
            </li>
            <li>
              {isJa
                ? 'フッターの Changelog 重複を解消し、バージョン表記（v1.6.6）と /devices リンクを追加。/storage を /vault へ統合リダイレクト。'
                : 'Deduplicated footer Changelog links, added v1.6.6 version display and /devices link, and consolidated /storage → /vault.'}
            </li>
            <li>
              {isJa
                ? '/docs に目次・用語集・トップへ戻るリンクを追加し、/terms に準拠法・利用年齢、/privacypolicy に変更履歴を追加。README.md とバージョンを同期。'
                : 'Added Docs TOC & Glossary, Terms governing law & age requirement, Privacy Policy change log, and synced README.md to v1.6.6.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <h2 className="text-base font-semibold ga-text">v1.6.5 — 2026-12-12</h2>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '検証画面に「証明の強さ（Lv1 署名のみ / Lv2 来歴付き / Lv3 第三者時刻付き）」バッジと、要約コピー・JSON エクスポート・埋め込みバッジ HTML を追加。'
                : 'Added Lv1/Lv2/Lv3 proof strength badges and text/JSON/HTML-embed export on /verify.'}
            </li>
            <li>
              {isJa
                ? '鍵の失効・ローテーション・漏洩対応チェックリストおよび /.well-known/ 公開ガイドを追加。'
                : 'Added key revocation/rotation/leak response checklist and /.well-known/ domain verification guide.'}
            </li>
            <li>
              {isJa
                ? 'QR ローカル生成のコード根拠（src/core/qr/qrGenerator.ts）、紛争・通報手順（/terms）、監査ロードマップ（/about）、送信データ一覧（/privacypolicy）を追加。'
                : 'Added QR local-generation code reference, dispute/report procedure (/terms), audit roadmap (/about), and transmission inventory (/privacypolicy).'}
            </li>
            <li>
              {isJa
                ? 'CI の E2E テスト失敗（フッター更新履歴ボタン）を修正し、package.json・CHANGELOG.md・サイト版のバージョンと日付を統一。'
                : 'Fixed CI E2E failure on footer changelog button and aligned versions/dates across package.json, CHANGELOG.md, and /changelog.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <h2 className="text-base font-semibold ga-text">v1.6.4 — 2026-12-12</h2>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? '「手描き証明」の表現を見直し、AI判定・DRM・法的証明ではない旨を明記。'
                : 'Clarified honest boundaries (not AI detection, DRM, or legal copyright proof).'}
            </li>
            <li>
              {isJa
                ? '運営者情報（/about）、利用規約（/terms）、更新履歴専用ページ（/changelog）、/privacy リダイレクトを追加。'
                : 'Added dedicated /about, /terms, /changelog pages and fixed /privacy redirect.'}
            </li>
            <li>
              {isJa
                ? '※ v1.6.1〜v1.6.3 は内部ステージング用の反復であり、v1.6.4 に統合されています。'
                : 'Note: v1.6.1–v1.6.3 were internal staging iterations consolidated into v1.6.4.'}
            </li>
          </ul>
        </section>

        <section className="ga-card rounded-2xl p-5 sm:p-6 space-y-2">
          <h2 className="text-base font-semibold ga-text">v1.6.0 — 2026-12-03</h2>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm ga-text-secondary">
            <li>
              {isJa
                ? 'Web/PWA + ソース配布（自己ホスト）構成へ一本化。独立した Node / Go オフライン検証 CLI とリリース検証ワークフローを整備。'
                : 'Consolidated distribution to Web/PWA + source self-hosting with independent Node/Go offline verification CLIs.'}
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
          <span>{isJa ? 'GitHub で全履歴（v1.0.0〜 / CHANGELOG.md）を見る' : 'View full CHANGELOG.md (since v1.0.0) on GitHub'}</span>
          <ExternalLink className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        </a>
        <Link to="/about" className="ga-btn-secondary rounded-xl px-4 py-2 font-medium">
          {isJa ? '運営者情報 / About' : 'About'}
        </Link>
      </div>
    </div>
  );
}
