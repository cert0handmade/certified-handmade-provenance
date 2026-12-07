# Certified Handmade — 総合改善設計書（2026-12）

**対象エコシステム:** `cert0handmade`（`hand-drawing-art-DRM-Toolkit` および関連リポジトリ群）  
**作成日:** 2026-12-07  
**ステータス:** Proposed（実装前設計）  
**前提原則（不変条件）:**
- **維持費ドメイン代のみ・ユーザー費用 ¥0**（有料 API・バックエンドサーバー・クラウド DB を増やさない）
- **No Blockchain / No NFT / No Crypto Wallets**（時刻証明等で外部アンカーを使う場合も、ユーザーに暗号資産・ウォレット・ガス代を要求しない）
- **100% ブラウザ完結（ローカルファースト）** — 画像ピクセル・作業ファイル・秘密鍵は外部送信しない
- **同意なき外部通信ゼロ** — 外部接続は明示的オプトインと厳格な CSP の管理下に置く

---

## 1. 全体ロードマップ（3フェーズ構成）

| Phase | テーマ | 目的 | 優先度 |
| :--- | :--- | :--- | :--- |
| **Phase 1** | **整合性・依存・GitHub 運用整備** | 記述ドリフト・参照不統一・`legacy-peer-deps`・オンボーディング障壁の解消 | **高（即着手）** |
| **Phase 2** | **コード分割・`chm-core` 統合・i18n 整理** | 数千行モノリスページの分割と保守性・コントリビュート容易性の向上 | **高** |
| **Phase 3** | **検証深度・時刻証明・耐性・相互運用強化** | `.clip` 解析強化、任意時刻証明、Nostr 生存確認、Hydra 耐性、C2PA 連携 | **中〜長** |

---

## 2. Phase 1：整合性・依存・GitHub 運用整備

### 2.1 リポジトリ参照・ドキュメントの統一
| 対象 | 現状の課題 | 設計・修正方針 |
| :--- | :--- | :--- |
| `package.json` | `@yomiplush/chm-exchange` が `yomiplush/CHM-Exchange.git` を参照 | `cert0handmade/CHM-Exchange` へ参照先を統一（タグまたはコミットハッシュ固定を維持） |
| `DEPLOYMENT.md` | 47行目に廃止済み `interest-cohort=()` の記述が残存（`public/_headers` は削除済み） | `public/_headers` と完全一致させる |
| `docs/RESILIENCE-AND-IMPROVEMENTS-PLAN.md` | `Status: Draft（実装前設計）` のまま（`lite.html`, `lowBandwidth.ts`, `atprotoProof.ts`, `p2pSync.ts` 等は実装済み） | 実装済み項目を反映し、本設計書へ引き継ぐ形でステータスを更新 |
| 周辺リポジトリ README (`for-art-library-gui-apps`, `CHM-Exchange`) | 旧 `CHM-Protocol v1` 表記や `https://certified-handmade.com/`（`www.` なし）が混在 | `https://www.certified-handmade.com/` へ統一し、Web版 `GalleryDeck` との役割分担を明記 |

### 2.2 `legacy-peer-deps=true` の解消
- **現状:** `.npmrc` および `.github/workflows/ci.yml` で `npm ci --legacy-peer-deps` を使用（`eslint@^10` に対して `eslint-plugin-jsx-a11y@^6` の peer range が `^3..^9` のため）。
- **方針:** `eslint-plugin-jsx-a11y` の ESLint 10 対応版への更新、または `eslint` をプラグインのサポート範囲に一時固定し、`.npmrc` の `legacy-peer-deps=true` を撤去して素の `npm ci` で解決できる状態を維持する。

