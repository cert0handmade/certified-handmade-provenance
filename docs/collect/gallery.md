# `/collect` 画像ギャラリー・Collector・暗号化バックアップ 運用・検証ドキュメント

本ドキュメントは、Certified Handmade (`/collect`) を画像主体のコレクション画面へ非破壊拡張した開発ブランチ (`feature/collect-image-gallery`) の実装範囲、権限・プライバシー境界、復旧・ロールバック手順、検証結果、および残工程を記録します。

- 任意の Chrome 拡張: [Chrome Collector README](../../connectors/chrome/README.md)
- 暗号化バックアップ仕様・復元手順: [chmsave 仕様](chmsave.md)
- プライバシー詳細: [PRIVACY.md](../PRIVACY.md)

---

## 1. 実装状況・監査対照表

| 領域 | 状態 | 内容・備考 |
|---|---|---|
| 既存の検索・展示室・署名再検証・平文 JSON 復元 | 既存維持 | 既存の `chm-collect-v1` データ、署名検証、鍵管理、GalleryDeck Vault を非破壊で維持 |
| `/collect` 画像ギャラリー UI | 実装済み | 3 列レスポンシブ組版、ホスト別画像許可（初期は全遮断）、全停止、`no-referrer` + lazy/async 読み込み、失敗時フォールバック・再試行、ネイティブ `<dialog>` ライトボックス、作者順並び替え、詳細編集、手動 URL 確認、複数選択削除＋Undo（日英対応） |
| 保存層 (`chm-collect-v1` DB v3) | 実装済み | `imageUrl` 任意追加（URL 行限定、機密 URL 拒否）、`pageUrl + imageUrl` 重複判定、UUIDv4 キャプチャ受領レシート、`importCaptures` / `removeItems` / `restoreItems` の原子的トランザクション |
| Chrome Collector 拡張 (`connectors/chrome/`) | 実装済み（ローカル検証） | MV3 最小権限、`activeTab` によるページ単位注入、サイト別オプトイン登録/解除、アバター除外、`picture`/`currentSrc` 優先、ローカルキュー保持、正規 `/collect` (`https://www.certified-handmade.com/collect`) での保存完了 ACK によるキュー消去、URL ポリシー自動同期とドリフト検知テスト |
| 暗号化バックアップ (`.chmsave`) | 実装済み | Web Crypto (PBKDF2-SHA256 + AES-256-GCM) + gzip 圧縮、固定テストベクター（Python 独立生成 2 件）検証、復元前プレビュー＋非破壊マージ（既存項目を上書きしない）。展開後上限 20 MiB、暗号文上限 64 MiB、ヘッダ上限 4 KiB |
| Google Drive 連携 / クラウド同期 / アカウント | 未実装（仕様外・禁止） | 本ブランチではアカウント・新サービス・画像アップロード・テレメトリ・Drive OAuth 連携は一切追加していません。端末移行は `.chmsave` の手動受け渡しで代替します |
| 実機ブラウザ・ストア申請 | 未実施 | サイト別オプトイン権限ダイアログ、ネイティブ右クリックメニュー、タッチ操作の実機 QA、Chrome Web Store 申請は未実施。本番サイトへの反映は段階的に実施 |

---

## 2. 利用・操作手順

