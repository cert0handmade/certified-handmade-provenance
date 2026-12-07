import {
  comparePerceptualHashes,
  computePerceptualHashes,
  type PerceptualHashes,
} from '../image/perceptualHash';
import type { CanonicalRaster } from '../image/pngCodec';
import type {
  ConsistencyNotice,
  EvidenceStrength,
  ExtractedProvenanceSignals,
  ImageBindingSummary,
  ProvenanceEvaluationReport,
  ProvenanceVerificationStatus,
  RouteEvaluationResult,
  SupplementGuidance,
  WipEvidenceInput,
} from '../parsers/provenanceTypes';

export interface EvaluateProvenanceInput {
  signals: ExtractedProvenanceSignals | null;
  /** 作業ファイルが有効な形式として解析できたか（false の場合は format_unverified） */
  formatValid: boolean;
  /** 作業ファイルから抽出した統合画像（任意） */
  mergedRaster?: CanonicalRaster | null;
  /** 署名・公開対象の完成画像（任意） */
  publishedRaster?: CanonicalRaster | null;
  /** 既に計算済みのハッシュ（raster の代わりに渡すことも可能） */
  mergedHashes?: PerceptualHashes | null;
  publishedHashes?: PerceptualHashes | null;
  /** 補完ルート（WIP連鎖 / 外部タイムラプス）の入力 */
  wipEvidence?: WipEvidenceInput | null;
}

export interface VisualComplexityScore {
  edgeDensity: number;
  quantizedColorCount: number;
  isHighDensityColorArtwork: boolean;
}

/**
 * 64x64 にダウンサンプリングした画像から、エッジ密度（Sobel勾配平均）と
 * 量子化色数（RGB各4bit）を算出し、高密度なカラーイラストかどうかを判定する。
 * 単純な線画・アイコン・ベタ塗りへの誤検知（冤罪）を防ぐための保守的な指標。
 */
export function estimateVisualComplexity(raster: CanonicalRaster): VisualComplexityScore {
  const targetW = Math.min(64, raster.width);
  const targetH = Math.min(64, raster.height);
  const lum = new Float64Array(targetW * targetH);
  const colorBins = new Set<number>();

  for (let y = 0; y < targetH; y++) {
    const sy = Math.floor((y * raster.height) / targetH);
    for (let x = 0; x < targetW; x++) {
      const sx = Math.floor((x * raster.width) / targetW);
      const idx = (sy * raster.width + sx) * 4;
      const a = raster.data[idx + 3] / 255;
      const r = raster.data[idx] * a + 255 * (1 - a);
      const g = raster.data[idx + 1] * a + 255 * (1 - a);
      const b = raster.data[idx + 2] * a + 255 * (1 - a);
      lum[y * targetW + x] = 0.299 * r + 0.587 * g + 0.114 * b;
      const bin = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      colorBins.add(bin);
    }
  }

  let gradSum = 0;
  let gradCount = 0;
  for (let y = 1; y < targetH - 1; y++) {
    for (let x = 1; x < targetW - 1; x++) {
      const tl = lum[(y - 1) * targetW + (x - 1)];
      const tc = lum[(y - 1) * targetW + x];
      const tr = lum[(y - 1) * targetW + (x + 1)];
      const ml = lum[y * targetW + (x - 1)];
      const mr = lum[y * targetW + (x + 1)];
      const bl = lum[(y + 1) * targetW + (x - 1)];
      const bc = lum[(y + 1) * targetW + x];
      const br = lum[(y + 1) * targetW + (x + 1)];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      gradSum += Math.hypot(gx, gy) / 1020; // normalized approx [0..1]
      gradCount++;
    }
  }

  const edgeDensity = gradCount > 0 ? gradSum / gradCount : 0;
  const quantizedColorCount = colorBins.size;
  const isHighDensityColorArtwork = edgeDensity >= 0.08 && quantizedColorCount >= 48;

  return {
    edgeDensity,
    quantizedColorCount,
    isHighDensityColorArtwork,
  };
}

