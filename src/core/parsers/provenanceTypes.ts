import type { NativeProjectFormat } from '../manifest/proofV2';

/**
 * すべての抽出項目に適用される4状態ユニオン。
 * "not_supported" (N/A) と "absent" (未記録) を型レベルで厳密に分離する。
 */
export type EvidenceField<T> =
  | { state: 'present'; value: T; source?: string }
  | { state: 'absent'; reason?: string }
  | { state: 'not_supported'; reason?: string }
  | { state: 'parse_error'; errorCode: string };

/** キャンバス外はみ出し（Out-of-Bounds Drawing）の解析結果 */
export interface CanvasOverflowMetrics {
  /** キャンバス領域外に描画ピクセル/BBoxを持つレイヤー数 */
  overflowLayerCount: number;
  /** キャンバス外にはみ出している最大ピクセル数（上下左右の最大値） */
  maxOverflowPx: number;
  /** 単一レイヤーであってもキャンバス外描画が確認されたか */
  detectedOnSingleLayer: boolean;
}

/** 構造解析メトリクス（意味的整合性を含む） */
export interface StructuralEvidenceMetrics {
  totalLayerCount: number;
  visibleLayerCount: number;
  hiddenLayerCount: number;
  /** フォルダ/グループ階層の最大深度（フラットなら 0） */
  maxGroupDepth: number;
  /** 使用されている合成モードの種類（'normal' 以外を含む） */
  nonNormalBlendModes: string[];
  /** クリッピングマスクやレイヤーマスクの使用数 */
  maskOrClippingCount: number;
  /** 有効ピクセルを持つ非空レイヤー数（空レイヤー水増し除外） */
  activePixelLayerCount: number;
  /** 透過領域を持つレイヤー同士の重なりが検出されたか */
  hasOverlappingTransparentLayers: boolean;
}

/** 時間・操作ログ系メトリクス */
export interface ActivityLogMetrics {
  /** 制作・編集時間（秒） */
  editingTimeSeconds: EvidenceField<number>;
  /** 保存回数（Krita editing-cycles 等） */
  saveCycles: EvidenceField<number>;
  /** 総ストローク数（Procreate strokeCount 等） */
  strokeCount: EvidenceField<number>;
}

/** 工程データ系メトリクス */
export interface ProcessArtifactMetrics {
  /** 内蔵タイムラプスの有無と推定サイズ/セグメント数 */
  embeddedTimelapse: EvidenceField<{
    detected: boolean;
    segmentCount?: number;
    estimatedBytes?: number;
  }>;
  /** 保存履歴・ヒストリーログ（PSD XMP History / Affinity History） */
  historyLog: EvidenceField<{
    entryCount: number;
    hasDetailedActions: boolean;
  }>;
  /** スナップショット数（Affinity 等） */
  snapshots: EvidenceField<{ count: number }>;
}

/** パーサーが返す統一プロヴェナンス抽出結果 */
export interface ExtractedProvenanceSignals {
  format: NativeProjectFormat;
  formatVersion?: string;
  softwareSignature: string;
  canvasWidth: number;
  canvasHeight: number;
  activityLog: ActivityLogMetrics;
  processArtifact: ProcessArtifactMetrics;
  structure: EvidenceField<StructuralEvidenceMetrics>;
  canvasOverflow: EvidenceField<CanvasOverflowMetrics>;
  /** XMP CreateDate/ModifyDate 等の参考情報（評価スコアには直結させない） */
  informationalTimestamps?: {
    createdAt?: string;
    modifiedAt?: string;
  };
}

/**
 * ホワイトリスト方式の最終ステータス（非断定・冤罪ゼロ設計）。
 * ブラックリスト的な断定ステータスは型レベルで存在させない。
 */
export type ProvenanceVerificationStatus =
  | 'strong_evidence'
  | 'partial_evidence'
  | 'insufficient_evidence'
  | 'format_unverified';

/** 5つのOR評価ルート */
export type EvidenceRouteId =
  | 'activity_log'
  | 'process_artifact'
  | 'structure'
  | 'canvas_overflow'
  | 'wip_chain';

export type EvidenceStrength = 'strong' | 'moderate' | 'weak' | 'none' | 'not_applicable';

export interface RouteEvaluationResult {
  routeId: EvidenceRouteId;
  strength: EvidenceStrength;
  /** ユーザーにそのまま提示できる客観的事実の要約 */
  verifiedFacts: string[];
  /** N/A または未記録の理由（中立表現） */
  neutralNote?: string;
}

/**
 * 整合性・矛盾チェック結果（断定禁止）。
 * 検知時も断定はせず、証拠強度の上限キャップと補完ルート誘導のみを行う。
 */
export type ConsistencyNoticeCode =
  | 'IMAGE_BINDING_MISMATCH'
  | 'ACTIVITY_TIME_DISPROPORTIONATE'
  | 'STROKE_COUNT_DISPROPORTIONATE'
  | 'EMPTY_LAYERS_ONLY';

export interface ConsistencyNotice {
  code: ConsistencyNoticeCode;
  severity: 'info' | 'attention';
  capsStatusTo?: 'partial_evidence' | 'insufficient_evidence';
  messageJa: string;
  messageEn: string;
  recommendedAction: 'attach_wip' | 'attach_timelapse' | 'reselect_source_file';
}

export interface WipEvidenceInput {
  /** ハッシュ登録済みのWIP画像枚数 */
  wipCount: number;
  /** 外部タイムラプス動画が添付されているか */
  hasExternalTimelapse?: boolean;
  /** WIPのタイムスタンプ順序または段階的類似性が確認済みか */
  sequenceVerified?: boolean;
}

export interface ImageBindingSummary {
  checked: boolean;
  matched: boolean | null;
  pHashHamming?: number;
  dHashHamming?: number;
  combinedSimilarityPct?: number;
}

export interface SupplementGuidance {
  recommended: boolean;
  reasonJa: string;
  reasonEn: string;
  suggestedRoutes: Array<'wip_chain' | 'timelapse_file' | 'project_with_history'>;
}

/** 統合評価レポート */
export interface ProvenanceEvaluationReport {
  status: ProvenanceVerificationStatus;
  routes: RouteEvaluationResult[];
  imageBinding: ImageBindingSummary;
  consistencyNotices: ConsistencyNotice[];
  supplementGuidance: SupplementGuidance;
}

export function fieldPresent<T>(value: T, source?: string): EvidenceField<T> {
  return source ? { state: 'present', value, source } : { state: 'present', value };
}

export function fieldAbsent<T = never>(reason?: string): EvidenceField<T> {
  return reason ? { state: 'absent', reason } : { state: 'absent' };
}

export function fieldNotSupported<T = never>(reason?: string): EvidenceField<T> {
  return reason ? { state: 'not_supported', reason } : { state: 'not_supported' };
}

export function fieldParseError<T = never>(errorCode: string): EvidenceField<T> {
  return { state: 'parse_error', errorCode };
}
