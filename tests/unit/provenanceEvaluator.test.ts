import { describe, expect, it } from 'vitest';
import type { CanonicalRaster } from '../../src/core/image/pngCodec';
import {
  fieldAbsent,
  fieldNotSupported,
  fieldPresent,
  type ExtractedProvenanceSignals,
} from '../../src/core/parsers/provenanceTypes';
import {
  estimateVisualComplexity,
  evaluateProvenance,
} from '../../src/core/verify/provenanceEvaluator';

function makeHighDensityColorRaster(width = 64, height = 64): CanonicalRaster {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // High-frequency colorful pattern with strong edges and many quantized colors
      data[idx] = ((x * 37 + y * 17) ^ (x * y)) & 0xff;
      data[idx + 1] = ((x * 13 + y * 53) ^ ((x + 7) * (y + 3))) & 0xff;
      data[idx + 2] = ((x * 71 + y * 29) ^ (x * 11)) & 0xff;
      data[idx + 3] = 255;
    }
  }
  return { width, height, data };
}

function makeDifferentRaster(width = 64, height = 64): CanonicalRaster {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const isLeft = x < width / 2;
      data[idx] = isLeft ? 240 : 15;
      data[idx + 1] = isLeft ? 240 : 15;
      data[idx + 2] = isLeft ? 240 : 15;
      data[idx + 3] = 255;
    }
  }
  return { width, height, data };
}

function makeBasePsdSignals(
  overrides: Partial<ExtractedProvenanceSignals> = {},
): ExtractedProvenanceSignals {
  return {
    format: 'PSD',
    formatVersion: 'PSD-1',
    softwareSignature: 'Adobe Photoshop (PSD)',
    canvasWidth: 2048,
    canvasHeight: 2048,
    activityLog: {
      editingTimeSeconds: fieldNotSupported('PSD N/A'),
      saveCycles: fieldNotSupported('PSD N/A'),
      strokeCount: fieldNotSupported('PSD N/A'),
    },
    processArtifact: {
      embeddedTimelapse: fieldNotSupported('PSD N/A'),
      historyLog: fieldAbsent('History log off'),
      snapshots: fieldNotSupported('PSD N/A'),
    },
    structure: fieldPresent({
      totalLayerCount: 1,
      visibleLayerCount: 1,
      hiddenLayerCount: 0,
      maxGroupDepth: 0,
      nonNormalBlendModes: [],
      maskOrClippingCount: 0,
      activePixelLayerCount: 1,
      hasOverlappingTransparentLayers: false,
    }),
    canvasOverflow: fieldPresent({
      overflowLayerCount: 0,
      maxOverflowPx: 0,
      detectedOnSingleLayer: false,
    }),
    ...overrides,
  };
}

const BANNED_ACCUSATORY_TERMS = ['AI生成', '疑い', '偽装の疑い', '不審', '人間ではない'];

function assertNoBannedWords(report: ReturnType<typeof evaluateProvenance>): void {
  const serialized = JSON.stringify(report);
  for (const term of BANNED_ACCUSATORY_TERMS) {
    expect(serialized).not.toContain(term);
  }
}