function evaluateActivityLogRoute(signals: ExtractedProvenanceSignals): RouteEvaluationResult {
  const { editingTimeSeconds, saveCycles, strokeCount } = signals.activityLog;
  const verifiedFacts: string[] = [];

  const allNotSupported =
    editingTimeSeconds.state === 'not_supported' &&
    saveCycles.state === 'not_supported' &&
    strokeCount.state === 'not_supported';

  if (allNotSupported) {
    return {
      routeId: 'activity_log',
      strength: 'not_applicable',
      verifiedFacts: [],
      neutralNote: 'このファイル形式の仕様上、作業時間や操作ログは記録されません（N/A）。',
    };
  }

  let strength: EvidenceStrength = 'none';

  if (editingTimeSeconds.state === 'present') {
    const sec = editingTimeSeconds.value;
    const mins = Math.floor(sec / 60);
    verifiedFacts.push(
      mins >= 1 ? `制作・編集時間: ${mins}分${sec % 60}秒` : `制作・編集時間: ${sec}秒`,
    );
    if (sec >= 180) {
      strength = 'strong';
    } else if (sec >= 30 && strength === 'none') {
      strength = 'moderate';
    } else if (sec > 0 && strength === 'none') {
      strength = 'weak';
    }
  }

  if (strokeCount.state === 'present') {
    const strokes = strokeCount.value;
    verifiedFacts.push(`総ストローク数: ${strokes.toLocaleString()}回`);
    if (strokes >= 50) {
      strength = 'strong';
    } else if (strokes >= 10 && strength !== 'strong') {
      strength = 'moderate';
    } else if (strokes > 0 && strength === 'none') {
      strength = 'weak';
    }
  }

  if (saveCycles.state === 'present') {
    const cycles = saveCycles.value;
    verifiedFacts.push(`保存回数: ${cycles}回`);
    const timeSec = editingTimeSeconds.state === 'present' ? editingTimeSeconds.value : 0;
    if (cycles >= 3 && timeSec >= 60) {
      strength = 'strong';
    } else if (cycles >= 2 && strength !== 'strong') {
      strength = 'moderate';
    } else if (cycles >= 1 && strength === 'none') {
      strength = 'weak';
    }
  }

  return {
    routeId: 'activity_log',
    strength,
    verifiedFacts,
    neutralNote:
      verifiedFacts.length === 0
        ? 'このファイルには作業時間・操作ログが記録されていません（旧バージョンまたは設定未記録）。'
        : undefined,
  };
}

function evaluateProcessArtifactRoute(
  signals: ExtractedProvenanceSignals,
  wipEvidence?: WipEvidenceInput | null,
): RouteEvaluationResult {
  const { embeddedTimelapse, historyLog, snapshots } = signals.processArtifact;
  const verifiedFacts: string[] = [];
  let strength: EvidenceStrength = 'none';

  if (wipEvidence?.hasExternalTimelapse) {
    verifiedFacts.push('外部タイムラプス動画のハッシュが紐づけられています');
    strength = 'strong';
  }

  const allNotSupported =
    embeddedTimelapse.state === 'not_supported' &&
    historyLog.state === 'not_supported' &&
    snapshots.state === 'not_supported' &&
    !wipEvidence?.hasExternalTimelapse;

  if (allNotSupported) {
    return {
      routeId: 'process_artifact',
      strength: 'not_applicable',
      verifiedFacts: [],
      neutralNote: 'このファイル形式の仕様上、タイムラプスや保存履歴は記録されません（N/A）。',
    };
  }

  if (embeddedTimelapse.state === 'present' && embeddedTimelapse.value.detected) {
    const segs = embeddedTimelapse.value.segmentCount;
    verifiedFacts.push(
      segs ? `内蔵タイムラプスデータを検出（${segs}セグメント）` : '内蔵タイムラプスデータを検出',
    );
    strength = 'strong';
  }

  if (historyLog.state === 'present' && historyLog.value.entryCount > 0) {
    verifiedFacts.push(`編集履歴・ヒストリーログを検出（${historyLog.value.entryCount}件）`);
    if (historyLog.value.entryCount >= 10) {
      strength = 'strong';
    } else if (strength !== 'strong') {
      strength = 'moderate';
    }
  }

  if (snapshots.state === 'present' && snapshots.value.count > 0) {
    verifiedFacts.push(`スナップショットを検出（${snapshots.value.count}件）`);
    if (strength !== 'strong') {
      strength = 'moderate';
    }
  }

  return {
    routeId: 'process_artifact',
    strength,
    verifiedFacts,
    neutralNote:
      verifiedFacts.length === 0
        ? 'タイムラプス・履歴ログの記録はありません（設定オフ等で記録されない場合があります）。'
        : undefined,
  };
}

