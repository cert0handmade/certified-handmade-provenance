# CHM Collector — Chrome 106+ (Manifest V3)

Chrome Web Store 申請向けの構成です。Manifest V3、最小権限（`activeTab` / `scripting` / `storage` / `contextMenus`）、**任意のサイト単位アクセス**（`optional_host_permissions`。ユーザーがポップアップの緑のスイッチをオンにしたときだけ、その HTTPS サイトへのアクセスを要求）、`_locales` による14言語対応、16/32/48/128 px アイコンを含みます。ストア申請用の説明・権限根拠は [STORE.md](./STORE.md) を参照してください。

## 使い方

1. `chrome://extensions` で「デベロッパー モード」をオンにし、「パッケージ化されていない拡張機能を読み込む」でこの `connectors/chrome` フォルダーを選択。ビルド不要です。
2. 公開 HTTPS 作品ページで拡張機能を開きます。ポップアップに現在のサイトドメインと緑のスイッチが表示されます。スイッチをオンにすると、そのサイトへのアクセス許可を Chrome に求め、許可後に画像のブックマークボタンを自動表示します。オフにすると表示を止め、サイトへのアクセス許可も解除します。サイト全体の許可を与えずにこのページだけ表示したい場合は「このページだけに付箋を表示」を使います（`activeTab` による一時的な注入）。
3. 画像にマウスを置くか Tab キーで移動し、右上の青い付箋をクリック、または Enter。タッチ端末では表示中に直接選択できます。画像または動画を右クリックして「CHMに収集」も可能です（バッジ `+1` はキュー登録、`URL` は投稿のみ、`!` は失敗）。
4. 「キューに登録」はまだギャラリー保存ではありません。付箋で新規登録した分のみ、ギャラリーへの送出前なら「取り消す」が使えます。ツールバーから「ギャラリーを開く」を押し、開いたギャラリータブで拡張機能アイコンをクリックすると、ポップアップが `activeTab` でリレーを注入し、キューをギャラリーへ同期します。既存のギャラリー項目は取り消しの対象外です。
5. 画像に付箋が出ないページや、作品ページの代表画像を登録したい場合は、ツールバーのポップアップで「このページのプレビューを保存」を押します。ページの再生可能な動画ソース、`og:image` / `twitter:image` / `image_src` メタデータ、動画の `poster` を読み、安全な公開 URL として検証できた場合にキューへ登録します。検証できない場合は作品ページのみ登録します。DeviantArt の公開 CDN 画像 URL は `token` クエリ付きでも、既知の Wixmp CDN ホスト・画像パス・トークン内容が一致する場合に限り保存できます。ギャラリーを開くと保存されます。
6. **ギャラリー設定** の「ギャラリーの場所」で **公式（certified-handmade.com）** と **セルフホスト** を切り替えられます。セルフホストを選ぶ場合は HTTPS のオリジン（例: `https://gallery.example.com`、ローカル開発に限り `http://localhost:5173`）を入力し、「このギャラリーを使う」を押します。ホスト権限の承認は不要です。設定後に「ギャラリーを開く」で選択したドメインの `/collect` を開き、そのタブで拡張機能アイコンをクリックして同期します。Web アプリ側は自ホストのオリジンで Collector ブリッジを動作させます（同じブラウザープロファイル・同じ拡張機能を使用）。

## 制約と復旧

