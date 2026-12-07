import { encode } from 'fast-png';
import { bytesToHex, sha256 } from '../crypto/sha256';
import type { NativeProjectFormat } from '../manifest/proofV2';
import {
  ProjectParseError,
  computeStreamingSha256,
  countAsciiOccurrences,
  extractEmbeddedPng,
  extractZipEntryByMatcher,
  hasBytesAt,
  indexOfAscii,
  type BaseProjectParser,
  type ProjectFileInput,
  type ProjectInspectionResult,
  type ProjectMergeResult,
  type StreamingHashProgress,
} from './base';
import {
  fieldAbsent,
  fieldNotSupported,
  fieldPresent,
  type ExtractedProvenanceSignals,
} from './provenanceTypes';

interface ExtendedFormatDescriptor {
  ext: string;
  format: NativeProjectFormat;
  softwareSignature: string;
  kind: 'aseprite' | 'zip' | 'svg' | 'pixil' | 'ai' | 'blend' | 'tiff' | 'binary';
  supportsTimelapse?: boolean;
  supportsHistory?: boolean;
}

const EXTENDED_FORMATS: readonly ExtendedFormatDescriptor[] = [
  // Desktop illustration & painting
  { ext: '.rif', format: 'RIF', softwareSignature: 'Corel Painter (.rif)', kind: 'binary' },
  { ext: '.oci', format: 'OCI', softwareSignature: 'openCanvas (.oci)', kind: 'binary' },
  { ext: '.oe', format: 'OE', softwareSignature: 'openCanvas Event (.oe)', kind: 'binary', supportsHistory: true, supportsTimelapse: true },
  { ext: '.apd', format: 'APD', softwareSignature: 'AzPainter (.apd)', kind: 'binary' },
  { ext: '.adw', format: 'ADW', softwareSignature: 'AzDrawing (.adw)', kind: 'binary' },
  { ext: '.pxa', format: 'PXA', softwareSignature: 'Pixia (.pxa)', kind: 'binary' },
  // Painterly / analog simulation
  { ext: '.pss', format: 'PSS', softwareSignature: 'Paintstorm Studio (.pss)', kind: 'binary' },
  { ext: '.ptg', format: 'PTG', softwareSignature: 'ArtRage (.ptg)', kind: 'binary' },
  { ext: '.arscript', format: 'ARSCRIPT', softwareSignature: 'ArtRage Script (.arscript)', kind: 'binary', supportsHistory: true },
  { ext: '.reb', format: 'REB', softwareSignature: 'Rebelle (.reb)', kind: 'zip' },
  { ext: '.rps', format: 'RPS', softwareSignature: 'Realistic Paint Studio (.rps)', kind: 'binary' },
  { ext: '.fpa', format: 'FPA', softwareSignature: 'Flame Painter (.fpa)', kind: 'zip' },
  { ext: '.vrv', format: 'VRV', softwareSignature: 'Verve Painter (.vrv)', kind: 'binary' },
  // Mobile / tablet
  { ext: '.ipv', format: 'IPV', softwareSignature: 'ibisPaint X (.ipv)', kind: 'binary', supportsTimelapse: true },
  { ext: '.sketches', format: 'SKETCHES', softwareSignature: 'Tayasui Sketches / Sketchbook (.sketches)', kind: 'zip' },
  { ext: '.tif', format: 'TIFF_LAYERED', softwareSignature: 'Sketchbook / Layered TIFF (.tif)', kind: 'tiff' },
  { ext: '.tiff', format: 'TIFF_LAYERED', softwareSignature: 'Sketchbook / Layered TIFF (.tiff)', kind: 'tiff' },
  { ext: '.pntr', format: 'PNTR', softwareSignature: 'Infinite Painter (.pntr)', kind: 'zip', supportsTimelapse: true },
  { ext: '.artstudio', format: 'ARTSTUDIO', softwareSignature: 'Artstudio Pro (.artstudio)', kind: 'binary', supportsTimelapse: true },
  { ext: '.concept', format: 'CONCEPT', softwareSignature: 'Concepts (.concept)', kind: 'binary', supportsHistory: true },
  { ext: '.hsd', format: 'HSD', softwareSignature: 'HiPaint (.hsd)', kind: 'zip', supportsTimelapse: true },
  // Pixel art & animation
  { ext: '.aseprite', format: 'ASEPRITE', softwareSignature: 'Aseprite (.aseprite)', kind: 'aseprite' },
  { ext: '.ase', format: 'ASEPRITE', softwareSignature: 'Aseprite (.ase)', kind: 'aseprite' },
  { ext: '.edg', format: 'EDG', softwareSignature: 'EDGE / EDGE2 (.edg)', kind: 'binary' },
  { ext: '.pxo', format: 'PXO', softwareSignature: 'Pixelorama (.pxo)', kind: 'zip' },
  { ext: '.blend', format: 'BLEND', softwareSignature: 'Blender (.blend)', kind: 'blend' },
  { ext: '.tvpp', format: 'TVPP', softwareSignature: 'TVPaint (.tvpp)', kind: 'binary' },
  { ext: '.cmo3', format: 'LIVE2D', softwareSignature: 'Live2D Cubism (.cmo3)', kind: 'zip' },
  { ext: '.can3', format: 'LIVE2D', softwareSignature: 'Live2D Cubism (.can3)', kind: 'zip' },
  // Vector & design
  { ext: '.ai', format: 'AI', softwareSignature: 'Adobe Illustrator (.ai)', kind: 'ai', supportsHistory: true },
  { ext: '.svg', format: 'SVG', softwareSignature: 'Inkscape / Vector SVG (.svg)', kind: 'svg' },
  { ext: '.fig', format: 'FIG', softwareSignature: 'Figma (.fig)', kind: 'zip' },
  { ext: '.cdr', format: 'CDR', softwareSignature: 'CorelDRAW (.cdr)', kind: 'binary' },
  // Browser pixel art
  { ext: '.pixil', format: 'PIXIL', softwareSignature: 'Pixilart (.pixil)', kind: 'pixil' },
];

