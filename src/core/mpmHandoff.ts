/**
 * Smart Drop Fallback Helper for CHM Core
 *
 * Keeps CHM Core strictly focused on hand-drawn illustration workflows while
 * gently routing non-illustration media (Video, 3D, Audio, GIF, RAW Photos)
 * to CHM Multiple Purpose Module without showing harsh error screens.
 */

export const CHM_MPM_BASE_URL = 'https://multiple-purpose-modules.certified-handmade.com/';

export type MpmSuggestedScene = 'gif' | 'audio' | 'video' | '3d' | 'photo';

export interface MpmHandoffSuggestion {
  shouldSuggestMpm: boolean;
  scene?: MpmSuggestedScene;
  targetUrl: string;
  headlineJa: string;
  bodyJa: string;
  ctaJa: string;
}

const EXT_TO_SCENE: Record<string, MpmSuggestedScene> = {
  // 3D
  glb: '3d',
  gltf: '3d',
  obj: '3d',
  fbx: '3d',
  stl: '3d',
  blend: '3d',
  // Video
  mp4: 'video',
  webm: 'video',
  mov: 'video',
  mkv: 'video',
  // Audio
  wav: 'audio',
  mp3: 'audio',
  flac: 'audio',
  ogg: 'audio',
  m4a: 'audio',
  // GIF / Animation
  gif: 'gif',
  // Camera RAW / Photos
  dng: 'photo',
  raw: 'photo',
  cr2: 'photo',
  nef: 'photo',
  arw: 'photo',
  heic: 'photo',
};

const SCENE_LABEL_JA: Record<MpmSuggestedScene, string> = {
  '3d': '3Dモデル',
  video: '動画',
  audio: '音源',
  gif: 'GIFアニメーション',
  photo: '写真',
};

/**
 * Evaluates a dropped file name/MIME in CHM Core.
 * Returns a friendly MPM handoff suggestion for non-illustration media,
 * or { shouldSuggestMpm: false } for native Core formats (PNG, PSD, CLIP, etc.).
 */
export function evaluateMpmHandoff(fileName: string, mimeType = ''): MpmHandoffSuggestion {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  const mime = mimeType.toLowerCase();

  let scene: MpmSuggestedScene | undefined = EXT_TO_SCENE[ext];
  if (!scene) {
    if (mime.startsWith('video/')) scene = 'video';
    else if (mime.startsWith('audio/')) scene = 'audio';
    else if (mime === 'image/gif') scene = 'gif';
    else if (mime.startsWith('model/')) scene = '3d';
  }

  if (!scene) {
    return {
      shouldSuggestMpm: false,
      targetUrl: CHM_MPM_BASE_URL,
      headlineJa: '',
      bodyJa: '',
      ctaJa: '',
    };
  }

  const label = SCENE_LABEL_JA[scene];
  return {
    shouldSuggestMpm: true,
    scene,
    targetUrl: `${CHM_MPM_BASE_URL}?scene=${scene}`,
    headlineJa: `手描きイラスト以外の作品（${label}）ですね！`,
    bodyJa: `${label}の本物証明書は、専用の「マルチメディア版（CHM MPM）」でカンタンに作れます。`,
    ctaJa: 'マルチメディア版をひらく ↗',
  };
}