### 2.3 GitHub プロフィール・オンボーディング整備
1. **スクリーンショット / デモ導線:** `README.md` のコメントアウトされているスクリーンショット表（Simple Mode / Verify / Exchange）に実画像を配置。
2. **リポジトリ名・冒頭説明:** 「コピーガード型DRMではない」という誤解コストを下げるため、`README.md` 冒頭で「Open-Source Cryptographic Artwork Provenance（来歴証明）」を第一呼称として強調（必要に応じてリポジトリ改名＋GitHubリダイレクトも検討）。
3. **コミュニティ受け皿:** `cert0handmade` の Organization 移行（Verified ドメインバッジ取得・チーム権限管理）および GitHub Discussions の有効化。

---

## 3. Phase 2：コード分割・`chm-core` 統合・i18n 整理

### 3.1 巨大ページコンポーネントの責務分割
現在、主要ページが 1 ファイル 3,000 行超のモノリスになっており、UI 変更時のリグレッションリスクと新規参画障壁が高い。

| 対象ファイル | 現状規模 | 分割設計 |
| :--- | :--- | :--- |
| `src/pages/CreateCertificatePage.tsx` | 3,879行 | `src/features/create/` 配下へ抽出：<br>- `useCreateCertificateFlow.ts`（状態・署名・リレー進捗・リトライ制御）<br>- `StepFileSelect.tsx` / `StepMetadataPolicy.tsx` / `StepQrHydraOutput.tsx`<br>- `SnsShareRecoveryCard.tsx` |
| `src/pages/VerifyCertificatePage.tsx` | 3,245行 | `src/features/verify/` 配下へ抽出：<br>- `useVerifyPipeline.ts`（QR / Hydra / Perceptual / `.chmevidence` 解決）<br>- `VerificationResultPanel.tsx` / `StrippedImageRecoveryCard.tsx` |
| `src/pages/DevicesPage.tsx` | 3,197行 | `src/features/devices/` 配下へ抽出：<br>- `useDevicePairingFlow.ts`<br>- `PairingQrStep.tsx` / `PairedDeviceList.tsx` |
| `src/pages/KeysPage.tsx` | 1,750行 | `KeyBackupWizard.tsx` / `KeyNoticePanel.tsx` / `ChallengePanel.tsx` へ分割 |

**受け入れ基準:** 各ページ本体（`src/pages/*Page.tsx`）を **500 行以下** のレイアウト＋ルーティング結合層に収め、既存の Vitest / Playwright E2E テストがすべて通過すること。

### 3.2 `chm-core` への段階的統合
- **現状:** `cert0handmade/chm-core`（`@chm/core`, `@chm/driver-2d` 等）が独立存在する一方、メインアプリは `src/core/manifest/` 等に独自実装を保持している。
- **方針:** まず RFC 8949 決定的 CBOR・`zeroize`・Ed25519 検証プリミティブから `@chm/core` へ段階的に寄せ、Web アプリ・`tools/chm-verify`・`CHM-MPM` 間の仕様ドリフトを構造的に防ぐ。

### 3.3 i18n 辞書の整理と Helia/IPFS 依存の見直し
- **i18n:** `src/i18n/` 直下の機能別辞書（20ファイル超）と `locales/`・`locales-data/` をドメイン単位（`core`, `create`, `verify`, `vault`, `devices`）に再編し、英語キーを単一の型定義ソースとする。
- **Helia (`helia@^7.2.0`):** ブラウザ内蔵 IPFS ノードの依存重量・保守コストと実利用頻度を評価し、Nostr + AT Protocol フォールバックで十分な場合は静的ゲートウェイ参照のみに軽量化する選択肢を検討する。

---

## 4. Phase 3：検証深度・時刻証明・耐性・相互運用強化

### 4.1 `.clip`（CLIP STUDIO PAINT）作業ファイルの構造検証強化
- **現状（`SECURITY.md` §3.3）:** PSD/PSB・KRA は `structurally_verified`（2枚以上の非透明ピクセルレイヤー解析）だが、日本の絵師の主戦場である `.clip` は `partially_verified`（`CSFCHUNK` + SQLite3 ヘッダ + スキーマ存在確認のみ、`layerCountVerified: false`）に留まっている。
- **設計:**
  - 既存のブラウザ内 SQLite3 読み取り（または最小限の軽量ページパーサ）で `.clip` 内部の `Layer` テーブルを安全に読み取り、`LayerType`・可視状態・描画データ参照の有無を検証する。
  - 1枚のみのベタ画像ラップや空レイヤー水増しを検知して弾き、`.clip` を `structurally_verified` へ引き上げる（従来の制限サイズ・メモリ上限・処理後即時破棄は厳守）。

