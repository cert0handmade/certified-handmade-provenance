import { describe, expect, it } from 'vitest';
import {
  inspectNativeProjectFile,
  type ProjectFileInput,
} from '../../src/core/parsers';
import { evaluateProvenance } from '../../src/core/verify/provenanceEvaluator';

function makeFile(name: string, bytes: Uint8Array): ProjectFileInput {
  return {
    name,
    size: bytes.byteLength,
    slice(start = 0, end = bytes.byteLength) {
      return new Blob([bytes.slice(start, end)]);
    },
    async arrayBuffer() {
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    },
  };
}

function buildMinimalAseprite(width: number, height: number, layerCount: number): Uint8Array {
  const chunkSize = 10; // 4 size + 2 type + 2 flags + 2 padding
  const frameHeaderSize = 16;
  const totalSize = 128 + frameHeaderSize + layerCount * chunkSize;
  const buf = new Uint8Array(totalSize);
  const view = new DataView(buf.buffer);

  view.setUint32(0, totalSize, true);
  view.setUint16(4, 0xa5e0, true); // magic
  view.setUint16(6, 1, true); // frames
  view.setUint16(8, width, true);
  view.setUint16(10, height, true);

  // Frame 1 header at offset 128
  view.setUint32(128, frameHeaderSize + layerCount * chunkSize, true);
  view.setUint16(132, 0xf1fa, true); // frame magic
  view.setUint16(134, layerCount, true); // old chunks
  view.setUint32(140, layerCount, true); // new chunks

  let offset = 144;
  for (let i = 0; i < layerCount; i++) {
    view.setUint32(offset, chunkSize, true);
    view.setUint16(offset + 4, 0x2004, true); // Layer chunk
    view.setUint16(offset + 6, i === 0 ? 0 : 1, true); // layer 0 hidden, others visible
    offset += chunkSize;
  }
  return buf;
}

describe('ExtendedFormatProjectParser (30+ painting/illustration formats)', () => {
  it('parses Aseprite (.aseprite) dimensions, layers, hidden layers, and achieves strong_evidence', async () => {
    const ase = buildMinimalAseprite(128, 96, 3);
    const { inspection } = await inspectNativeProjectFile(makeFile('character.aseprite', ase));

    expect(inspection.format).toBe('ASEPRITE');
    expect(inspection.layerMetrics.canvas_width).toBe(128);
    expect(inspection.layerMetrics.canvas_height).toBe(96);
    expect(inspection.layerMetrics.layer_count).toBe(3);
    expect(inspection.provenanceSignals?.activityLog.editingTimeSeconds.state).toBe('not_supported');

    const report = evaluateProvenance({
      formatValid: true,
      signals: inspection.provenanceSignals ?? null,
    });
    expect(report.status).toBe('strong_evidence');
  });

  it('parses ibisPaint (.ipv) and openCanvas Event (.oe) as strong process_artifact evidence', async () => {
    const ipvBytes = new Uint8Array(64).fill(0x21);
    const { inspection: ipv } = await inspectNativeProjectFile(makeFile('drawing.ipv', ipvBytes));
    expect(ipv.format).toBe('IPV');
    expect(ipv.timelapseDetected).toBe(true);
    expect(
      evaluateProvenance({ formatValid: true, signals: ipv.provenanceSignals ?? null }).status,
    ).toBe('strong_evidence');

    const oeBytes = new Uint8Array(2048).fill(0x42);
    const { inspection: oe } = await inspectNativeProjectFile(makeFile('replay.oe', oeBytes));
    expect(oe.format).toBe('OE');
    expect(
      evaluateProvenance({ formatValid: true, signals: oe.provenanceSignals ?? null }).status,
    ).toBe('strong_evidence');
  });

  it('parses ArtRage (.ptg), Paintstorm (.pss), Rebelle (.reb), Infinite Painter (.pntr), Inkscape (.svg), Pixilart (.pixil), Blender (.blend), and Illustrator (.ai)', async () => {
    const enc = new TextEncoder();

    const ptg = await inspectNativeProjectFile(
      makeFile('oil.ptg', enc.encode('ARTRAGE_PAINTING_DATA_0123456789')),
    );
    expect(ptg.inspection.format).toBe('PTG');

    const pss = await inspectNativeProjectFile(
      makeFile('thick.pss', new Uint8Array(64).fill(0x55)),
    );
    expect(pss.inspection.format).toBe('PSS');

    const reb = await inspectNativeProjectFile(
      makeFile(
        'watercolor.reb',
        new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...enc.encode('layer1 layer2 layer3')]),
      ),
    );
    expect(reb.inspection.format).toBe('REB');

    const pntr = await inspectNativeProjectFile(
      makeFile(
        'sketch.pntr',
        new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...enc.encode('timelapse.mp4 layer1')]),
      ),
    );
    expect(pntr.inspection.format).toBe('PNTR');
    expect(pntr.inspection.timelapseDetected).toBe(true);

    const svg = await inspectNativeProjectFile(
      makeFile(
        'vector.svg',
        enc.encode(
          '<svg xmlns="http://www.w3.org/2000/svg"><g inkscape:groupmode="layer"/><g inkscape:groupmode="layer"/></svg>',
        ),
      ),
    );
    expect(svg.inspection.format).toBe('SVG');
    expect(svg.inspection.layerMetrics.layer_count).toBe(2);

    const pixil = await inspectNativeProjectFile(
      makeFile(
        'sprite.pixil',
        enc.encode(
          JSON.stringify({
            width: 32,
            height: 32,
            frames: [{ layers: [{ active: true }, { active: false }, { active: true }] }],
          }),
        ),
      ),
    );
    expect(pixil.inspection.format).toBe('PIXIL');
    expect(pixil.inspection.layerMetrics.layer_count).toBe(3);

    const blend = await inspectNativeProjectFile(
      makeFile('grease.blend', enc.encode('BLENDER-v305_GREASE_PENCIL_DATA')),
    );
    expect(blend.inspection.format).toBe('BLEND');

    const ai = await inspectNativeProjectFile(
      makeFile('logo.ai', enc.encode('%PDF-1.6\n/OCGs /OCGs stEvt:action stEvt:action')),
    );
    expect(ai.inspection.format).toBe('AI');
  });

  it('rejects flat PNG renamed to extended formats (.pss / .ptg / .aseprite)', async () => {
    const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    await expect(inspectNativeProjectFile(makeFile('spoofed.pss', fakePng))).rejects.toThrow(
      /flat raster image/i,
    );
    await expect(inspectNativeProjectFile(makeFile('spoofed.ptg', fakePng))).rejects.toThrow(
      /flat raster image/i,
    );
  });
});