describe('provenanceEvaluator — Zero False-Positive & OR-Route Evidence Model', () => {
  it('FP-01: single-layer painterly PSD with canvas overflow achieves strong_evidence', () => {
    const signals = makeBasePsdSignals({
      canvasOverflow: fieldPresent({
        overflowLayerCount: 1,
        maxOverflowPx: 32,
        detectedOnSingleLayer: true,
      }),
    });

    const report = evaluateProvenance({ formatValid: true, signals });
    expect(report.status).toBe('strong_evidence');
    expect(report.routes.find((r) => r.routeId === 'canvas_overflow')?.strength).toBe('strong');
    expect(report.routes.find((r) => r.routeId === 'activity_log')?.strength).toBe('not_applicable');
    assertNoBannedWords(report);
  });

  it('FP-02: single-layer default PSD without overflow yields neutral insufficient_evidence with supplement guidance', () => {
    const signals = makeBasePsdSignals();
    const report = evaluateProvenance({ formatValid: true, signals });

    expect(report.status).toBe('insufficient_evidence');
    expect(report.supplementGuidance.recommended).toBe(true);
    expect(report.supplementGuidance.suggestedRoutes).toContain('wip_chain');
    assertNoBannedWords(report);
  });

  it('FP-03: single-layer CLIP Ver.2.3+ with recorded work time achieves strong_evidence', () => {
    const signals: ExtractedProvenanceSignals = {
      format: 'CLIP',
      formatVersion: 'CLIP-2.3+',
      softwareSignature: 'Clip Studio Paint (.clip)',
      canvasWidth: 2048,
      canvasHeight: 2048,
      activityLog: {
        editingTimeSeconds: fieldPresent(3600, 'clip:WorkTime'),
        saveCycles: fieldNotSupported(),
        strokeCount: fieldNotSupported(),
      },
      processArtifact: {
        embeddedTimelapse: fieldAbsent(),
        historyLog: fieldNotSupported(),
        snapshots: fieldNotSupported(),
      },
      structure: fieldPresent({
        totalLayerCount: 1,
        visibleLayerCount: 1,
        hiddenLayerCount: 0,
        maxGroupDepth: 0,
        nonNormalBlendModes: [],
        maskOrClippingCount: 0,
        activePixelLayerCount: 1,
        hasOverlappingTransparentLayers: false,
      }),
      canvasOverflow: fieldAbsent(),
    };

    const report = evaluateProvenance({ formatValid: true, signals });
    expect(report.status).toBe('strong_evidence');
    expect(report.routes.find((r) => r.routeId === 'activity_log')?.strength).toBe('strong');
    assertNoBannedWords(report);
  });

  it('FP-04: legacy CLIP (pre-2.3) treats work time as N/A and evaluates via structure route', () => {
    const signals: ExtractedProvenanceSignals = {
      format: 'CLIP',
      formatVersion: 'CLIP-legacy',
      softwareSignature: 'Clip Studio Paint (.clip)',
      canvasWidth: 2048,
      canvasHeight: 2048,
      activityLog: {
        editingTimeSeconds: fieldNotSupported('CLIP pre-2.3'),
        saveCycles: fieldNotSupported(),
        strokeCount: fieldNotSupported(),
      },
      processArtifact: {
        embeddedTimelapse: fieldAbsent(),
        historyLog: fieldNotSupported(),
        snapshots: fieldNotSupported(),
      },
      structure: fieldPresent({
        totalLayerCount: 5,
        visibleLayerCount: 4,
        hiddenLayerCount: 1,
        maxGroupDepth: 1,
        nonNormalBlendModes: ['multiply'],
        maskOrClippingCount: 1,
        activePixelLayerCount: 4,
        hasOverlappingTransparentLayers: true,
      }),
      canvasOverflow: fieldAbsent(),
    };

    const report = evaluateProvenance({ formatValid: true, signals });
    expect(report.status).toBe('strong_evidence');
    expect(report.consistencyNotices).toHaveLength(0);
    assertNoBannedWords(report);
  });

  it('FP-05: cross-app flattened KRA (10s, 1 save) + 2 WIP images is rescued to partial_evidence without accusation', () => {
    const denseRaster = makeHighDensityColorRaster();
    expect(estimateVisualComplexity(denseRaster).isHighDensityColorArtwork).toBe(true);

    const signals: ExtractedProvenanceSignals = {
      format: 'KRA',
      softwareSignature: 'Krita (.kra)',
      canvasWidth: 2048,
      canvasHeight: 2048,
      activityLog: {
        editingTimeSeconds: fieldPresent(10, 'kra:documentinfo.xml:editing-time'),
        saveCycles: fieldPresent(1, 'kra:documentinfo.xml:editing-cycles'),
        strokeCount: fieldNotSupported(),
      },
      processArtifact: {
        embeddedTimelapse: fieldNotSupported(),
        historyLog: fieldNotSupported(),
        snapshots: fieldNotSupported(),
      },
      structure: fieldPresent({
        totalLayerCount: 1,
        visibleLayerCount: 1,
        hiddenLayerCount: 0,
        maxGroupDepth: 0,
        nonNormalBlendModes: [],
        maskOrClippingCount: 0,
        activePixelLayerCount: 1,
        hasOverlappingTransparentLayers: false,
      }),
      canvasOverflow: fieldAbsent(),
    };

    const report = evaluateProvenance({
      formatValid: true,
      signals,
      mergedRaster: denseRaster,
      publishedRaster: denseRaster,
      wipEvidence: { wipCount: 2, sequenceVerified: true },
    });

    expect(report.status).toBe('partial_evidence');
    expect(report.consistencyNotices.some((n) => n.code === 'ACTIVITY_TIME_DISPROPORTIONATE')).toBe(
      true,
    );
    assertNoBannedWords(report);
  });

  it('IG-02: high-density pasted image in CLIP 2.3+ (5s, no WIP) caps to insufficient_evidence neutrally', () => {
    const denseRaster = makeHighDensityColorRaster();
    const signals: ExtractedProvenanceSignals = {
      format: 'CLIP',
      formatVersion: 'CLIP-2.3+',
      softwareSignature: 'Clip Studio Paint (.clip)',
      canvasWidth: 2048,
      canvasHeight: 2048,
      activityLog: {
        editingTimeSeconds: fieldPresent(5, 'clip:WorkTime'),
        saveCycles: fieldNotSupported(),
        strokeCount: fieldNotSupported(),
      },
      processArtifact: {
        embeddedTimelapse: fieldAbsent(),
        historyLog: fieldNotSupported(),
        snapshots: fieldNotSupported(),
      },
      structure: fieldPresent({
        totalLayerCount: 1,
        visibleLayerCount: 1,
        hiddenLayerCount: 0,
        maxGroupDepth: 0,
        nonNormalBlendModes: [],
        maskOrClippingCount: 0,
        activePixelLayerCount: 1,
        hasOverlappingTransparentLayers: false,
      }),
      canvasOverflow: fieldAbsent(),
    };

    const report = evaluateProvenance({
      formatValid: true,
      signals,
      mergedRaster: denseRaster,
      publishedRaster: denseRaster,
    });

    expect(report.status).toBe('insufficient_evidence');
    expect(report.consistencyNotices.some((n) => n.code === 'ACTIVITY_TIME_DISPROPORTIONATE')).toBe(
      true,
    );
    assertNoBannedWords(report);
  });

  it('IG-03: PSD padded with 9 empty layers does not achieve strong structure evidence', () => {
    const signals = makeBasePsdSignals({
      structure: fieldPresent({
        totalLayerCount: 10,
        visibleLayerCount: 10,
        hiddenLayerCount: 0,
        maxGroupDepth: 0,
        nonNormalBlendModes: [],
        maskOrClippingCount: 0,
        activePixelLayerCount: 1,
        hasOverlappingTransparentLayers: false,
      }),
    });

    const report = evaluateProvenance({ formatValid: true, signals });
    expect(report.status).toBe('insufficient_evidence');
    expect(report.consistencyNotices.some((n) => n.code === 'EMPTY_LAYERS_ONLY')).toBe(true);
    assertNoBannedWords(report);
  });

  it('IG-04 & IG-05: detects mismatched working file via pHash and accepts identical artwork', () => {
    const denseRaster = makeHighDensityColorRaster();
    const otherRaster = makeDifferentRaster();
    const strongSignals = makeBasePsdSignals({
      canvasOverflow: fieldPresent({
        overflowLayerCount: 1,
        maxOverflowPx: 40,
        detectedOnSingleLayer: true,
      }),
    });

    const matchedReport = evaluateProvenance({
      formatValid: true,
      signals: strongSignals,
      mergedRaster: denseRaster,
      publishedRaster: denseRaster,
    });
    expect(matchedReport.imageBinding.checked).toBe(true);
    expect(matchedReport.imageBinding.matched).toBe(true);
    expect(matchedReport.status).toBe('strong_evidence');

    const mismatchedReport = evaluateProvenance({
      formatValid: true,
      signals: strongSignals,
      mergedRaster: denseRaster,
      publishedRaster: otherRaster,
    });
    expect(mismatchedReport.imageBinding.checked).toBe(true);
    expect(mismatchedReport.imageBinding.matched).toBe(false);
    expect(mismatchedReport.status).toBe('insufficient_evidence');
    expect(mismatchedReport.consistencyNotices.some((n) => n.code === 'IMAGE_BINDING_MISMATCH')).toBe(
      true,
    );
    assertNoBannedWords(mismatchedReport);
  });
});