function evaluateStructureRoute(signals: ExtractedProvenanceSignals): {
  result: RouteEvaluationResult;
  emptyLayersOnlyNotice: ConsistencyNotice | null;
} {
  if (signals.structure.state === 'not_supported') {
    return {
      result: {
        routeId: 'structure',
        strength: 'not_applicable',
        verifiedFacts: [],
        neutralNote: 'このファイル形式ではレイヤー構造の詳細解析に対応していません（N/A）。',
      },
      emptyLayersOnlyNotice: null,
    };
  }

  if (signals.structure.state !== 'present') {
    return {
      result: {
        routeId: 'structure',
        strength: 'none',
        verifiedFacts: [],
        neutralNote: 'レイヤー構造情報を取得できませんでした。',
      },
      emptyLayersOnlyNotice: null,
    };
  }

  const s = signals.structure.value;
  const verifiedFacts: string[] = [];
  verifiedFacts.push(
    `レイヤー総数: ${s.totalLayerCount}（有効描画レイヤー: ${s.activePixelLayerCount}）`,
  );
  if (s.hiddenLayerCount > 0) {
    verifiedFacts.push(`非表示レイヤー（ラフ・ボツ案等）: ${s.hiddenLayerCount}枚`);
  }
  if (s.nonNormalBlendModes.length > 0) {
    verifiedFacts.push(`合成モード使用: ${s.nonNormalBlendModes.slice(0, 5).join(', ')}`);
  }
  if (s.maskOrClippingCount > 0) {
    verifiedFacts.push(`マスク・クリッピング使用: ${s.maskOrClippingCount}箇所`);
  }
  if (s.maxGroupDepth > 0) {
    verifiedFacts.push(`レイヤーグループ階層深度: ${s.maxGroupDepth}`);
  }

  let emptyLayersOnlyNotice: ConsistencyNotice | null = null;
  if (s.totalLayerCount >= 2 && s.activePixelLayerCount <= 1) {
    emptyLayersOnlyNotice = {
      code: 'EMPTY_LAYERS_ONLY',
      severity: 'info',
      messageJa:
        '複数レイヤーが存在しますが、描画が確認されたのは1レイヤーのみです（単一レイヤー厚塗り等の場合は自然な構成です）。',
      messageEn:
        'Multiple layers exist, but active pixels were found on only one layer (normal for single-layer painterly workflows).',
      recommendedAction: 'attach_wip',
    };
  }

  const hasSemanticComplexity =
    s.hiddenLayerCount >= 1 ||
    s.nonNormalBlendModes.length >= 1 ||
    s.maskOrClippingCount >= 1 ||
    s.maxGroupDepth >= 1;

  let strength: EvidenceStrength = 'none';
  if (s.activePixelLayerCount >= 5 || (s.activePixelLayerCount >= 3 && hasSemanticComplexity)) {
    strength = 'strong';
  } else if (s.activePixelLayerCount >= 2 || s.hasOverlappingTransparentLayers) {
    strength = 'moderate';
  }

  return {
    result: {
      routeId: 'structure',
      strength,
      verifiedFacts,
      neutralNote:
        strength === 'none'
          ? '単一レイヤー構成のため、レイヤー階層のみからは工程を読み取れません（他のルートやWIP補完で証明できます）。'
          : undefined,
    },
    emptyLayersOnlyNotice,
  };
}

function evaluateCanvasOverflowRoute(signals: ExtractedProvenanceSignals): RouteEvaluationResult {
  if (signals.canvasOverflow.state === 'not_supported') {
    return {
      routeId: 'canvas_overflow',
      strength: 'not_applicable',
      verifiedFacts: [],
      neutralNote: 'このファイル形式ではキャンバス外描画領域の解析に対応していません（N/A）。',
    };
  }

  if (signals.canvasOverflow.state !== 'present') {
    return {
      routeId: 'canvas_overflow',
      strength: 'none',
      verifiedFacts: [],
      neutralNote: 'キャンバス外への描画はみ出しは確認されませんでした。',
    };
  }

  const ov = signals.canvasOverflow.value;
  if (ov.overflowLayerCount >= 1 && ov.maxOverflowPx >= 16) {
    return {
      routeId: 'canvas_overflow',
      strength: 'strong',
      verifiedFacts: [
        `キャンバス外への描画はみ出しを検出（${ov.overflowLayerCount}レイヤー / 最大 ${ov.maxOverflowPx}px）`,
      ],
    };
  }

  if (ov.overflowLayerCount >= 1 && ov.maxOverflowPx >= 1) {
    return {
      routeId: 'canvas_overflow',
      strength: 'moderate',
      verifiedFacts: [
        `キャンバス外への軽微な描画はみ出しを検出（最大 ${ov.maxOverflowPx}px）`,
      ],
    };
  }

  return {
    routeId: 'canvas_overflow',
    strength: 'none',
    verifiedFacts: [],
    neutralNote: '描画領域はキャンバス内に収まっています。',
  };
}

