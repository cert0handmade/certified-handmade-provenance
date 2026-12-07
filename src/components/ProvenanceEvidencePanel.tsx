import type {
  EvidenceRouteId,
  EvidenceStrength,
  ProvenanceEvaluationReport,
  ProvenanceVerificationStatus,
} from '../core/parsers/provenanceTypes';

export interface ProvenanceEvidencePanelProps {
  report: ProvenanceEvaluationReport;
  locale?: 'ja' | 'en';
  onAttachWip?: () => void;
  onAttachTimelapse?: () => void;
  onContinueWithoutSupplement?: () => void;
}

const STATUS_META: Record<
  ProvenanceVerificationStatus,
  {
    badgeClass: string;
    labelJa: string;
    labelEn: string;
  }
> = {
  strong_evidence: {
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    labelJa: '制作工程を確認済み',
    labelEn: 'Process Evidence Verified',
  },
  partial_evidence: {
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    labelJa: '一部の工程を確認',
    labelEn: 'Partial Evidence Confirmed',
  },
  insufficient_evidence: {
    badgeClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
    labelJa: '単体では工程確認が限定的',
    labelEn: 'Limited Single-File Evidence',
  },
  format_unverified: {
    badgeClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
    labelJa: 'ファイル形式を確認できません',
    labelEn: 'Format Unverified',
  },
};

const ROUTE_LABELS: Record<EvidenceRouteId, { ja: string; en: string }> = {
  activity_log: { ja: '時間・操作ログ', en: 'Activity & Time Log' },
  process_artifact: { ja: '工程データ（タイムラプス・履歴）', en: 'Process Artifacts' },
  structure: { ja: 'レイヤー構造', en: 'Layer Structure' },
  canvas_overflow: { ja: 'キャンバス外描画', en: 'Out-of-Bounds Drawing' },
  wip_chain: { ja: '途中経過（WIP）連鎖', en: 'WIP Chain Supplement' },
};

const STRENGTH_LABELS: Record<EvidenceStrength, { ja: string; en: string; className: string }> = {
  strong: {
    ja: '強い証拠',
    en: 'Strong',
    className: 'text-emerald-700 dark:text-emerald-300 font-medium',
  },
  moderate: {
    ja: '確認済み',
    en: 'Confirmed',
    className: 'text-sky-700 dark:text-sky-300 font-medium',
  },
  weak: {
    ja: '限定的',
    en: 'Limited',
    className: 'text-slate-600 dark:text-slate-400',
  },
  none: {
    ja: '記録なし',
    en: 'Not recorded',
    className: 'text-slate-500 dark:text-slate-400',
  },
  not_applicable: {
    ja: '仕様上記録なし (N/A)',
    en: 'Not supported (N/A)',
    className: 'text-slate-400 dark:text-slate-500',
  },
};

/**
 * ホワイトリスト方式・冤罪ゼロポリシーに基づくプロヴェナンス開示パネル。
 * - N/A（not_supported）項目は中立に明示し、減点・警告表現を行わない。
 * - 証拠不足時は WIP 連鎖やタイムラプス添付への建設的な補完導線を提示する。
 */
export function ProvenanceEvidencePanel({
  report,
  locale = 'ja',
  onAttachWip,
  onAttachTimelapse,
  onContinueWithoutSupplement,
}: ProvenanceEvidencePanelProps) {
  const statusMeta = STATUS_META[report.status];
  const isJa = locale === 'ja';

  return (
    <section
      aria-label={isJa ? '制作工程エビデンス概要' : 'Creation Process Evidence Summary'}
      className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/70 p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {isJa ? '制作工程エビデンス' : 'Creation Process Evidence'}
        </h3>
        <span
          data-testid="provenance-status-badge"
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusMeta.badgeClass}`}
        >
          {isJa ? statusMeta.labelJa : statusMeta.labelEn}
        </span>
      </div>

      {report.routes.length > 0 && (
        <ul className="space-y-2 text-xs">
          {report.routes.map((route) => {
            const label = ROUTE_LABELS[route.routeId];
            const strength = STRENGTH_LABELS[route.strength];
            return (
              <li
                key={route.routeId}
                className="rounded-lg bg-slate-50/80 dark:bg-slate-800/60 px-3 py-2 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {isJa ? label.ja : label.en}
                  </span>
                  <span className={strength.className}>
                    {isJa ? strength.ja : strength.en}
                  </span>
                </div>
                {route.verifiedFacts.length > 0 && (
                  <ul className="list-disc pl-4 text-slate-600 dark:text-slate-300 space-y-0.5">
                    {route.verifiedFacts.map((fact) => (
                      <li key={fact}>{fact}</li>
                    ))}
                  </ul>
                )}
                {route.neutralNote && route.verifiedFacts.length === 0 && (
                  <p className="text-slate-500 dark:text-slate-400">{route.neutralNote}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {report.consistencyNotices.length > 0 && (
        <div className="space-y-1.5">
          {report.consistencyNotices.map((notice) => (
            <p
              key={notice.code}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-xs text-slate-700 dark:text-slate-300"
            >
              {isJa ? notice.messageJa : notice.messageEn}
            </p>
          ))}
        </div>
      )}

      {report.supplementGuidance.recommended && (
        <div
          data-testid="provenance-supplement-card"
          className="rounded-lg border border-sky-200/80 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/40 p-3 space-y-2.5"
        >
          <p className="text-xs font-medium text-slate-800 dark:text-slate-100">
            {isJa
              ? 'このファイル単体では制作工程を読み取りにくい状態です'
              : 'Limited process evidence in this file alone'}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {isJa ? report.supplementGuidance.reasonJa : report.supplementGuidance.reasonEn}
          </p>
          <div className="flex flex-wrap gap-2">
            {onAttachWip && (
              <button
                type="button"
                onClick={onAttachWip}
                className="rounded-md bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700"
              >
                {isJa ? '途中経過（WIP）画像を追加' : 'Add WIP Images'}
              </button>
            )}
            {onAttachTimelapse && (
              <button
                type="button"
                onClick={onAttachTimelapse}
                className="rounded-md border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-50"
              >
                {isJa ? 'タイムラプスを追加' : 'Add Timelapse'}
              </button>
            )}
            {onContinueWithoutSupplement && (
              <button
                type="button"
                onClick={onContinueWithoutSupplement}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
              >
                {isJa ? 'このまま証明書を作成' : 'Continue Without Supplement'}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
