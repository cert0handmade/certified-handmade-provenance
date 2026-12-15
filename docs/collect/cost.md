# Collect 費用台帳・容量予算・無償性試験計画

設計書 v0.2 §0.1・§17・§24 Phase 0 (5, 6) ／ 調査日 2026-12-15 JST ／ 基準 v1.21.1 `1bb98d8a553ccf03782cea5477674ab04096f13b`。公開資料とソースの調査であり、請求監査・デプロイ・公開先への負荷試験ではない。

**公式配布の費用判定：未承認。** ドメイン更新実費、契約、残枠、超過課金・自動移行設定、実際の Functions 起動数は未確認。アカウントや秘密情報にはアクセスせず、設定も変更していない。下記の「0」は許容額・設計上限であり請求実績ではない。

## 年間費用台帳

- 公式：`C = D（既存ドメインの更新実費＋必須税等）+ 新規インフラ + 有料API + 有料配布 + 超過 + その他`。D 以外は**各項 0 円**。寄付との相殺、無料試用からの有料移行、課金トークン、有料代替は禁止。
- 利用者：基本機能の必須支払額は **0 円**。登録・ウォレット不要。端末、回線、電力、任意の保存先・購入・決済手数料は別負担で、無料保証に含めない。
- 第三者：ビルド時間、保存、転送、CPU、リレー操作には負担がある。無料枠は継続契約でも利用許諾の代替でもない。新規 Collect は配布済みコードと端末内 IndexedDB で動かす。既存 Verify の結果を再利用し、作品画像の取得・保存、API 呼出し、公開・同期・自動探索、計測送信は行わない。