1. **ギャラリーへの追加 (`/collect`)**
   - 「作品を追加」から公開 HTTPS の作品ページ URL と（任意で）画像 URL を入力し、内容を確認して保存します。アカウントや署名は不要です。
   - 画像 URL には作品ページ URL ではなく、画像ファイル自体の URL を入力します。作品ページ URL を画像 URL に指定した場合は保存前にエラーになります。
   - Pixiv の作品ページ（`https://www.pixiv.net/artworks/...`）は、画像 URL を空欄にすると公式の埋め込みプレビュー画像（`embed.pixiv.net`）を表示します。Chrome Collector が取得した `i.pximg.net` の直リンクも、作品ページが Pixiv の場合は同じ公式プレビューへフォールバックします。Pixiv の元画像直リンクは referrer 制限で表示できない場合がありますが、制限は迂回しません。
   - 画像 URL が空の作品や、作品ページ URL が誤って画像 URL に保存されている作品には「画像プレビューを取得」ボタンが表示されます。クリックすると作品ページまたは公開 API へ直接接続し、取得した画像 URL を保存します（Pixiv は公式 Embed、Misskey / Mastodon / Bluesky は各公開 API、その他は OGP / Twitter Card の `og:image` 等を利用）。
   - 画像プレビュー取得はサイト側の CORS 許可や仕様変更の影響を受けます。ArtStation / DeviantArt / Behance など直接取得できないサイトは、Chrome Collector の「このページのプレビューを保存」でページの画像メタデータ収集を試せます（サイト側の CORS、メタデータの有無、署名付き URL の拒否により取得できない場合があります）。
   - SNS は、X / Twitter の投稿ページメタデータ、Misskey / Mastodon / Bluesky の公開 API に対応しています。YouTube の動画 URL は公式サムネイル URL を生成します。Instagram / Facebook / Threads / TikTok / Tumblr / Pinterest / Reddit などは、Chrome Collector の「このページのプレビューを保存」でページのメタデータ（`og:image` / `twitter:image` / `image_src` や動画の poster）を収集できる場合があります。ログイン必須・年齢確認・CORS 制限・署名付き URL のサイトは利用できないことがあります。
2. **外部画像の表示許可**
   - 初期状態では外部画像への通信を行いません。カード上の許可ボタンで配信元ホスト単位に許可すると、その画面を開いている間のみ該当ホストの画像を表示します。「すべての画像を停止」またはホストタグの `×` で即座に表示を止められます。
   - ギャラリー上部の **「すべてのサムネイルを許可 / Allow all thumbnails」** トグルをオンにすると、その時点で表示対象の全画像配信元を一括許可し、オンにしている間は新しく追加・取得されたサムネイルの配信元も自動で許可します。この設定は画面を離れるとリセットされます。個別ホストの `×` や「すべての画像を停止」を押すとトグルは解除されます。
3. **Chrome Collector（任意）**
   - 導入と利用方法は [connectors/chrome/README.md](../../connectors/chrome/README.md) を参照してください。正規 `/collect` タブを開くと、拡張の待ち行列にある作品が IndexedDB へ保存され、保存確認（ACK）後に拡張側から消去されます。
4. **暗号化バックアップと復元**
   - 「バックアップ・移行」から 12 文字以上のパスフレーズを設定して `.chmsave` をエクスポートします。復元時はファイルとパスフレーズで差分プレビューを確認したうえでマージできます。

---

## 3. 権限・プライバシー・セキュリティ境界

- **CSP と同意ゲート**: 外部画像表示のため `public/_headers` および `scripts/serve-dist.mjs` の `img-src` を `'self' blob: data: https:` へ拡張しています。これは SPA 全体に適用されるため、外部画像通信の抑止はネットワークサンドボックスではなく `/collect` 画面側の同意ゲート（アプリコード）に依存します。
- **通信特性**: 画像リクエストは `referrerPolicy="no-referrer"` を付与しますが、IP アドレス・リクエスト URL・ブラウザの既存 Cookie やリダイレクト先、DNS 変化、ブラウザキャッシュまでは完全には遮断できません。許可解除は以降の表示を止めるものであり、過去の通信は取り消せません。
- **保存データの平文性**: IndexedDB (`chm-collect-v1`) および Chrome 拡張のローカルキューは平文で保存されます。`.chmsave` が暗号化するのは書き出したバックアップファイルのみです。
- **画像プレビューの取得通信**: 「画像プレビューを取得」はユーザーが明示的に押したときだけ、作品ページまたは公開 API に接続します。認証情報（Cookie / Credentials）は送らず、リファラーも送りません。取得するのは画像 URL と最小限の公開メタデータで、画像本体は保存しません。ページ側の CORS 制約により取得できないサイトがあります。
- **Chrome Collector のページプレビュー**: 拡張機能の「このページのプレビューを保存」は、開いているページの `og:image` / `twitter:image` / `image_src` メタデータと動画の `poster` だけを読み、安全な公開画像 URL として検証できた場合にローカルキューへ登録します。検証できない場合は作品ページのみを登録します。ページ全体の HTML やフォーム、Cookie は取得・保存しません。権限は `activeTab` による明示操作時のみで、サイト別の常時権限は自動表示を選んだ場合だけ付与されます。
- **画像本体の非保存**: エクスポート・バックアップには URL とメタデータのみを含み、リモート画像のピクセルデータは含みません。

