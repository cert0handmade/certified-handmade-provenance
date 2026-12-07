# Certified Handmade — 改善点網羅＆耐障害性（低速回線・多層フォールバック）設計書

**対象プロジェクト:** Certified Handmade (`cert0handmade/hand-drawing-art-DRM-Toolkit`)  
**作成日:** 2026-12-04  
**ステータス:** Partially Implemented（Phase 1〜3 の主要基盤は実装済み。後続の全体改善は [`docs/IMPROVEMENTS-DESIGN-2026-12.md`](./IMPROVEMENTS-DESIGN-2026-12.md) を参照）

---

## 1. 目的と設計原則

本設計書は、これまでに洗い出したサイト・コードベース・ドキュメントの改善点を網羅的に整理し、あわせて以下の 2 つの耐障害性機能を実装するための設計指針を定める。

1. **適応型・低速回線（Dial-up / Lite）モード**: 通常回線でのフル体験を損なわず、56kbps ダイヤルアップ・128kbps 通信制限・即売会会場の混雑回線でも確実に動作させる。
2. **Nostr 障害時の多層フォールバック**: Nostr 無料リレー群が万が一全滅・遮断された場合でも、作品証明の発行・検証およびデバイス同期を継続できるようにする。

### 遵守すべき Core Principles（不変条件）
- **維持費ドメイン代のみ・ユーザー費用 ¥0**（有料 API・バックエンドサーバー・クラウド DB を一切増やさない）
- **No Blockchain / No NFT / No Crypto Wallets**
- **100% ブラウザ完結（ローカルファースト）** — 作品のピクセルデータ・作業ファイル（`.psd`/`.clip` 等）・秘密鍵は一切外部送信しない
- **同意なき外部通信ゼロ（Waku 除去の教訓）** — 過去の Waku 実装で発生した「デフォルトブートストラップによる未開示 DoH（`dns.google`）や勝手なピア接続」を絶対に再発させない。外部接続先はすべて明示的なユーザー同意（オプトイン）と CSP の管理下に置く
- **メインバンドルへの影響ゼロ** — すべてのフォールバック・追加輸送層は動的 `import()` で遅延読み込みする

---

## 2. 今回洗い出した改善点マスターリスト

### Phase 1：整合性・ドキュメント・SEO の即時修正（優先度：高）

| # | 領域 | 対象ファイル | 課題 | 修正方針 |
| --- | --- | --- | --- | --- |
| 1-1 | ドキュメント | `DEPLOYMENT.md` | Google OAuth スコープが旧 `drive.file` のまま（実コード `src/core/google/config.ts` は `drive.appdata`） | `drive.appdata` へ修正し、セルフホスト時の設定ミスを防止 |
| 1-2 | SEO / 静的シェル | `scripts/generate-seo-pages.mjs` | `/storage`・`/scanner` が `ROUTES` に未登録。`verify` / `tutorial` に旧「完全オフライン」表記が残存 | `/storage`・`/scanner` を追加し、説明文を現行の local-first + Nostr 仕様に統一 |
| 1-3 | 多言語 SEO | `scripts/generate-seo-pages.mjs`, `index.html` | JSON-LD `inLanguage` は 13 言語あるが `hreflang` / `sitemap.xml` は 5 言語のみ | 全 13 言語（`en, ja, zh-CN, zh-TW, ko, ru, uk, es, fr, de, pt, it, ar`）へ拡張 |
| 1-4 | 構造化データ | `index.html` | JSON-LD 内の `description`・`FAQPage` に v1.5 以前の `offline digital proof` 表記が残存 | v1.6.0 の実仕様（ローカル署名＋新規 QR は軽量証明のみ Nostr 同期＋レガシーはオフライン検証）へ統一 |
| 1-5 | 多言語コピー | `src/i18n/*.ts` | 13 言語の Privacy Policy・案内文に「署名と検証は 100% オフライン」記述が残存 | GDPR / Google Limited Use 開示と実仕様が完全一致するよう棚卸し・統一 |
| 1-6 | セキュリティヘッダー | `public/_headers` | `Strict-Transport-Security` 未記載、廃止済み `interest-cohort=()` が残存 | HSTS ヘッダー追加、廃止ディレクティブ整理 |

