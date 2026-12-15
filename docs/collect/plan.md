# Local Collect Implementation Plan

**Goal:** CHM-ARCH-COLLECT-001 v0.2 §24 A–C。既存検証結果から、画像なしで端末内の展示室を作る。

**Architecture:** React + IndexedDB。元Proofを既存署名プリミティブでローカル再検証し、ダイジェストをキーに別保存。UI状態と外部ファイルは信用しない。既存の同期・リレー・画像DBには接続しない。

## Global Constraints

新規必須費用・通信・依存追加なし。Proof 2048 B、Bookmark 1024 B。秘密リンクや画像を入力可能な汎用フィールドなし。既存QR、鍵、署名仕様は不変。

## Review Focus

1. 既存テスト・通信・費用を調査。オンライン経路の問題は境界記録に分離する。
2. `src/core/collect` の署名・容量・URL・インポート異常系を Vitest で先に固定。重複・競合・ロールバックは実ブラウザで確認。
3. Verify の明示保存・Undo と `/collect` を同じフラグで制御。ページ側で平文同意と取り込みプレビューを必須化。
4. CI 既定の型・lint・版・Vitest・Go・ビルド・Playwrightを実行し記録。D は設計と互換性確認、E は別途レビューまで有効化しない。

実行結果と残課題は [verification.md](./verification.md) を参照。