### 4.2 任意（オプトイン）第三者時刻証明：OpenTimestamps 連携
- **課題:** 現在の `issuedAt` はローカル時計の自己申告であり、Nostr `created_at` も信頼できる時刻源ではない。
- **設計（ゼロコスト・非強制）:**
  - `.chproof.json` または `.chmevidence` の拡張フィールドとして、任意の **OpenTimestamps (`.ots`)** プルーフを添付・検証できるオプトイン機能を追加する。
  - **プライバシー:** 外部の無料カレンダーサーバーへ送信するのは「画像ピクセル」ではなく **署名済みマニフェストの SHA-256 ダイジェストのみ**。
  - **表示分離:** 検証UIでは「作成者自己申告時刻（`issuedAt`）」と「第三者時刻アンカー（`OTS verified`）」を明確に分離して表示する。

### 4.3 Nostr リレー障害時の自動フォールバック & 生存確認・再ブロードキャスト
1. **発行時の自動フォールバック提案:** 新規 `/p/` 発行時に有効な Nostr リレー2箇所への書き込みがタイムアウト・失敗した場合、エラー終了させず **「Protocol v3 自己完結オフライン QR（`CHM3\0`）で即時発行する」** 選択肢をワンクリック提示する。
2. **Proof Vault 生存確認 & 一括再ブロードキャスト:** `/vault` 画面から発行済み証明が現在リレー上に残存しているかを確認し、消滅していた場合はローカルの暗号化済み証明レコードからワンクリックで再投稿できる機能を追加する。

### 4.4 Hydra Shield（不可視透かし）の幾何変換耐性向上
- **現状（`docs/benchmarks/watermark-benchmark.md`）:** JPEG q50 までは Enhanced モードで 100% 復元するが、リサイズ（75%/150%）・スクリーンショット相当リサンプル・回転（1°/5°）では透かし単体の復元率が `0.0%`。
- **設計方針:** ブロック単位の 8×8 DCT-QIM に加え、画像サイズ比に正規化した**同期テンプレート（または基準ブロックの再サンプリング探索）**をデコーダ側へ導入し、SNS 自動リサイズ後の画像でも dHash/pHash オンラインミラーに頼らず透かし単体での検出率向上を図る（既存の 24 バイトフォーマットとの後方互換性を維持）。

### 4.5 C2PA（Content Credentials）相互参照ブリッジ & 外部監査準備
- **C2PA ブリッジ:** 既存の CAWG `cawg.training-mining` JSON エクスポートに加え、CHM 署名済み情報と C2PA 検証ツール側を相互参照できるエクスポート／メタデータガイドを整備し、「CHM を知らない閲覧者・クライアント」との接続性を高める。
- **外部セキュリティレビュー準備:** Phase 2 のモジュール分割完了後、`SPEC.md` および暗号・同期境界（`src/core/crypto/`, `src/core/manifest/`, `src/core/vault/`, `src/core/sync/`）を対象とした外部レビュアー向け監査パッケージ（テストベクタ・脅威モデル・境界一覧）を整備する。

---

## 5. 検証計画（各 Phase 共通）

1. **既存テスト・ビルド:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `cd tools/chm-verify && go test -v ./...`, `npm run test:e2e` がすべてグリーンであること。
2. **ゼロ未開示通信テスト:** Playwright 上で同意操作前・通常起動時に未開示の外部ドメインへ通信が発生しないことを確認する。
3. **バンドル予算:** Phase 2 以降も初期 JS チャンクおよび PWA Precache サイズを肥大化させない（追加機能は動的 `import()`）。