※ SNS 公式アカウント群（GitHub プロフィール README および `index.html` の `sameAs`）は検索エンジン向け SEO・エンティティ紐付け用途として維持する。

---

### Phase 2：適応型・低速回線（Dial-up / Lite）モードの独自実装（優先度：高）

#### 2.1 背景と現状ボトルネック
- `index.html`（gzip 5.2 kB）・`index.css`（gzip 20 kB）は既に軽量だが、初回 JS（`vendor` + `index` ≒ gzip 223 kB）と **PWA Precache（112 ファイル / 3.89 MiB）** が低速回線時の帯域を圧迫する。

#### 2.2 検知・切替ロジック（`src/core/network/lowBandwidth.ts` 新設）
1. **自動検知**:
   - `navigator.connection?.saveData === true`
   - `navigator.connection?.effectiveType` が `'slow-2g'` または `'2g'`
   - `navigator.connection?.downlink < 0.25`（Mbps）
2. **手動切替・URL 指定**:
   - クエリ `?lite=1`（強制 ON） / `?lite=0`（強制 OFF）
   - `localStorage` キー `chm_low_bandwidth_mode`（`'auto' | 'on' | 'off'`）
   - ヘッダーまたはフッターにワンクリック切替トグルを配置（Safari / Firefox 等 Network Information API 非対応環境向け）。

#### 2.3 低速モード時の動作仕様（通常回線には影響なし）
| コンポーネント | 通常回線 | 低速回線（Lite）モード |
| --- | --- | --- |
| **Service Worker (`src/sw.ts`)** | フル PWA Precache（またはコアのみ） | **一括 Precache をスキップ**し、アクセスしたページ・アセットのみオンデマンドキャッシュ（ランタイムキャッシュ） |
| **UI 描画** | フルアニメーション・ぼかし演出あり | `data-chm-lite="true"` を `<html>` に付与し、`animation: none`・`backdrop-filter: none`・画像遅延読み込みを適用 |
| **Nostr 通信** | 複数リレー同時接続・いいね取得あり | いいね（NIP-25）等の補助通信を停止。署名発行・検証の必須通信のみ最小リレー数＆延長タイムアウト（20s）で実行 |
| **PWA Precache 全体の見直し** | `vite.config.ts` で 112 ファイル一括 | 通常時でも使用頻度の低い言語チャンク（`others-bundle` 等）を Precache 対象外とし、初回通信量を大幅削減 |

#### 2.4 極限 56kbps 用フォールバックページ（`public/lite.html` → `/lite`）
- React バンドル（223 kB gzip）すらダウンロードが困難な極限環境向けに、**総サイズ 10 kB 未満の素の HTML + 最小インラインスタイル**で構成された `/lite` を用意。
- できること：ツール概要、3 ステップ手順、`#proof=` / `/p/#...` リンクのテキスト入力による検証画面へのジャンプ、通常版への切替。

---

### Phase 3：Nostr 万が一のダウンに備える多層フォールバック設計（優先度：高）

現在の輸送層構成（`docs/DECENTRALIZED-FALLBACK.md`）を拡張し、**外部依存ゼロの自動フォールバック**と**信頼できるオープンプロトコル（オプトイン）**の多層防御を構築する。

#### 3.1 全体アーキテクチャ（優先順位）