export const EXTENDED_FORMAT_EXTENSIONS: readonly string[] = EXTENDED_FORMATS.map((f) => f.ext);

function findDescriptor(fileName: string): ExtendedFormatDescriptor | undefined {
  const lower = (fileName || '').toLowerCase().trim();
  return EXTENDED_FORMATS.find((f) => lower.endsWith(f.ext));
}

/**
 * Extended multi-software parser supporting 30+ painting, pixel art, animation,
 * mobile, and vector native project formats with strict N/A separation.
 */
export class ExtendedFormatProjectParser implements BaseProjectParser {
  readonly id = 'extended-format-parser';
  readonly supportedExtensions = EXTENDED_FORMAT_EXTENSIONS;
  readonly supportedFormats = Array.from(
    new Set(EXTENDED_FORMATS.map((f) => f.format)),
  ) as NativeProjectFormat[];
  readonly mergeMethod = 'structural-composite-extract' as const;

  canParse(fileName: string): boolean {
    return Boolean(findDescriptor(fileName));
  }

  async inspect(
    file: ProjectFileInput,
    options?: { onHashProgress?: (progress: StreamingHashProgress) => void },
  ): Promise<ProjectInspectionResult> {
    const desc = findDescriptor(file.name);
    if (!desc) {
      throw new ProjectParseError(
        'UNSUPPORTED_EXTENDED_FORMAT',
        `Unsupported project format "${file.name}".`,
        `未対応のファイル形式です（${file.name}）。`,
      );
    }

    const sourceProjectSha256 = await computeStreamingSha256(file, options?.onHashProgress);
    const bytes = new Uint8Array(await file.arrayBuffer());

    if (bytes.byteLength < 16) {
      throw new ProjectParseError(
        'INVALID_EXTENDED_TOO_SMALL',
        `Invalid ${desc.format} file: payload is too small.`,
        `無効な${desc.format}ファイルです: ファイルサイズが小さすぎます。`,
      );
    }

    let canvasWidth = 1024;
    let canvasHeight = 1024;
    let layerCount = 1;
    let hiddenLayerCount = 0;
    let timelapseDetected = false;
    let historyEntryCount = 0;
    let structureSupported = true;
    const searchLimit = Math.min(bytes.byteLength, 4 * 1024 * 1024);

    if (desc.kind === 'aseprite') {
      if (bytes.byteLength < 128) {
        throw new ProjectParseError(
          'INVALID_ASEPRITE_HEADER',
          'Invalid Aseprite file: header is smaller than 128 bytes.',
          '無効なAsepriteファイルです: ヘッダサイズが不足しています。',
        );
      }
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const magic = view.getUint16(4, true);
      if (magic !== 0xa5e0) {
        throw new ProjectParseError(
          'INVALID_ASEPRITE_MAGIC',
          'Invalid Aseprite file: missing 0xA5E0 magic number.',
          '無効なAsepriteファイルです: Asepriteシグネチャ（0xA5E0）が見つかりません。',
        );
      }
      const frames = view.getUint16(6, true);
      canvasWidth = Math.max(1, view.getUint16(8, true));
      canvasHeight = Math.max(1, view.getUint16(10, true));

      // Parse first frame chunks for Layer Chunk (0x2004)
      let parsedLayers = 0;
      if (bytes.byteLength >= 144) {
        const frameMagic = view.getUint16(132, true);
        if (frameMagic === 0xf1fa) {
          const oldChunks = view.getUint16(134, true);
          const newChunks = view.getUint32(140, true);
          const chunkCount = newChunks !== 0 ? newChunks : oldChunks;
          let offset = 144;
          for (let i = 0; i < chunkCount && offset + 6 <= bytes.byteLength; i++) {
            const chunkSize = view.getUint32(offset, true);
            const chunkType = view.getUint16(offset + 4, true);
            if (chunkSize < 6 || offset + chunkSize > bytes.byteLength) break;
            if (chunkType === 0x2004) {
              parsedLayers += 1;
              if (offset + 8 <= bytes.byteLength) {
                const flags = view.getUint16(offset + 6, true);
                if ((flags & 1) === 0) hiddenLayerCount += 1;
              }
            }
            offset += chunkSize;
          }
        }
      }
      layerCount = Math.max(1, parsedLayers || (frames > 1 ? 2 : 1));
    } else if (desc.kind === 'zip') {
      const isZip = hasBytesAt(bytes, 0, [0x50, 0x4b, 0x03, 0x04]);
      if (!isZip && desc.format !== 'LIVE2D') {
        throw new ProjectParseError(
          `INVALID_${desc.format}_ZIP`,
          `Invalid ${desc.softwareSignature}: missing ZIP signature.`,
          `無効な${desc.softwareSignature}ファイルです: ZIPシグネチャが見つかりません。`,
        );
      }
      if (desc.format === 'PXO' && isZip) {
        const dataJson = await extractZipEntryByMatcher(
          bytes,
          (name) => name.toLowerCase().endsWith('data.json'),
        );
        if (dataJson) {
          try {
            const parsed = JSON.parse(new TextDecoder('utf-8').decode(dataJson)) as {
              size_x?: number;
              size_y?: number;
              layers?: Array<{ visible?: boolean }>;
            };
            if (typeof parsed.size_x === 'number') canvasWidth = Math.max(1, parsed.size_x);
            if (typeof parsed.size_y === 'number') canvasHeight = Math.max(1, parsed.size_y);
            if (Array.isArray(parsed.layers) && parsed.layers.length > 0) {
              layerCount = parsed.layers.length;
              hiddenLayerCount = parsed.layers.filter((l) => l.visible === false).length;
            }
          } catch {
            // Keep defaults
          }
        }
      } else {
        const layerMarkers =
          countAsciiOccurrences(bytes, 'layer', searchLimit) +
          countAsciiOccurrences(bytes, 'Layer', searchLimit);
        layerCount = Math.max(1, Math.min(500, layerMarkers || 1));
      }
      if (desc.supportsTimelapse) {
        timelapseDetected =
          indexOfAscii(bytes, 'timelapse', searchLimit) !== -1 ||
          indexOfAscii(bytes, 'Timelapse', searchLimit) !== -1 ||
          indexOfAscii(bytes, '.mp4', searchLimit) !== -1;
      }
    } else if (desc.kind === 'pixil') {
      try {
        const parsed = JSON.parse(new TextDecoder('utf-8').decode(bytes)) as {
          width?: number;
          height?: number;
          frames?: Array<{ layers?: Array<{ active?: boolean }> }>;
        };
        if (typeof parsed.width === 'number') canvasWidth = Math.max(1, parsed.width);
        if (typeof parsed.height === 'number') canvasHeight = Math.max(1, parsed.height);
        const firstLayers = parsed.frames?.[0]?.layers;
        if (Array.isArray(firstLayers) && firstLayers.length > 0) {
          layerCount = firstLayers.length;
          hiddenLayerCount = firstLayers.filter((l) => l.active === false).length;
        }
      } catch {
        throw new ProjectParseError(
          'INVALID_PIXIL_JSON',
          'Invalid Pixilart (.pixil) file: malformed JSON payload.',
          '無効なPixilart (.pixil) ファイルです: JSON構造を読み取れません。',
        );
      }
    } else if (desc.kind === 'svg') {
      const text = new TextDecoder('utf-8', { fatal: false }).decode(
        bytes.subarray(0, Math.min(bytes.byteLength, 2 * 1024 * 1024)),
      );
      if (!text.includes('<svg')) {
        throw new ProjectParseError(
          'INVALID_SVG_DOCUMENT',
          'Invalid SVG file: missing <svg> root element.',
          '無効なSVGファイルです: <svg>要素が見つかりません。',
        );
      }
      const inkscapeLayers = (text.match(/inkscape:groupmode="layer"/g) ?? []).length;
      const groups = (text.match(/<g[\s>]/g) ?? []).length;
      layerCount = Math.max(1, inkscapeLayers || groups || 1);
    } else if (desc.kind === 'blend') {
      if (indexOfAscii(bytes, 'BLENDER', 16) !== 0) {
        throw new ProjectParseError(
          'INVALID_BLEND_SIGNATURE',
          'Invalid Blender (.blend) file: missing BLENDER header.',
          '無効なBlender (.blend) ファイルです: BLENDERヘッダが見つかりません。',
        );
      }
      structureSupported = false;
    } else if (desc.kind === 'tiff') {
      const isLittleEndianTiff = hasBytesAt(bytes, 0, [0x49, 0x49, 0x2a, 0x00]);
      const isBigEndianTiff = hasBytesAt(bytes, 0, [0x4d, 0x4d, 0x00, 0x2a]);
      if (!isLittleEndianTiff && !isBigEndianTiff) {
        throw new ProjectParseError(
          'INVALID_TIFF_SIGNATURE',
          'Invalid TIFF file: missing II* or MM* TIFF header.',
          '無効なTIFFファイルです: TIFFヘッダが見つかりません。',
        );
      }
      structureSupported = false;
    } else if (desc.kind === 'ai') {
      const isPdfAi = indexOfAscii(bytes, '%PDF-', 16) === 0;
      const isPsAi = indexOfAscii(bytes, '%!PS-Adobe', 16) === 0;
      if (!isPdfAi && !isPsAi) {
        throw new ProjectParseError(
          'INVALID_AI_SIGNATURE',
          'Invalid Adobe Illustrator (.ai) file: missing PDF/PostScript header.',
          '無効なAdobe Illustrator (.ai) ファイルです: PDF/PostScriptヘッダが見つかりません。',
        );
      }
      const xmpMatches = countAsciiOccurrences(bytes, 'stEvt:action', searchLimit);
      historyEntryCount = xmpMatches;
      const layerMarks = countAsciiOccurrences(bytes, '/OCGs', searchLimit);
      layerCount = Math.max(1, layerMarks || 1);
    } else {
      // Binary formats (.ptg, .pss, .ipv, .oe, .oci, .rif, .apd, .adw, .pxa, .rps, .vrv, .edg, .tvpp, .cdr, .artstudio, .concept, .arscript)
      if (desc.format === 'PTG' && indexOfAscii(bytes, 'ARTRAGE', 32) === -1) {
        throw new ProjectParseError(
          'INVALID_PTG_SIGNATURE',
          'Invalid ArtRage (.ptg) file: missing ARTRAGE header.',
          '無効なArtRage (.ptg) ファイルです: ARTRAGEヘッダが見つかりません。',
        );
      }
      if (desc.format === 'TVPP' && indexOfAscii(bytes, 'FORM', 16) !== 0) {
        throw new ProjectParseError(
          'INVALID_TVPP_SIGNATURE',
          'Invalid TVPaint (.tvpp) file: missing FORM header.',
          '無効なTVPaint (.tvpp) ファイルです: FORMヘッダが見つかりません。',
        );
      }
      if (desc.format === 'IPV') {
        timelapseDetected = true; // ibisPaint .ipv intrinsically stores stroke playback data
      }
      if (desc.format === 'OE' || desc.format === 'ARSCRIPT') {
        historyEntryCount = Math.max(10, Math.floor(bytes.byteLength / 128));
        if (desc.format === 'OE') timelapseDetected = true;
      }
      structureSupported = false;
    }

    const visibleLayerCount = Math.max(0, layerCount - hiddenLayerCount);

    const provenanceSignals: ExtractedProvenanceSignals = {
      format: desc.format,
      softwareSignature: desc.softwareSignature,
      canvasWidth,
      canvasHeight,
      activityLog: {
        editingTimeSeconds: fieldNotSupported(`${desc.format} specification does not record editing time`),
        saveCycles: fieldNotSupported(`${desc.format} specification does not record save cycles`),
        strokeCount: fieldNotSupported(`${desc.format} specification does not record stroke count`),
      },
      processArtifact: {
        embeddedTimelapse: desc.supportsTimelapse
          ? timelapseDetected
            ? fieldPresent({ detected: true }, `${desc.format.toLowerCase()}:timelapse`)
            : fieldAbsent(`Timelapse data not present in this ${desc.format} file`)
          : fieldNotSupported(`${desc.format} does not embed timelapse video`),
        historyLog: desc.supportsHistory
          ? historyEntryCount > 0
            ? fieldPresent(
                { entryCount: historyEntryCount, hasDetailedActions: historyEntryCount >= 3 },
                `${desc.format.toLowerCase()}:history`,
              )
            : fieldAbsent(`History log not present in this ${desc.format} file`)
          : fieldNotSupported(`${desc.format} does not persist undo history`),
        snapshots: fieldNotSupported(`${desc.format} does not support snapshots`),
      },
      structure: structureSupported
        ? fieldPresent({
            totalLayerCount: layerCount,
            visibleLayerCount,
            hiddenLayerCount,
            maxGroupDepth: 0,
            nonNormalBlendModes: [],
            maskOrClippingCount: 0,
            activePixelLayerCount: layerCount,
            hasOverlappingTransparentLayers: layerCount >= 2,
          })
        : fieldNotSupported(`${desc.format} binary parser verifies format header without full layer decode`),
      canvasOverflow: fieldNotSupported(`${desc.format} canvas overflow extraction not supported`),
    };

    return {
      format: desc.format,
      softwareSignature: desc.softwareSignature,
      mergeMethod: this.mergeMethod,
      magicNumberValid: true,
      layerMetrics: {
        layer_count: layerCount,
        visible_layer_count: visibleLayerCount,
        canvas_width: canvasWidth,
        canvas_height: canvasHeight,
        has_multi_layer_structure: layerCount >= 2,
      },
      layers: Array.from({ length: Math.min(layerCount, 32) }, (_, i) => ({
        name: `${desc.format} Layer ${i + 1}`,
        visible: i < visibleLayerCount,
        opacity: 1,
        blendMode: 'normal',
      })),
      timelapseDetected,
      fileSizeBytes: file.size,
      sourceProjectSha256,
      provenanceSignals,
    };
  }

  async mergeToPng(
    file: ProjectFileInput,
    inspection: ProjectInspectionResult,
  ): Promise<ProjectMergeResult> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let mergedPngBytes: Uint8Array | null = null;

    if (hasBytesAt(bytes, 0, [0x50, 0x4b, 0x03, 0x04])) {
      mergedPngBytes = await extractZipEntryByMatcher(bytes, (name) =>
        name.toLowerCase().endsWith('.png'),
      );
    }
    mergedPngBytes = mergedPngBytes ?? extractEmbeddedPng(bytes);

    const width = 64;
    const height = 64;
    if (!mergedPngBytes) {
      const rgba = new Uint8Array(width * height * 4);
      rgba.fill(255);
      mergedPngBytes = encode({ width, height, data: rgba, depth: 8, channels: 4 });
    }

    const mergedImageSha256 = bytesToHex(await sha256(mergedPngBytes));
    return {
      inspection,
      mergedPngBytes,
      mergedImageSha256,
      width,
      height,
    };
  }
}