| 費目 | 公式許容額 | v1.21.1 の根拠・提供条件と判断 |
|---|---:|---|
| 既存 `certified-handmade.com` | D 円/年、金額未確認 | [配布手順](../../DEPLOYMENT.md)の公式ホスト。新規取得割引でなく次回更新額・通貨・税込額を運営者が確認。別ドメイン購入不要。 |
| 静的配布・PWA・TLS | 0 円 | [Pages 制限](https://developers.cloudflare.com/pages/platform/limits/)の Free は同時 1 ビルド、500 回/月、20 分/回、20,000 ファイル、各 25 MiB まで。[Universal SSL](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/) はフル設定ならルートと直下サブドメインを無償でカバー。実設定は未確認。枠不足なら配布を待つか既存の無償静的環境へ。 |
| Pages Functions、SEO、TSA 中継 | 0 円 | [料金](https://developers.cloudflare.com/pages/functions/pricing/)上、無償・無制限の静的要求は **Functions 非起動時のみ**。Free の起動枠は Workers と合算 100,000 件/日、UTC 0 時更新。Paid では要求数・CPU が対象。下記経路を分離して検証するまで静的扱いしない。 |
| CI・配布物・キャッシュ | 0 円 | [GitHub Actions の料金](https://docs.github.com/en/billing/concepts/product-billing/github-actions)：公開リポジトリの標準ホストランナーは無償。大型・非公開は別条件。Free の目安は成果物 500 MB（Packages と共有）、キャッシュ 10 GB/リポジトリ。時間積算の保存料にも注意。[通常 CI](../../.github/workflows/ci.yml) は npm キャッシュと成果物 7 日保持、[複数 OS](../../.github/workflows/ci-cross-platform.yml) は Linux・Windows・macOS。[CodeQL](../../.github/workflows/codeql.yml) と [TSA 点検](../../.github/workflows/tsa-health.yml) は週次、[リリース](../../.github/workflows/release-source.yml) はタグ時。実行数・分・保存量は未測定。枠超過時は待機またはローカル検査。 |
| OSS・ビルド依存 | 0 円 | [package.json](../../package.json) は MIT、React・Noble 等をローカル同梱。npm の[公開パッケージ](https://docs.npmjs.com/about-public-packages/)と Git SHA 固定の CHM-Exchange 取得に通信・可用性の負担あり。新たな有償 SDK・外部 CDN・フォント不要。再配布条件は下記。 |
| RFC 3161 | 0 円 | [既存 TSA 選択](../../src/core/tsa/endpoints.ts) は同一 origin を優先し、ai.moda にも経路あり。[Function](../../functions/api/tsa.ts) は Sectigo・Open TSA 宛。[Open TSA](https://open-tsa.eu/docs/introduction/) は通常利用で無料・登録不要、独自 CA。Sectigo、ai.moda、CLI の DigiCert を含む他社の無償利用範囲・中継許諾は未確認。Collect からは発行しない。 |
| Nostr | 0 円 | [Proof 候補](../../src/core/nostr/proofRelay.ts) は relay.damus.io、nos.lol、relay.primal.net、relay.snort.social。[既存同期](../../src/core/sync/types.ts)・[TSA](../../src/core/tsa/nostrPublish.ts) の設定とも別扱い。個別の無償書込・保持・認証条件は未確認。**Collect 許可先 0**。既存コードの free 表記や ACK は契約・永続保存の根拠にならない。 |
| IPFS・AT Protocol | 0 円 | [設定](../../src/core/decentralized-fallback/config.ts) は dweb.link、w3s.link、ipfs.io。[IPFS 公共基盤](https://docs.ipfs.tech/concepts/public-utilities/) はベストエフォートで本番の必須経路には不適。w3s.link と [AT Protocol](../../src/core/decentralized-fallback/atprotoProof.ts) の PDS ごとの費用・条件は未確認。CID 生成は保管保証でない。契約ピン留め・自動ミラーなし。 |
| Drive・BYOS | 0 円 | [既存 Google 設定](../../src/core/google/config.ts) に `drive.appdata` と `drive.file`。[Drive API](https://developers.google.com/workspace/drive/api/guides/quotas) の Standard Tier は無償・制限あり。Scaled Tier は 2027-04-01 から日次無償枠超過分を課金予定。実プロジェクトの区分・利用者容量は未確認。Collect は OAuth も外部保存も不要。 |
| 問い合わせ・認証・メール・CAPTCHA | 0 円 | [既存問い合わせ](../../src/core/contact/formspree.ts) の [Formspree Free](https://help.formspree.io/articles/account-management/account-limits.md) は月 50 件から、通知先 2 件まで。履歴表示 30 日は削除期限ではない。Collect のデータを転送せず、専用アカウント・メール基盤等を作らない。 |
| API・DB・画像・常駐処理 | 0 円 | 中央 API、KV/D1/Redis、検索索引、画像バケット/CDN/プロキシ、Durable Objects、Queue、Cron、VPS は新設しない。端末容量不足時は保存失敗を明示し既存データを保持。 |
| 推論・翻訳・テレメトリー・障害ログ | 0 円 | 有料 API・ログ SaaS に依存しない。診断は端末内、外部追跡なし。 |
| 決済・収益分配・拡張登録・ストア・署名契約 | 0 円 | Web/PWA と MIT ソースを維持。有料登録・配布契約なし。購入は任意の外部サービス側で扱い、CHM は課金・送金しない。 |

**依存の照合残件。** [第三者表示](../../THIRD_PARTY_LICENSES.md) の cborg は MIT / Apache-2.0 表記だが、[ロック](../../package-lock.json)の 7.0.0 は Apache-2.0。Web 依存表には `helia`・`@helia/json`・`blockstore-idb`・`multiformats`（ロック上 Apache-2.0 OR MIT）、`fzstd`（MIT）が見当たらない。公開前に配布対象と実ライセンス・著作権・NOTICE を照合する。全推移依存の監査完了とはしない。

### 静的配布の判定方法

[SPA fallback](../../public/_redirects) は `/* /index.html 200`。[ヘッダー](../../public/_headers) の CSP は HTTPS/WSS 通信を許すので無通信の証明ではない。[ルート middleware](../../functions/_middleware.ts) は `context.next()` 後に HTML を判別し、SEO 書換えや欠落 asset の 404 処理を行う。早期 return も起動後である。基準版に追跡済み `public/_routes.json` はなく、[Pages の起動規則](https://developers.cloudflare.com/pages/functions/routing/#functions-invocation-routes) と実際の生成設定の確認が必要。

[ビルド設定](../../vite.config.ts) の `injectManifest` と [SW](../../src/sw.ts) の事前取得・低帯域時の絞り込み・`/assets/` キャッシュ・ナビゲーションを含めて測る。既存 `/share-target` の画像一時受け渡しは Collect の保存経路ではない。流用も削除もしない。

Z05 は基準版と変更版を同じ管理下ルーターで配信し、入口でパス別の起動回数を数える。`/verify`、`/collect` 直アクセス・再読込・SPA 遷移、`?hl=ja`、JS/CSS、SW、欠落 asset、対照 `/api/tsa`（上流モック）を初回・再訪・低帯域別に比較。ブラウザ要求数と edge 実行数を分け、既存 SEO・404・TSA の回帰も判定する。ローカル静的サーバーでの成功だけでは合格にしない。

配布停止時は手元のタグ・ロック・依存キャッシュ・検証済みハッシュを使い、Node.js 22、`npm ci`、`npm run build`、`dist/` を HTTPS・SPA fallback・必要ヘッダー付きで別ホストのルートに配布する。サブパスは base・SW scope を別途検証。現行配布はソースのみで、依存取得なしの再ビルドは保証しない。別 origin に IndexedDB は移らないため事前の可搬バックアップが必要。

## 容量と通信予算

**今回の上限**：端末内の Bookmark と WorkReference は canonical 各 1,024 B、既存 Proof は 2,048 B まで。Proof 本体は digest で重複排除。1 万作品すべて別で各上限なら 40,960,000 B（索引・展示室・履歴・DB 管理領域は別）。1 万件で追加 P95 300 ms 以下を目標、10 万件は拡張試験。作品画像・公式サーバー上の利用者データ各 0 B、Collect 操作による通信 0 件・0 B。初回静的配布と再訪差分は別計上（月間転送量 ≈ 初回数 × 初回圧縮量 + 再訪数 × 差分）。

### 既存オンライン Proof の wire 計測

[暗号包絡](../../src/core/nostr/onlineProof.ts) と [送信形式](../../src/core/nostr/proofRelay.ts) に合わせ、固定長部分を同長のダミーにした。以下を Node.js で実行し UTF-8 の EVENT コマンド長を測定した。実鍵・実データ・外部接続なし。暗号処理、署名検証、ネットワーク転送の実測ではない。

```js
for (const n of [1, 512, 1024, 2048]) {
  const h = '0'.repeat(64);
  const content = Buffer.alloc(n + 12 + 16).toString('base64url'); // nonce + tag
  const event = { kind: 30078, created_at: 1800000000,
    tags: [['d', h], ['t', 'certified-handmade-online-v1']],
    content, pubkey: h, id: h, sig: h + h };
  const bytes = new TextEncoder().encode(JSON.stringify(['EVENT', event])).byteLength;
  console.log(n, content.length, bytes, 4 * bytes);
}
```

| Proof B | content B | EVENT B/送信 | 4 先に各 1 回なら B |
|---:|---:|---:|---:|
| 1 | 39 | 504 | 2,016 |
| 512 | 720 | 1,185 | 4,740 |
| 1,024 | 1,403 | 1,868 | 7,472 |
| 2,048 | 2,768 | 3,233 | 12,932 |

時刻 10 桁の場合。4 先分は試算であり、読戻し、ACK、別 lookup、再送、WebSocket フレーム、TLS/TCP は別。既存の 2 先確認を変更しない。新規 Collect の暗号化 wire は送信機能がなく `NOT_MEASURED`。この表から将来の同期サイズを推定して合格にしない。

### 将来の外部通信案（未承認・今回の許可量ではない）

- Locator 署名込み 2,048 B、目録 Entry 1,024 B、署名込み Root/Page・同期差分平文・checkpoint 各 4,096 B まで。外部イベントは padding、暗号、Base64、署名、JSON を含め上記 `bytes` で 8,192 B と宛先上限の小さい方まで。格納前・復号後ともスキーマと実バイト数を検査し、超過時は拒否。署名対象を切り詰めない。
- 明示操作のみ、既定 OFF。選択済み無料先最大 2、並列 2、10 秒で打切り・取消可。読取 256 KiB かつ 64 イベント/操作まで。続きは手動。巡回・再ピン 0。
- 全宛先合算で端末ごと直近 24 時間 **65,536 B かつ 16 試行**。宛先ごとに予約し、認証・失敗・再送（最大 2 回、総予算内）も消費。例：8 KiB を 2 先に送ると 4 組でバイト枠を使い切る。IndexedDB トランザクションでタブ間の二重予約を防止し、時計逆行では枠を戻さない。既存 Proof・CHM-SYNC-v1 とは分離する。
- [NIP-11](https://github.com/nostr-protocol/nips/blob/master/11.md) は任意の自己申告。規約、料金、認証、保持、長さ・タグ・購読・レート制限を確認し、欠落・不明・支払要求は送信禁止、制限到達は保留。別鍵量産・無断ミラー禁止。停止時はローカルと可搬ファイルへ戻し、未解決を検証済みとしない。

## Z01〜Z32 試験計画

この表は実行結果ではなく、初期状態は全件 `NOT_RUN`。運＝運営者による確認、端＝ローカル版、既＝既存回帰、将＝該当機能の採用前に追加検証。未提供の機能を合格扱いしない。外部先はモック、データは合成、ストレージは隔離プロファイルを使い、実課金・公開投稿・負荷試験は行わない。

| ID | 区分 | 手順と合格条件 |
|---|---|---|
| Z01 | 運 | 年間明細を台帳各項と突合。既存ドメイン更新と必須税以外の必須支出なし。 |
| Z02 | 端 | Functions なしで静的成果物から直接起動し、収集・再表示できる。 |
| Z03 | 端 | 新規プロファイルで登録せず収集・整理・書き出しまで完了。 |
| Z04 | 運 | 実契約・制限超過時の設定を確認。有料 SKU、自動課金・昇格・有料代替なし。 |
| Z05 | 運 | 上記ルート別の起動数差分を記録。Collect 必須動作に新規 Functions 起動なし。 |
| Z06 | 端 | 外部 API をすべて遮断。AI・翻訳・画像プロキシ・中央 DB なしで動作し、呼出し試行なし。 |
| Z07 | 端 | Verify 解決後に観測開始し追加・Undo。HTTP、WS、Beacon、SW 経由を含め Collect の追加通信 0 件。 |
| Z08 | 端 | Bookmark の canonical 1,024 B 境界を検査。上限以内の正規入力は通し 1,025 B は拒否。 |
| Z09 | 既 | 旧 QR・v1/v2/v3 のベクトルを再検証。Proof 上限 2,048 B を維持し超過拒否。 |
| Z10 | 将 | 最大平文を実暗号化・署名し EVENT 全体を計測。8,192 B または宛先制限を 1 B でも超えれば送信前拒否。 |
| Z11 | 端 | 日本語・絵文字・長い URL を境界に配置。文字数でなく UTF-8 実長で判定。 |
| Z12 | 端 | 画像・data URL・SVG・圧縮画像・未知 Blob を入力と取込に混入。保存・転送なし。 |
| Z13 | 将 | 過大な暗号文、復号後の過大データ・未知型を注入。上限を前後で検査し DB 無変更。 |
| Z14 | 端 | 同一 Proof を複数展示室へ追加し本体 1 件、関連のみ増加。 |
| Z15 | 将 | NIP-11 欠落・不正・料金不明を模擬。自動書込 0 件。 |
| Z16 | 将 | 支払い必須・拒否 ACK を返す。送信停止、決済なし、端末データ保持。 |
| Z17 | 将 | 429・容量不足・無料枠拒否で保留。課金や別鍵・別先への迂回なし。 |
| Z18 | 将 | タイムアウト連続時に再送 2 回以下、失敗分も全先合算。上限到達後は試行なし。 |
| Z19 | 将 | 同一 origin の 2 タブから残り 1 枠を同時予約。成功は片方だけ。 |
| Z20 | 将 | 消費後に時計を戻し再起動。直近の消費が消えず再送不可。 |
| Z21 | 既 | 異なるリレーの ACK＋読戻し成功が 0・1・2 先の各場合を比較。2 先未満は短縮 QR 発行失敗。 |
| Z22 | 端 | 全リレー停止でも一覧・保存済み Proof 検証・書き出し可。未取得は未解決。 |
| Z23 | 端 | 主経路失敗時も私有情報の IPFS・AT Protocol への送信や自動複製なし。 |
| Z24 | 将 | 循環する目録と未解決参照を渡す。既訪問先を再探索せず時間・件数・転送量上限で停止。 |
| Z25 | 将 | リレー削除後に旧版を再配信。新しいローカル状態を消去・巻戻ししない。 |
| Z26 | 端 | 書込時に QuotaExceededError・abort を注入。成功表示なし、既存データ保持・読出し可。 |
| Z27 | 端 | 公式ホストを遮断し事前保存した成果物を別 origin で配布。ファイル復元・独立検証可。 |
| Z28 | 端 | 追加・例外・再読込・書き出し後の IndexedDB、Cache Storage 差分、出力、送信記録に作品画像なし。 |
| Z29 | 端 | 画像配信元を遮断しても参照カードが残る。取得・再投稿・プロキシなし。 |
| Z30 | 将 | 手描きと AI 双方で同条件の安全な外部販売導線を模擬。CHM 利用料・決済仲介なし。 |
| Z31 | 端 | 費用表示を確認。端末・通信・BYOS・購入費・第三者負荷を無償保証に含めない。 |
| Z32 | 運 | 配布先の無償終了を想定。課金移行なしでセルフホストと可搬復元の手順を説明・再現できる。 |

記録単位は対象 SHA、日時、端末・ブラウザ、試験 ID、手順、期待値、実測、判定、証跡。実装版の canonical 長・DB 増分、初回圧縮量・再訪差分、1 万件検索時間、通信件数・送受信量・失敗数、edge 起動数は別途実行記録で補う。未測定値は `NOT_MEASURED`。契約の確認者・確認日・課金停止条件は運営者が機密を含めず記録する。必須費用の不明・超過が残る間は公式公開を承認しない。任意経路の不成立を理由に安全制約を緩和せず、当該機能を無効のままにする。