| ユースケース | Primary | Fallback 1（アカウント不要・最優先） | Fallback 2（永続・オプトイン） | Fallback 3（既存） |
| --- | --- | --- | --- | --- |
| **公開 QR 証明の発行** | Nostr リレー（2箇所確認） | **Protocol v3 自己完結オフライン QR（`CHM3\0`）へ自動提案・切替** | **AT Protocol（Bluesky PDS 独自 Lexicon）** | Helia / IPFS ローカルピン |
| **公開 QR 証明の検証** | Nostr リレー | QR 内ペイロード直接検証（オフライン） | AT Protocol 公開 HTTP API（ログイン不要） | Helia / IPFS ゲートウェイ |
| **デバイス同期 (`CHM-SYNC-v1`)** | Nostr リレー（NIP-59） | **Trystero（WebRTC P2P・明示指定ブローカーのみ）** | ポータブルファイル手動受け渡し（`.chmvault.json`） | — |

---

#### 3.2 Fallback 1：Protocol v3（`CHM3\0`）自己完結オフライン QR への自動フォールバック
- **概要**: Nostr リレーへの書き込み確認がすべてタイムアウト／失敗した場合、発行フローをエラーで止めず、**「Nostr リレーに到達できないため、オフライン完結型 QR（Protocol v3）で発行する」** 選択肢をワンクリックで提示する。
- **利点**: 外部ネットワーク依存ゼロ・完全無料・永続検証可能・既存検証コードと 100% 互換。
- **注意点**: URL 短縮型（`/p/#...`）より QR のモジュール密度が高くなるため、UI 上で「QR が少し細かくなります（オフライン完結型）」と明示する。

---

#### 3.3 Fallback 2：AT Protocol（Bluesky PDS / 独自 Lexicon）
- **採用理由**:
  - `bluesky-social/atproto` の高い実績とアクティブなエコシステム。
  - 開発側・ユーザー側ともに **完全無料** かつ **永続ストレージ**。
  - **勝手な P2P ディスカバリー・DoH 通信が一切発生しない**（単純な HTTPS REST 呼び出しのみ）。
  - 検証側（閲覧者）は **ログイン不要** で公開レコードを取得可能。
- **Lexicon 設計案**: `com.certifiedhandmade.proof`
  ```json
  {
    "$type": "com.certifiedhandmade.proof",
    "version": 1,
    "lookupHash": "<sha256-hex-of-lookup-key>",
    "encryptedPayload": "<base64url-aes-256-gcm-ciphertext>",
    "artworkId": "<hex>",
    "createdAt": "2026-12-04T00:00:00Z"
  }
  ```
  ※ Nostr に保存するものと同じく、**暗号化済みの軽量な証明メタデータ（数 KB）のみ**を保存。作品画像・作業ファイル・秘密鍵は一切送信しない。
- **書込フロー（オプトイン）**:
  - ユーザーが `/storage` または設定画面で明示的に Bluesky（またはセルフホスト PDS）へ OAuth / App Password で接続した場合のみ有効化。
  - 発行時に Nostr と並列（または Nostr 失敗時のフォールバック）で `com.atproto.repo.putRecord` を実行。
- **検証フロー（アカウント不要）**:
  - URL またはローカルヒントに `at://did:plc:.../com.certifiedhandmade.proof/<rkey>`（または PDS URL + DID + rkey）が含まれる場合、Nostr 取得失敗時に `https://<pds>/xrpc/com.atproto.repo.getRecord` を 1 リクエスト実行して復号・Ed25519 検証を行う。
- **モジュール配置**: `src/core/decentralized-fallback/atprotoProof.ts`（動的 `import()`）。

---

#### 3.4 Fallback 3：Trystero（WebRTC P2P）によるデバイス同期フォールバック
- **採用理由**:
  - `dmotz/trystero`（超軽量・実績十分・無料）。
  - 既存の `CHM-SYNC-v1` はすでに NIP-44 相当のエンドツーエンド暗号化済みペイロードを扱うため、通信路を WebRTC DataChannel に差し替えても暗号学的安全性が維持される。