---

## 4. オリジン別復旧とロールバック時の注意

- **IndexedDB バージョン移行 (DB v3)**: 本ブランチでは `chm-collect-v1` のスキーマバージョンが v3 に上がります。ブラウザの IndexedDB はダウングレードできないため、旧バージョンのアプリへ単純に戻すと既存 DB を開けなくなる場合があります。
- **旧形式 JSON との互換性**: 旧アプリのインポート処理は `imageUrl` フィールドを受け付けないため、ロールバック前に必ずバックアップを取得してください。
- **復旧手順**:
  1. 事前に `.chmsave` または平文 JSON をエクスポートして別媒体へ退避します。
  2. 別オリジンや別プロファイルへ移行する場合は、移行先の `/collect` で `.chmsave` を読み込み、プレビュー確認後にマージします。
  3. 拡張機能をアンインストールすると未送信キューは失われます。事前に正規 `/collect` を開いてキューを消化してください。

---

## 5. 検証結果（開発ブランチ・ローカル環境）

- **変更前ベースライン**: 91 テストファイル / 560 テスト通過（`52e525c`）
- **単体・統合テスト (`npm test -- --maxWorkers=2 --testTimeout=20000`)**: 97 テストファイル / 602 テスト通過
- **型チェック・静的解析 (`npm run typecheck && npm run lint`)**: エラーなし
- **ブラウザ E2E (`npm run test:e2e -- collect.spec collectGallery.spec --workers=2`)**: 30 テスト通過（Desktop Chromium / Mobile Chromium Pixel 7）
- **Firefox ギャラリーE2E (`CHM_TEST_FIREFOX=1 npm run test:e2e -- collectGallery.spec --workers=2`)**: 12 テスト通過（Desktop Chromium / Mobile Chromium / Desktop Firefox）
- **アクセシビリティ監査 (`npm run test:e2e -- a11y.spec --workers=2`)**: 20 テスト通過
- **Chrome 拡張実ブラウザスモーク (`node tests/collector-chrome.mjs`)**: Unpacked 拡張を Chromium に読み込み、ページプレビューのメタデータ収集、ポップアップからの `activeTab` 注入、アバター除外、`picture`/`currentSrc` 取得、キーボード操作・Undo、正規 `/collect` への保存と ACK によるキュー消去、想定外リクエストなしを確認
- **再起動・ACK 欠損リプレイ検証**: 永続プロファイルで 6 件の合成キューを投入し、再起動 1 回目で `ACK_CAPTURES` を意図的に欠損させた際にギャラリー 6 件・キュー 6 件残留、再起動 2 回目のリプレイで ACK 受理・キュー 0 件・重複なし（6 件維持）を確認
- **1 万件合成 IDB 計測**（手動インポートではなく IndexedDB への合成シード、URL 行のみ）:
  - Desktop Chromium: 描画 `5972 ms` / ヒープ `28.6 MiB` / 検索 `1076 ms` / 暗号化書き出し `7233 ms` (`483,192 bytes`)
  - Mobile Chromium (Pixel 7): 描画 `6745 ms` / ヒープ `21.4 MiB` / 検索 `773 ms` / 暗号化書き出し `5599 ms` (`483,321 bytes`)
  - Desktop Firefox: 描画 `5056 ms` / ヒープ 未計測（CDP 非対応） / 検索 `659 ms` / 暗号化書き出し `4738 ms` (`499,126 bytes`)

---

## 6. 残工程と費用

- **残工程**:
  1. 実機 Chrome / Firefox / モバイル端末での手動 QA（サイト別オプトイン権限ダイアログ、右クリックメニュー、タッチ操作、実サイトでの画像リダイレクト・403 挙動）
  2. Chrome Web Store 申請用アセット・プライバシー申告準備（ストア申請は未実施）
  3. 本番反映後の実ブラウザー確認と、残りの実機 QA（本番サイトへの反映は実施済み）
- **追加費用**:
  - 今回の実装・検証による新規クラウド利用料・API 費用は **0 円**（すべてローカルブラウザ・静的配信前提、外部サービス追加なし）。
  - 将来 Chrome Web Store へ公開する場合のみ、開発者登録料（初回 $5 USD）が別途必要です。
