/**
 * Smart Drop & Handmade Project-File Gate for CHM Core
 *
 * Enforces Certified Handmade's core principle ("手作りの証明"):
 * - ONLY native authoring / project files across major creator applications
 *   are accepted for multimedia scenes.
 * - Exported public distribution formats (.gif, .mp3, .wav, .mp4, .glb, .obj, etc.)
 *   are strictly REJECTED as standalone proofs.
 * - Lightweight magic-byte inspection prevents naive extension spoofing
 *   (e.g., renaming an .mp4 to .blend).
 */

export const CHM_MPM_BASE_URL = '/modules';

export type MpmSuggestedScene = 'gif' | 'audio' | 'video' | '3d';

export interface MpmHandoffSuggestion {
  shouldSuggestMpm: boolean;
  /** True when the user dropped an exported public format (.gif/.mp3/.mp4/.glb etc.) */
  rejectedAsPublicFormat: boolean;
  scene?: MpmSuggestedScene;
  targetUrl: string;
  headlineJa: string;
  bodyJa: string;
  ctaJa: string;
}

/** Comprehensive authoring / project file extensions per multimedia scene */
export const ALLOWED_PROJECT_EXT_TO_SCENE: Record<string, MpmSuggestedScene> = {
  // 3D authoring projects (Blender, Maya, 3ds Max, C4D, Houdini, ZBrush, Nomad, Substance, Marvelous, Metasequoia, VRoid, MMD, MagicaVoxel, Blockbench)
  blend: '3d',
  mb: '3d',
  ma: '3d',
  max: '3d',
  c4d: '3d',
  hip: '3d',
  hiplc: '3d',
  hipnc: '3d',
  zpr: '3d',
  ztl: '3d',
  nom: '3d',
  spp: '3d',
  sbs: '3d',
  zprj: '3d',
  mqo: '3d',
  mqoz: '3d',
  vroid: '3d',
  pmx: '3d',
  pmd: '3d',
  vox: '3d',
  bbmodel: '3d',
  shapr: '3d',
  plasticity: '3d',

  // Video editing / motion graphics projects (Premiere, AE, DaVinci, FCP, Vegas, Filmora, AviUtl, YMM4, Shotcut, Kdenlive, OpenShot, Nuke, Motion)
  prproj: 'video',
  aep: 'video',
  drp: 'video',
  fcpbundle: 'video',
  fcpxml: 'video',
  veg: 'video',
  wfp: 'video',
  aup: 'video',
  exo: 'video',
  ymmp: 'video',
  mlt: 'video',
  kdenlive: 'video',
  osp: 'video',
  hfp: 'video',
  nk: 'video',
  ntp: 'video',
  motn: 'video',

  // Audio / DAW / Vocal synth projects (Ableton, FL Studio, Logic, Cubase, Nuendo, Studio One, Reaper, Pro Tools, GarageBand, Bitwig, Reason, Cakewalk, LMMS, Ardour, MuseScore, VOCALOID, SynthV, UTAU/OpenUtau, CeVIO/VoiSona, Renoise)
  als: 'audio',
  flp: 'audio',
  logicx: 'audio',
  cpr: 'audio',
  npr: 'audio',
  song: 'audio',
  rpp: 'audio',
  ptx: 'audio',
  band: 'audio',
  bwproject: 'audio',
  reason: 'audio',
  cwp: 'audio',
  dpdoc: 'audio',
  mmp: 'audio',
  mmpz: 'audio',
  ardour: 'audio',
  mscz: 'audio',
  vsqx: 'audio',
  vpr: 'audio',
  svp: 'audio',
  ust: 'audio',
  ustx: 'audio',
  ccs: 'audio',
  tstprj: 'audio',
  xrns: 'audio',

  // GIF / 2D Animation / Live2D / Pixel Art projects (Aseprite, Pixelorama, GraphicsGale, EDGE2, Animate, TVPaint, Toon Boom, OpenToonz, Live2D, Spine, Rive, Procreate Dreams, Moho, Synfig)
  ase: 'gif',
  aseprite: 'gif',
  pxo: 'gif',
  gal: 'gif',
  edg: 'gif',
  fla: 'gif',
  xfl: 'gif',
  tvpp: 'gif',
  xstage: 'gif',
  tnz: 'gif',
  xdts: 'gif',
  cmo3: 'gif',
  can3: 'gif',
  spine: 'gif',
  dbproj: 'gif',
  riv: 'gif',
  drm: 'gif',
  moho: 'gif',
  sif: 'gif',
  sifz: 'gif',
};

/** Exported public formats that MUST be rejected ("手作りの証明" policy) */
export const REJECTED_PUBLIC_EXT_TO_SCENE: Record<string, MpmSuggestedScene> = {
  // Exported GIF / animation
  gif: 'gif',
  apng: 'gif',
  // Exported Audio
  mp3: 'audio',
  wav: 'audio',
  flac: 'audio',
  ogg: 'audio',
  m4a: 'audio',
  aac: 'audio',
  // Exported Video
  mp4: 'video',
  mov: 'video',
  webm: 'video',
  mkv: 'video',
  avi: 'video',
  wmv: 'video',
  // Exported 3D
  glb: '3d',
  gltf: '3d',
  obj: '3d',
  fbx: '3d',
  stl: '3d',
  usdz: '3d',
};

