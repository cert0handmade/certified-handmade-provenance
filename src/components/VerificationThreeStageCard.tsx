import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Download,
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
  hasThirdPartyTimestamp?: boolean;
}

export function VerificationThreeStageCard({
  result,
  hasProvenanceEvidence = false,
  hasThirdPartyTimestamp = false,
}: VerificationThreeStageCardProps) {
  const { locale } = useI18n();
  const isJa = locale === 'ja';
  const [copiedMode, setCopiedMode] = useState<'text' | 'embed' | null>(null);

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

  // Proof Strength Level (v2 Section 3.1): Lv1 / Lv2 / Lv3
  // A modified image is not a weaker proof level — it is not a proof at all.
  const proofLevel: 0 | 1 | 2 | 3 = !sigValid
    ? 0
    : integrityMismatch
      ? 0
      : hasThirdPartyTimestamp && hasProvenance
      ? 3
      : hasProvenance
        ? 2
        : 1;

  const levelBadgeConfig =
    proofLevel === 3
      ? {
          label: isJa
            ? 'Lv3 — 第三者時刻付き（TSA / RFC 3161）'
            : 'Lv3 — Third-Party Timestamped (TSA / RFC 3161)',
          className:
            'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
        }
      : proofLevel === 2
        ? {
            label: isJa ? 'Lv2 — 来歴付き（作業ファイル証拠あり）' : 'Lv2 — With Provenance Metadata',
            className: 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300',
          }
        : proofLevel === 1
          ? {
              label: isJa ? 'Lv1 — 署名のみ（自己申告）' : 'Lv1 — Signature Only (Self-Declared)',
              className: 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300',
            }
          : {
              label: !sigValid
                ? isJa
                  ? '検証不可（署名が無効）'
                  : 'Unverified (Invalid Signature)'
                : isJa
                  ? '署名後に変更あり（証明レベル対象外）'
                  : 'Modified After Signing (No Proof Level)',
              className: 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300',
            };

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

  const buildReportPayload = () => ({
    tool: 'Certified Handmade',
    proofLevel: proofLevel === 0 ? 'invalid' : `Lv${proofLevel}`,
    summary: oneLineSummary,
    signatureStatus: result.signatureStatus,
    integrityStatus: result.integrityStatus,
    authorConfirmation: authorConfirmed ? 'confirmed' : 'unconfirmed',
    authorName,
    publicKeyFingerprint: result.publicKeyFingerprintHex ?? null,
    hasProvenance,
    timestampTrust: hasThirdPartyTimestamp ? 'tsa-verified' : 'unconfirmed-local-clock',
    verifiedAt: new Date().toISOString(),
  });

  const handleCopyText = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    const text = `[Certified Handmade ${proofLevel > 0 ? `Lv${proofLevel}` : 'Invalid'}]\n${oneLineSummary}\nKey: ${result.publicKeyFingerprintShort ?? 'N/A'}\nTimestamp: ${hasThirdPartyTimestamp ? 'TSA Verified' : 'Unconfirmed (Local Clock)'}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode('text');
      window.setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleCopyEmbed = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    const pageUrl = typeof window !== 'undefined' ? window.location.href : 'https://www.certified-handmade.com/verify';
    const snippet = `<a href="${pageUrl}" target="_blank" rel="noopener noreferrer">Certified Handmade (${proofLevel > 0 ? `Lv${proofLevel}` : 'Unverified'}) — ${authorName}</a>`;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedMode('embed');
      window.setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownloadJson = () => {
    if (typeof document === 'undefined') return;
    const blob = new Blob([JSON.stringify(buildReportPayload(), null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chm-verification-${result.publicKeyFingerprintShort ?? 'report'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      data-testid="verify-three-stage-summary"
      className="ga-card rounded-2xl p-4 sm:p-5 space-y-4 min-w-0"
    >
      {/* Header: Proof Strength Level Badge + 1-line summary */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider ga-text-muted">
            {isJa ? '検証結果サマリー' : 'Verification Summary'}
          </p>
          <span
            data-testid="verify-proof-level-badge"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${levelBadgeConfig.className}`}
          >
            <Award className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{levelBadgeConfig.label}</span>
          </span>
        </div>
        <p
          data-testid="verify-oneline-summary"
          className="text-sm sm:text-base font-semibold ga-text leading-snug"
        >
          {oneLineSummary}
        </p>
        {proofLevel === 1 && (
          <p className="text-[11px] ga-text-muted">
            {isJa
              ? '※ Lv1 は自己申告による署名のみです。作業ファイル来歴の添付（Lv2）や公開鍵の公開により信頼性を補強できます。'
              : 'Note: Lv1 is a self-declared signature only. Adding working-file provenance (Lv2) and publishing your public key strengthens trust.'}
          </p>
        )}
      </div>

      {/* 3-stage breakdown */}
      <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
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
                  ? 'ハッシュ不一致（変更または再圧縮あり）'
                  : 'Hash mismatch (modified or recompressed)'
                : isJa
                  ? '画像未添付（未照合）'
                  : 'Image not attached'}
          </p>
        </div>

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

      {/* Provenance & Timestamp Trust Badges (3.2) */}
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
            {hasThirdPartyTimestamp
              ? isJa
                ? '署名日時: 第三者時刻で確認済み（RFC 3161 TSA）'
                : 'Timestamp: Third-party verified (RFC 3161 TSA)'
              : isJa
                ? '署名日時: 未確認（ローカル時刻・自己申告）'
                : 'Timestamp: Unconfirmed (local device clock, self-declared)'}
          </span>
        </span>
      </div>

      {/* Share / Export / Embed actions (4.5) */}
      <div className="flex flex-wrap items-center gap-2 pt-1 border-t ga-border">
        <button
          type="button"
          onClick={() => void handleCopyText()}
          className="ga-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer"
        >
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {copiedMode === 'text'
              ? isJa
                ? 'コピー済み'
                : 'Copied'
              : isJa
                ? '要約をコピー'
                : 'Copy Summary'}
          </span>
        </button>
        <button
          type="button"
          onClick={handleDownloadJson}
          className="ga-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isJa ? 'JSON 保存' : 'Export JSON'}</span>
        </button>
        <button
          type="button"
          onClick={() => void handleCopyEmbed()}
          className="ga-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer"
        >
          <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {copiedMode === 'embed'
              ? isJa
                ? 'HTML コピー済み'
                : 'HTML Copied'
              : isJa
                ? '埋め込みバッジ HTML'
                : 'Embed Badge HTML'}
          </span>
        </button>
      </div>

      {/* SNS Recompression Note */}
      <p className="text-[11px] ga-text-muted leading-relaxed">
        {isJa
          ? '※ X / Instagram 等の SNS に直接投稿した画像は再圧縮によりハッシュが変わり、検証が通らなくなる場合があります。原本 PNG または証明書 PDF / QR を併用してください。'
          : 'Note: Images uploaded directly to social media (X, Instagram, etc.) are often recompressed, which changes the hash. Use the original PNG or accompanying certificate PDF/QR.'}
      </p>
    </section>
  );
}
