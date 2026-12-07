import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProvenanceEvidencePanel } from '../../src/components/ProvenanceEvidencePanel';
import {
  fieldAbsent,
  fieldNotSupported,
  fieldPresent,
} from '../../src/core/parsers/provenanceTypes';
import { evaluateProvenance } from '../../src/core/verify/provenanceEvaluator';

describe('ProvenanceEvidencePanel', () => {
  it('renders neutral insufficient_evidence with N/A labels and constructive WIP supplement actions', () => {
    const report = evaluateProvenance({
      formatValid: true,
      signals: {
        format: 'PSD',
        softwareSignature: 'Adobe Photoshop (PSD)',
        canvasWidth: 2048,
        canvasHeight: 2048,
        activityLog: {
          editingTimeSeconds: fieldNotSupported(),
          saveCycles: fieldNotSupported(),
          strokeCount: fieldNotSupported(),
        },
        processArtifact: {
          embeddedTimelapse: fieldNotSupported(),
          historyLog: fieldAbsent(),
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
        canvasOverflow: fieldPresent({
          overflowLayerCount: 0,
          maxOverflowPx: 0,
          detectedOnSingleLayer: false,
        }),
      },
    });

    const onAttachWip = vi.fn();
    const onAttachTimelapse = vi.fn();
    const onContinue = vi.fn();

    const { container } = render(
      <ProvenanceEvidencePanel
        report={report}
        locale="ja"
        onAttachWip={onAttachWip}
        onAttachTimelapse={onAttachTimelapse}
        onContinueWithoutSupplement={onContinue}
      />,
    );

    expect(screen.getByTestId('provenance-status-badge')).toHaveTextContent(
      '単体では工程確認が限定的',
    );
    expect(screen.getByText('仕様上記録なし (N/A)')).toBeInTheDocument();
    expect(screen.getByTestId('provenance-supplement-card')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '途中経過（WIP）画像を追加' }));
    expect(onAttachWip).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'タイムラプスを追加' }));
    expect(onAttachTimelapse).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'このまま証明書を作成' }));
    expect(onContinue).toHaveBeenCalledTimes(1);

    const renderedText = container.textContent ?? '';
    for (const banned of ['AI生成', '疑い', '偽装', '不審']) {
      expect(renderedText).not.toContain(banned);
    }
  });
});