function evaluateWipChainRoute(wipEvidence?: WipEvidenceInput | null): RouteEvaluationResult {
  if (!wipEvidence || wipEvidence.wipCount <= 0) {
    return {
      routeId: 'wip_chain',
      strength: 'none',
      verifiedFacts: [],
      neutralNote: '途中経過（WIP）画像はまだ添付されていません。',
    };
  }

  if (wipEvidence.wipCount >= 2) {
    return {
      routeId: 'wip_chain',
      strength: 'strong',
      verifiedFacts: [
        `途中経過（WIP）画像 ${wipEvidence.wipCount}枚のハッシュ連鎖を登録済み`,
      ],
    };
  }

  return {
    routeId: 'wip_chain',
    strength: 'moderate',
    verifiedFacts: ['途中経過（WIP）画像 1枚のハッシュを登録済み'],
  };
}

const STATUS_RANK: Record<ProvenanceVerificationStatus, number> = {
  format_unverified: 0,
  insufficient_evidence: 1,
  partial_evidence: 2,
  strong_evidence: 3,
};

function minStatus(
  a: ProvenanceVerificationStatus,
  b: ProvenanceVerificationStatus,
): ProvenanceVerificationStatus {
  return STATUS_RANK[a] <= STATUS_RANK[b] ? a : b;
}

function buildSupplementGuidance(
  status: ProvenanceVerificationStatus,
  notices: ConsistencyNotice[],
): SupplementGuidance {
  if (status === 'strong_evidence') {
    return {
      recommended: false,
      reasonJa: '作業ファイルまたは添付データから十分な制作工程の証拠が確認できました。',
      reasonEn: 'Sufficient creation process evidence was confirmed from the working file or attached records.',
      suggestedRoutes: [],
    };
  }

  if (notices.some((n) => n.code === 'IMAGE_BINDING_MISMATCH')) {
    return {
      recommended: true,
      reasonJa:
        '作業ファイルのプレビュー画像と完成画像に大きな差異が見られます。正しい作業ファイルを選択するか、途中経過（WIP）画像を添えてください。',
      reasonEn:
        'The working file preview differs significantly from the published artwork. Please verify the selected working file or attach WIP images.',
      suggestedRoutes: ['wip_chain', 'timelapse_file'],
    };
  }

  return {
    recommended: true,
    reasonJa:
      '形式や描き方の特性上、このファイル単体では制作工程を読み取りにくい状態です。途中経過（WIP）画像やタイムラプスを添えると証明の信頼度を高められます。',
    reasonEn:
      'Due to the file format, settings, or painting style, process evidence is limited in this file alone. Adding WIP images or a timelapse strengthens provenance.',
    suggestedRoutes: ['wip_chain', 'timelapse_file', 'project_with_history'],
  };
}

/**
 * OR条件ベースの多軸プロヴェナンス評価エンジン。
 * - 単一レイヤー厚塗り等の描き方の多様性を吸収する。
 * - N/A（not_supported）項目は減点しない。
 * - 極端な矛盾検知時もAI断定は一切行わず、中立なキャップと補完導線のみを返す。
 */
