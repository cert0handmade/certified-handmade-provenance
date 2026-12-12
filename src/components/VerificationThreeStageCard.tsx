import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  Info,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { VerificationResult } from '../core/manifest/types';
import { useI18n } from '../i18n/context';

interface VerificationThreeStageCardProps {
  result: VerificationResult;
  hasProvenanceEvidence?: boolean;
}

export function VerificationThreeStageCard({
  result,
  hasProvenanceEvidence = false,
}: VerificationThreeStageCardProps) {
  const { locale } = useI18n();
  const isJa = locale === 'ja';

  const sigValid = result.signatureStatus === 'valid';
  const integrityExact = result.integrityStatus === 'matched';
  const integrityMismatch = result.integrityStatus === 'mismatched';
  const authorConfirmed =
    result.identityStatus === 'locally-trusted' && !result.trustedKeyUnconfirmed;
  const authorName =
    result.trustedKeyLabel ||
    result.manifest?.authorName ||
    (isJa ? '署名者（未登録）' : 'Signer (unregistered)');

  const hasProvenance =
    hasProvenanceEvidence ||
    Boolean(result.manifest?.creationEnvironment) ||
    Boolean(result.manifest?.evidenceHashes && result.manifest.evidenceHashes.length > 0);

  // 1-line plain-language summary (P1-3)
  let oneLineSummary: string;
  if (!sigValid) {
    oneLineSummary = isJa
      ? '署名の検証に失敗しました。証明書が破損しているか改ざんされています。'
      : 'Signature verification failed. The certificate is invalid or altered.';
  } else if (integrityMismatch) {
    oneLineSummary = isJa
      ? 'この画像は、署名後に変更されています（SNS 再圧縮や編集の可能性があります）。'
      : 'This image was modified after signing (possibly due to SNS recompression or editing).';
  } else if (integrityExact) {
    oneLineSummary = isJa
      ? `この画像は、署名後に変更されていません。署名者は ${authorName} です。`
      : `This image has not been altered since signing. Signed by ${authorName}.`;
  } else {
    oneLineSummary = isJa
      ? `署名は有効です（署名者: ${authorName}）。原本画像を添付すると改ざんの有無も確認できます。`
      : `The signature is valid (signer: ${authorName}). Attach the original image to verify pixel integrity.`;
  }

  return (
    <section
      data-testid="verify-three-stage-summary"
      className="ga-card rounded-2xl p-4 sm:p-5 space-y-4 min-w-0"
    >
      {/* 1-line plain summary */}
      <div className="space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider ga-text-muted">
          {isJa ? '検証結果サマリー' : 'Verification Summary'}
        </p>
        <p
          data-testid="verify-oneline-summary"
          className="text-sm sm:text-base font-semibold ga-text leading-snug"
        >
          {oneLineSummary}
        </p>
      </div>

      {/* 3-stage breakdown */}
      <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
        {/* Stage 1: Integrity */}
        <div className="rounded-xl border ga-border ga-surface-subtle p-3 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold ga-text">
            {integrityExact ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" aria-hidden="true" />
            ) : integrityMismatch ? (
              <ShieldAlert className="h-4 w-4 text-rose-500 shrink-0" aria-hidden="true" />
            ) : (
              <Info className="h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />
            )}
            <span>{isJa ? '1. 改ざんなし' : '1. No Tampering'}</span>
          </div>
          <p className="ga-text-secondary">
            {integrityExact
              ? isJa
                ? 'SHA-256 ハッシュ一致'
                : 'SHA-256 hash matches'
              : integrityMismatch
                ? isJa
                  ? 'ハッシュ不一致（変更あり）'
                  : 'Hash mismatch (modified)'
                : isJa
                  ? '画像未添付（未照合）'
                  : 'Image not attached'}
          </p>
        </div>

        {/* Stage 2: Signature */}
        <div className="rounded-xl border ga-border ga-surface-subtle p-3 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold ga-text">
            {sigValid ? (
              <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-rose-500 shrink-0" aria-hidden="true" />
            )}
            <span>{isJa ? '2. 署名は有効' : '2. Valid Signature'}</span>
          </div>
          <p className="ga-text-secondary">
            {sigValid
              ? isJa
                ? 'Ed25519 署名が有効'
                : 'Ed25519 signature valid'
              : isJa
                ? '署名が無効'
                : 'Signature invalid'}
          </p>
        </div>

        {/* Stage 3: Author confirmation */}
        <div className="rounded-xl border ga-border ga-surface-subtle p-3 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold ga-text">
            {authorConfirmed ? (
              <UserCheck className="h-4 w-4 text-emerald-500 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />
            )}
            <span>{isJa ? '3. 作者の確認' : '3. Author Check'}</span>
          </div>
          <p className="ga-text-secondary">
            {authorConfirmed
              ? isJa
                ? '確認済み（信頼済み公開鍵と一致）'
                : 'Confirmed (matches trusted public key)'
              : isJa
                ? '未確認（自己申告・公開鍵照合前）'
                : 'Unconfirmed (self-declared; compare public key)'}
          </p>
        </div>
      </div>

      {/* Provenance & Timestamp Trust Badges (P1-1, P1-2) */}
      <div className="flex flex-wrap gap-2 text-[11px]">
        <span
          data-testid="verify-provenance-badge"
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
            hasProvenance
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'ga-border ga-surface-subtle ga-text-secondary'
          }`}
        >
          <FileCheck2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {hasProvenance
              ? isJa
                ? '来歴あり（作業ファイル／制作証拠メタデータ付き）'
                : 'With Provenance (project / process metadata attached)'
              : isJa
                ? '来歴なし（署名時点のファイルのみ）'
                : 'No Provenance Metadata (signed file only)'}
          </span>
        </span>

        <span
          data-testid="verify-timestamp-trust-badge"
          className="inline-flex items-center gap-1.5 rounded-full border ga-border ga-surface-subtle px-2.5 py-1 font-medium ga-text-secondary"
        >
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {isJa
              ? '署名日時: ローカル時刻（自己申告・TSA 未適用）'
              : 'Timestamp: Local device clock (self-declared; no TSA)'}
          </span>
        </span>
      </div>

      {/* SNS Recompression Note (P1-3) */}
      <p className="text-[11px] ga-text-muted leading-relaxed">
        {isJa
          ? '※ X / Instagram 等の SNS に直接投稿した画像は再圧縮によりハッシュが変わり、検証が通らなくなる場合があります。原本 PNG または証明書 PDF / QR を併用してください。'
          : 'Note: Images uploaded directly to social media (X, Instagram, etc.) are often recompressed, which changes the hash. Use the original PNG or accompanying certificate PDF/QR.'}
      </p>
    </section>
  );
}