const SCENE_REQUIRED_EXAMPLES_JA: Record<MpmSuggestedScene, string> = {
  gif: '.aseprite / .cmo3 / .spine / .fla / .tvpp などの作業ファイル',
  audio: '.als / .flp / .cpr / .rpp / .svp / .vsqx などのDAW・合成音声作業ファイル',
  video: '.prproj / .aep / .drp / .aup / .ymmp などの編集プロジェクトファイル',
  '3d': '.blend / .c4d / .mb / .zpr / .vroid / .bbmodel などの3D作業ファイル',
};

const SCENE_LABEL_JA: Record<MpmSuggestedScene, string> = {
  gif: 'GIF・アニメ',
  audio: '音源',
  video: '動画',
  '3d': '3Dモデル',
};

export interface MagicByteCheckResult {
  ok: boolean;
  reasonJa?: string;
}

function startsWithAscii(bytes: Uint8Array, text: string): boolean {
  if (bytes.length < text.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function isZipHeader(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05);
}

function isGzipHeader(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

function isZstdHeader(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x28 && bytes[1] === 0xb5 && bytes[2] === 0x2f && bytes[3] === 0xfd;
}

/**
 * Lightweight binary header check to block naive extension spoofing
 * (e.g., renaming an exported .mp4/.gif/.mp3/.glb to .blend or .flp).
 */
export function verifyProjectFileMagicBytes(
  fileName: string,
  headerBytes: Uint8Array,
): MagicByteCheckResult {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (headerBytes.length < 4) {
    return { ok: false, reasonJa: 'ファイルが空か破損しています。' };
  }

  // Always reject disguised public media headers regardless of extension
  if (
    startsWithAscii(headerBytes, 'GIF8') ||
    startsWithAscii(headerBytes, 'glTF') ||
    (headerBytes.length >= 8 && startsWithAscii(headerBytes.subarray(4), 'ftyp')) ||
    (startsWithAscii(headerBytes, 'RIFF') &&
      headerBytes.length >= 12 &&
      startsWithAscii(headerBytes.subarray(8), 'WAVE'))
  ) {
    return {
      ok: false,
      reasonJa:
        'ファイルの中身が書き出し済みパブリック形式（GIF/MP4/WAV/GLB等）のため登録できません。制作ソフトの作業ファイルを入れてください。',
    };
  }

  switch (ext) {
    case 'blend':
      if (!startsWithAscii(headerBytes, 'BLENDER') && !isGzipHeader(headerBytes) && !isZstdHeader(headerBytes)) {
        return { ok: false, reasonJa: '有効なBlender作業ファイル（.blend）ではありません。' };
      }
      break;
    case 'flp':
      if (!startsWithAscii(headerBytes, 'FLhd')) {
        return { ok: false, reasonJa: '有効なFL Studio作業ファイル（.flp）ではありません。' };
      }
      break;
    case 'vox':
      if (!startsWithAscii(headerBytes, 'VOX ')) {
        return { ok: false, reasonJa: '有効なMagicaVoxel作業ファイル（.vox）ではありません。' };
      }
      break;
    case 'pmx':
      if (!startsWithAscii(headerBytes, 'PMX ')) {
        return { ok: false, reasonJa: '有効なPMX作業ファイルではありません。' };
      }
      break;
    case 'vroid':
    case 'mscz':
    case 'xrns':
    case 'drp':
    case 'vpr':
      if (!isZipHeader(headerBytes)) {
        return { ok: false, reasonJa: `有効な .${ext} 作業ファイル構造ではありません。` };
      }
      break;
    default:
      break;
  }

  return { ok: true };
}

/**
 * Evaluates a dropped file against the "手作りの証明" (Project-File Required) policy.
 */
export function evaluateMpmHandoff(fileName: string, _mimeType = ''): MpmHandoffSuggestion {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';

  // 1. Reject exported public formats (.gif, .mp3, .mp4, .glb, etc.)
  const rejectedScene = REJECTED_PUBLIC_EXT_TO_SCENE[ext];
  if (rejectedScene) {
    const label = SCENE_LABEL_JA[rejectedScene];
    const examples = SCENE_REQUIRED_EXAMPLES_JA[rejectedScene];
    return {
      shouldSuggestMpm: false,
      rejectedAsPublicFormat: true,
      scene: rejectedScene,
      targetUrl: `${CHM_MPM_BASE_URL}?scene=${rejectedScene}`,
      headlineJa: `書き出し済みファイル（.${ext}）は登録できません`,
      bodyJa: `「手作りの証明」のため、${label}はパブリック形式（.${ext}）ではなく、制作ソフトの作業ファイル（${examples}）を入れてください。`,
      ctaJa: '',
    };
  }

  // 2. Accept valid authoring / project files
  const allowedScene = ALLOWED_PROJECT_EXT_TO_SCENE[ext];
  if (allowedScene) {
    const label = SCENE_LABEL_JA[allowedScene];
    return {
      shouldSuggestMpm: true,
      rejectedAsPublicFormat: false,
      scene: allowedScene,
      targetUrl: `${CHM_MPM_BASE_URL}?scene=${allowedScene}`,
      headlineJa: `${label}の作業ファイル（.${ext}）を検出しました`,
      bodyJa: `${label}シーンで本物証明書を作成できます。`,
      ctaJa: `${label}シーンを開く`,
    };
  }

  return {
    shouldSuggestMpm: false,
    rejectedAsPublicFormat: false,
    targetUrl: CHM_MPM_BASE_URL,
    headlineJa: '',
    bodyJa: '',
    ctaJa: '',
  };
}