export function evaluateProvenance(input: EvaluateProvenanceInput): ProvenanceEvaluationReport {
  if (!input.formatValid || !input.signals) {
    return {
      status: 'format_unverified',
      routes: [],
      imageBinding: { checked: false, matched: null },
      consistencyNotices: [],
      supplementGuidance: {
        recommended: true,
        reasonJa: '作業ファイルの形式を確認できませんでした。対応形式のネイティブ作業ファイルを選択してください。',
        reasonEn: 'Could not verify the working file format. Please select a supported native project file.',
        suggestedRoutes: ['project_with_history', 'wip_chain'],
      },
    };
  }

  const { signals, wipEvidence } = input;

  // 1. 5ルート並列評価
  const r1 = evaluateActivityLogRoute(signals);
  const r2 = evaluateProcessArtifactRoute(signals, wipEvidence);
  const { result: r3, emptyLayersOnlyNotice } = evaluateStructureRoute(signals);
  const r4 = evaluateCanvasOverflowRoute(signals);
  const r5 = evaluateWipChainRoute(wipEvidence);
  const routes: RouteEvaluationResult[] = [r1, r2, r3, r4, r5];

  const consistencyNotices: ConsistencyNotice[] = [];
  if (emptyLayersOnlyNotice) {
    consistencyNotices.push(emptyLayersOnlyNotice);
  }

  // 2. OR集約による初期ステータス決定
  const strongCount = routes.filter((r) => r.strength === 'strong').length;
  const moderateCount = routes.filter((r) => r.strength === 'moderate').length;

  let status: ProvenanceVerificationStatus;
  if (strongCount >= 1 || moderateCount >= 2) {
    status = 'strong_evidence';
  } else if (moderateCount >= 1) {
    status = 'partial_evidence';
  } else {
    status = 'insufficient_evidence';
  }

  // 3. 完成画像と作業ファイル統合画像の pHash / dHash 同一性検証
  const imageBinding: ImageBindingSummary = { checked: false, matched: null };
  const mergedH =
    input.mergedHashes ??
    (input.mergedRaster ? computePerceptualHashes(input.mergedRaster) : null);
  const publishedH =
    input.publishedHashes ??
    (input.publishedRaster ? computePerceptualHashes(input.publishedRaster) : null);

  if (mergedH && publishedH) {
    const cmp = comparePerceptualHashes(mergedH, publishedH);
    imageBinding.checked = true;
    imageBinding.pHashHamming = cmp.pHashHamming;
    imageBinding.dHashHamming = cmp.dHashHamming;
    imageBinding.combinedSimilarityPct = cmp.combinedSimilarityPct;

    if (cmp.combinedSimilarityPct < 75 || cmp.pHashHamming > 16) {
      imageBinding.matched = false;
      consistencyNotices.push({
        code: 'IMAGE_BINDING_MISMATCH',
        severity: 'attention',
        capsStatusTo: 'insufficient_evidence',
        messageJa:
          '選択された作業ファイルのプレビュー画像と、署名対象の完成画像が大きく異なっています。正しい作業ファイルかご確認ください。',
        messageEn:
          'The working file preview differs substantially from the target artwork. Please confirm you selected the matching project file.',
        recommendedAction: 'reselect_source_file',
      });
    } else {
      imageBinding.matched = true;
    }
  }

  // 4. 仕様上必須記録される形式における極端な矛盾チェック（非断定・補完誘導のみ）
  const complexity = input.mergedRaster ? estimateVisualComplexity(input.mergedRaster) : null;
  if (complexity?.isHighDensityColorArtwork) {
    const timeField = signals.activityLog.editingTimeSeconds;
    const saveField = signals.activityLog.saveCycles;
    const strokeField = signals.activityLog.strokeCount;

    if (
      timeField.state === 'present' &&
      timeField.value < 15 &&
      (saveField.state !== 'present' || saveField.value <= 1)
    ) {
      consistencyNotices.push({
        code: 'ACTIVITY_TIME_DISPROPORTIONATE',
        severity: 'attention',
        capsStatusTo: 'insufficient_evidence',
        messageJa:
          'このファイル単体では制作工程の裏付けが不十分です（別ソフトからの取り込みや統合保存の場合も含みます）。途中経過（WIP）画像や元の作業ファイルを添えると証明の信頼度を高められます。',
        messageEn:
          'This file alone provides limited process backing (including cases where artwork was imported from another app). Attaching WIP images or the original project file strengthens provenance.',
        recommendedAction: 'attach_wip',
      });
    }

    if (strokeField.state === 'present' && strokeField.value < 3) {
      consistencyNotices.push({
        code: 'STROKE_COUNT_DISPROPORTIONATE',
        severity: 'attention',
        capsStatusTo: 'insufficient_evidence',
        messageJa:
          '記録されたストローク数が非常に少ないため、このファイル単体では制作工程の裏付けが不十分です。途中経過（WIP）画像やタイムラプスを添えると証明の信頼度を高められます。',
        messageEn:
          'Recorded stroke count is very low, so this file alone provides limited process backing. Attaching WIP images or a timelapse strengthens provenance.',
        recommendedAction: 'attach_wip',
      });
    }
  }

  // 5. 上限キャップ適用（ただし WIP連鎖 または 外部タイムラプス が strong の場合は別ソフト移行を救済）
  const hasStrongExternalSupplement =
    r5.strength === 'strong' || Boolean(wipEvidence?.hasExternalTimelapse);

  for (const notice of consistencyNotices) {
    if (!notice.capsStatusTo) continue;
    if (
      hasStrongExternalSupplement &&
      (notice.code === 'ACTIVITY_TIME_DISPROPORTIONATE' ||
        notice.code === 'STROKE_COUNT_DISPROPORTIONATE')
    ) {
      // 別ソフトからの統合移行＋WIP添付ケースを救済
      status = minStatus(status, 'partial_evidence');
    } else {
      status = minStatus(status, notice.capsStatusTo);
    }
  }

  const supplementGuidance = buildSupplementGuidance(status, consistencyNotices);

  return {
    status,
    routes,
    imageBinding,
    consistencyNotices,
    supplementGuidance,
  };
}