- **Waku の教訓を活かした厳格なプライバシー設計**:
  - **デフォルトのランダム／不特定多数ブローカーは使わない**。UI の同意モーダルで明示開示した 1〜2 個の公開 MQTT ブローカー（またはユーザー指定のカスタムブローカー）のみを `relayUrls` として明示指定する。
  - ユーザーが「Nostr リレーに接続できないため、P2P 直接同期を使う」を明示的にクリックしたセッション中のみ起動し、同期完了後に即時切断・破棄する。
- **モジュール配置**: `src/core/decentralized-fallback/p2pSync.ts`（動的 `import()`）。

---

### Phase 4：UX 磨き込み・運用機能・GitHub 整備（優先度：中〜低）

- [ ] **初回 3 ステップ導線の強化**: 専門用語を折りたたみ、「①ファイル選択 → ②署名 → ③QR付きPNG保存」を最短で完結させる UI 調整。
- [ ] **「できること／できないこと」1枚図解の追加**: コピーガード・AI 判定との違いを視覚的に提示。
- [ ] **鍵バックアップ完了ウィザード & チェックリスト**: 鍵紛失リスクへの心理的不安を軽減。
- [ ] **検証ビューの簡略化**: QR 読込直後に「誰が・いつ署名した本物か」を 1 秒で表示し、技術詳細は折りたたみ。
- [ ] **サンプル作品でのインタラクティブ検証デモ**: 作業ファイル不要で改ざん検知を体験できるデモ導線。
- [ ] **Nostr リレー生存確認 & 一括再ブロードキャスト機能**: 発行済み証明のリレー残存チェックとワンクリック再投稿。
- [ ] **用途別プリセット & ペイントソフト別ガイド**: X / Pixiv / 印刷物プリセット、CLIP STUDIO / Procreate / Photoshop 手順書。
- [ ] **GitHub Web UI 設定（`cert0handmade` 管理者アカウント作業）**:
  - Profile Website / Repo Homepage を `https://www.certified-handmade.com/` に統一
  - Profile Bio の `100% offline` → `100% local-first` 修正
  - Topics からノイズタグ（`actually`, `worked`, `images`, `tools`）を削除し技術タグへ整理
  - `Discussions` を有効化、未使用の `Wiki` / `Projects` タブをオフ
  - 将来的な Organization 移行（Verified ドメインバッジ取得）の検討

---

## 3. セキュリティ・検証チェックリスト

各 Phase の実装時に以下を必ず検証する。

1. **CSP 適合**: `public/_headers` と `index.html` の CSP（`connect-src 'self' blob: wss: https:` 等）を緩めず、`unsafe-eval` / 外部トラッカーを一切増やさない。
2. **未開示通信ゼロテスト**: 同意操作前・通常起動時に、意図しない外部ドメイン（`dns.google` 等）へリクエストが一切発生しないことを DevTools / Playwright で確認する。
3. **バンドルサイズ予算**: `npm run build` 後、メインチャンク（`index-*.js`, `vendor-*.js`）が増加していないこと、および PWA Precache 総サイズが削減されていることを確認する。
4. **既存テスト通過**: `npm run build` および既存の Vitest / Playwright テストがすべてグリーンであること。

---

## 4. 推奨実装ロードマップ

1. **Step 1（即着手・低リスク）**: Phase 1（`DEPLOYMENT.md`・`generate-seo-pages.mjs`・`index.html` JSON-LD・`public/_headers`・`src/i18n/` 棚卸し）
2. **Step 2（体感効果大）**: Phase 2（低速回線モード検知＋`src/sw.ts` Precache 最適化＋`public/lite.html`）
3. **Step 3（耐障害性の核）**: Phase 3-1（Protocol v3 オフライン QR 自動フォールバック）→ Phase 3-2（AT Protocol Lexicon 実装）→ Phase 3-3（Trystero P2P デバイス同期）
4. **Step 4（普及・継続改善）**: Phase 4（UX 磨き込み・再ブロードキャスト・事例・ガイド整備）