- 上位ページの `img`（`picture` 内を含む）が対象です。縦横いずれかが 120 px 未満の画像やアイコン・広告・アバターらしい要素には自動表示しません。CSS 背景、canvas、iframe は対象外です。表示できない場合は右クリックまたはギャラリーの手動登録を利用してください。
- 保存するのはリンクです。画像本体は読み直さず、フォームや Cookie も読みません。署名・トークンを含むと判定した画像、長すぎる画像 URL、blob/data は投稿 URL のみに切り替えます。ただし DeviantArt の公開 CDN 画像 URL（`images-wixmp-*.wixmp.com` / `wixmp-*.wixmp.com` の画像パスと、そのパスに紐づく `token`）は例外として保存できます。投稿自体が非公開 URL と判定された場合や長すぎる場合は登録しません。URL 判定では認証の要否や個人情報をすべて検出できません。公開作品以外には使わないでください。
- 送信待ちのリンクと操作識別子は暗号化せず拡張機能のローカル領域に保存します（最大 1,000 件、容量制限あり）。拡張機能を削除すると未反映分は失われます。失敗したら空き容量を確認し、付箋の「再試行」またはギャラリーの再読み込みを行ってください。ギャラリー側に対応版が配信されていない場合は反映されません。
- Pixiv の作品ページから取得した `i.pximg.net` の直リンクは、ギャラリー表示時に Pixiv 公式の埋め込みプレビュー（`embed.pixiv.net`）へ解決されます。元画像の hotlink 制限は迂回しません。Pixiv のページ URL を手動登録する場合も、画像 URL 欄は空欄のままにしてください。
- ページプレビューが取得できるかどうかは、各サイトのメタデータ公開状況と権限によって異なります。DeviantArt はブラウザーからの直接取得（CORS）を許可していないため、ギャラリーの「画像プレビューを取得」ではなく、DeviantArt の作品ページでこの拡張機能の「このページのプレビューを保存」を使ってください。ArtStation / Behance / Instagram / Tumblr なども同様に実機確認が必要です。メタデータがないページでは「見つかりません」と表示され、何も登録されません。
- ChatGPT / Claude / Gemini / Grok / DeepSeek / Copilot / Poe / Perplexity などの非公開 AI チャット URL では、ページプレビューと付箋表示を無効にしています。右クリックや既存の付箋からの登録もワーカー側で拒否します。ログインやアクセス制限を回避する処理は行いません。公開共有 URL は通常のページとして扱います。
- 直接の動画 URL や GIF を登録した場合、ギャラリーでは ▶ 付きのプレースホルダーカードになり、クリック／タップするまでメディア本体を読み込みません。クリック／タップするとライトボックスで URL 元のリソースを取得し、GIF はアニメーション再生、動画は再生します。HLS などのストリーミングや DRM 保護、ブラウザー未対応のコーデックは再生できません。

## Local protocol and verification

The extension never fetches images or calls a backend. The popup opens the configured gallery only on request. The default is `https://www.certified-handmade.com`; a self-hosted HTTPS origin (or localhost for development) can be selected in the popup without a host-permission prompt. **No `host_permissions` or static `content_scripts` are declared.** `optional_host_permissions` contains only `https://*/*`, and a specific origin is requested only when the user turns on the green site switch. Turning the switch off unregisters the content script, stops existing overlays, and removes the permission. Without the switch, all page access uses `activeTab` after an explicit user action: the popup injects the overlay, reads page-preview metadata, or injects the gallery relay into the configured `/collect` tab when the user opens the popup there. Only a dedicated isolated script on the top-level configured `/collect` can relay a pull or an ACK. Both sides check the current path, exact origin and source. **This is not protection against same-origin XSS.** No key, token or complete gallery is transferred.

Protocol v1 uses UUIDv4 request IDs. `HELLO` starts or resumes draining. `PULL_CAPTURES` returns `CAPTURE_BATCH` (≤100 entries, ≤256 KiB JSON including envelope). Only after the IndexedDB transaction commits does the page send `ACK_CAPTURES` with the exact ordered IDs. `ERROR`, worker suspension or lost ACK leaves the queue intact. A fresh pull establishes a new document-bound delivery; durable receipts prevent replay from restoring deleted items.

From the repository root after installing dev dependencies:

```sh
node connectors/chrome/sync-url.mjs  # after editing src/core/collect/url.ts
npm test -- tests/unit/collector.test.ts tests/unit/collectorBridge.test.ts tests/unit/collectorBridgeSelfHost.test.ts tests/unit/collectorManifest.test.ts tests/unit/collectorSite.test.ts tests/unit/collectorPopup.test.ts
node tests/collector-chrome.mjs      # requires Playwright's full Chromium
```

The smoke test uses a disposable profile, the real unpacked extension and intercepted HTTPS fixtures. Independently check popup injection, gallery sync, context menus and touch on target devices.

Chrome API references: [messaging](https://developer.chrome.com/docs/extensions/develop/concepts/messaging), [scripting](https://developer.chrome.com/docs/extensions/reference/api/scripting), [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab), [storage](https://developer.chrome.com/docs/extensions/reference/api/storage), [context menus](https://developer.chrome.com/docs/extensions/reference/api/contextMenus), [i18n](https://developer.chrome.com/docs/extensions/reference/api/i18n).
