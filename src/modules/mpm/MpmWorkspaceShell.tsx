import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ALLOWED_PROJECT_EXT_TO_SCENE,
  evaluateMpmHandoff,
  verifyProjectFileMagicBytes,
} from '../../core/mpmHandoff';
import { detectBrowserDevicePolicy } from './deviceProfiler';
import type { GalleryDeckItem, GallerySceneId } from './GalleryDeck';

export const MAX_ACTIVE_PREVIEWS = 3;

export interface MpmWorkspaceShellProps {
  initialScene?: GallerySceneId;
  initialFiles?: File[];
  /** Existing hand-drawn artworks restored from IndexedDB / Google Drive */
  existingArtItems?: GalleryDeckItem[];
  onBackToHandDrawing?: () => void;
}

interface StoredMeta {
  file?: File;
  appDetail?: string;
  customPreviewUrl?: string;
}

const SCENE_META: Record<
  GallerySceneId,
  { icon: string; titleJa: string; examplesJa: string }
> = {
  art: {
    icon: '🎨',
    titleJa: 'イラスト(Art)',
    examplesJa: '.psd / .clip / .procreate / .kra / .sai2',
  },
  gif: {
    icon: '🎞️',
    titleJa: 'GIF・アニメ',
    examplesJa: '.aseprite / .cmo3 / .spine / .fla / .tvpp',
  },
  audio: {
    icon: '🎵',
    titleJa: '音源 (DAW)',
    examplesJa: '.als / .flp / .cpr / .rpp / .svp / .vsqx',
  },
  video: {
    icon: '🎬',
    titleJa: '動画プロジェクト',
    examplesJa: '.prproj / .aep / .drp / .aup / .ymmp',
  },
  '3d': {
    icon: '🧊',
    titleJa: '3Dモデル',
    examplesJa: '.blend / .c4d / .mb / .zpr / .vroid / .bbmodel',
  },
};

function detectSceneFromFile(file: File): GallerySceneId {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return ALLOWED_PROJECT_EXT_TO_SCENE[ext] ?? 'art';
}

function inspectProjectDetail(fileName: string, headerBytes: Uint8Array): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  const ascii = new TextDecoder('ascii', { fatal: false }).decode(headerBytes.slice(0, 12));
  if (ext === 'blend') {
    if (ascii.startsWith('BLENDER')) {
      const ver = ascii.slice(9, 12);
      return /^\d{3}$/.test(ver)
        ? `Blender ${ver[0]}.${Number(ver.slice(1))}`
        : 'Blender';
    }
    return 'Blender (.blend)';
  }
  if (ext === 'vroid') return 'VRoid Studio';
  if (ext === 'flp') return 'FL Studio';
  if (ext === 'als') return 'Ableton Live';
  if (ext === 'prproj') return 'Premiere Pro';
  if (ext === 'aep') return 'After Effects';
  if (ext === 'aseprite' || ext === 'ase') return 'Aseprite';
  if (ext === 'cmo3' || ext === 'can3') return 'Live2D Cubism';
  return `.${ext.toUpperCase()} Project`;
}

async function computeSha256Short(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const hashBuf = await crypto.subtle.digest('SHA-256', buf);
  const bytes = new Uint8Array(hashBuf);
  const hex = Array.from(bytes.slice(0, 8))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `CHM-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Unified GalleryDeck Hero + Horizontal Deck UI for GIF / Audio / Video / 3D scenes.
 * Matches the hand-drawn GalleryDeck aesthetic seamlessly while enforcing:
 * - Authoring project files required (no exported public formats)
 * - Max 3 active previews (FIFO eviction)
 * - Low-spec automatic detection
 */
export default function MpmWorkspaceShell({
  initialScene = '3d',
  initialFiles,
}: MpmWorkspaceShellProps) {
  const [items, setItems] = useState<GalleryDeckItem[]>([]);
  const [metaMap, setMetaMap] = useState<Record<string, StoredMeta>>({});
  const [activePreviewIds, setActivePreviewIds] = useState<string[]>([]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verifiedToast, setVerifiedToast] = useState<string | null>(null);
  const processedInitialRef = useRef<File[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const devicePolicy = detectBrowserDevicePolicy();

  const sceneInfo = SCENE_META[initialScene] ?? SCENE_META['3d'];
  const sceneItems = items.filter((it) => it.scene === initialScene);

  // Keep focused item valid for current scene
  const focusedItem =
    sceneItems.find((it) => it.id === focusedId) ?? sceneItems[0] ?? null;

  const openPreviewWithLimit = useCallback((itemId: string) => {
    setFocusedId(itemId);
    setActivePreviewIds((prev) => {
      if (prev.includes(itemId)) {
        return [...prev.filter((id) => id !== itemId), itemId];
      }
      const next = [...prev, itemId];
      if (next.length > MAX_ACTIVE_PREVIEWS) {
        return next.slice(next.length - MAX_ACTIVE_PREVIEWS);
      }
      return next;
    });
  }, []);

  const handleFileArray = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setErrorMessage(null);
      setStatusMessage(null);

      const added: GalleryDeckItem[] = [];
      const addedMeta: Record<string, StoredMeta> = {};

      for (const file of files) {
        const check = evaluateMpmHandoff(file.name, file.type);
        if (check.rejectedAsPublicFormat) {
          setErrorMessage(`${check.headlineJa} — ${check.bodyJa}`);
          return;
        }
        if (!check.shouldSuggestMpm) {
          setErrorMessage(
            `「${file.name}」は対応する制作ソフトの作業ファイルではありません（${sceneInfo.examplesJa} 等を入れてください）。`,
          );
          return;
        }
        const headerBuf = await file.slice(0, 16).arrayBuffer();
        const headerBytes = new Uint8Array(headerBuf);
        const magicCheck = verifyProjectFileMagicBytes(file.name, headerBytes);
        if (!magicCheck.ok) {
          setErrorMessage(magicCheck.reasonJa ?? '作業ファイルの検証に失敗しました。');
          return;
        }
        const scene = detectSceneFromFile(file);
        const sha256Short = await computeSha256Short(file);
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        added.push({
          id,
          title: file.name.replace(/\.[^.]+$/, '') || file.name,
          scene,
          verified: true,
          sha256Short,
          byteLength: file.size,
        });
        addedMeta[id] = {
          file,
          appDetail: inspectProjectDetail(file.name, headerBytes),
        };
      }

      setItems((prev) => [...added, ...prev]);
      setMetaMap((prev) => ({ ...prev, ...addedMeta }));
      if (added[0]) {
        openPreviewWithLimit(added[0].id);
      }
      setStatusMessage(`${added.length}件の作業ファイルを追加しました`);
    },
    [openPreviewWithLimit, sceneInfo.examplesJa],
  );

  const handleAttachPreviewImage = useCallback(
    (itemId: string, fileList: FileList | null) => {
      const imgFile = fileList?.[0];
      if (!imgFile) return;
      const url = URL.createObjectURL(imgFile);
      setMetaMap((prev) => {
        const oldUrl = prev[itemId]?.customPreviewUrl;
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        return {
          ...prev,
          [itemId]: { ...prev[itemId], customPreviewUrl: url },
        };
      });
      setItems((prev) =>
        prev.map((it) => (it.id === itemId ? { ...it, thumbnailUrl: url } : it)),
      );
    },
    [],
  );

  useEffect(() => {
    if (initialFiles && initialFiles.length > 0 && processedInitialRef.current !== initialFiles) {
      processedInitialRef.current = initialFiles;
      void handleFileArray(initialFiles);
    }
  }, [initialFiles, handleFileArray]);

  const handleVerifyIntegrity = async (item: GalleryDeckItem) => {
    const file = metaMap[item.id]?.file;
    if (!file) return;
    const recomputed = await computeSha256Short(file);
    if (recomputed === item.sha256Short) {
      setVerifiedToast(`✅ 整合性OK：${item.title} は改ざんされていません`);
    } else {
      setErrorMessage('⚠️ ファイルの整合性が一致しませんでした。');
    }
    window.setTimeout(() => setVerifiedToast(null), 4000);
  };

  return (
    <div
      className="mx-auto flex w-full max-w-6xl flex-col gap-6 pb-8"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer?.files?.length) {
          void handleFileArray(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="sr-only"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleFileArray(Array.from(e.target.files));
          }
          e.target.value = '';
        }}
      />

      {/* Error Banner (same style as Hand-Drawing GalleryDeck) */}
      {errorMessage && (
        <div
          role="alert"
          className="mx-auto flex w-full max-w-3xl items-start justify-between gap-3 rounded-2xl border border-rose-500/60 bg-rose-950/85 px-4 py-3 text-sm font-semibold text-rose-200 shadow-lg"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="shrink-0 rounded-lg px-2 py-0.5 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            ✕
          </button>
        </div>
      )}

      {/* Verified / Status Toast */}
      {(verifiedToast || statusMessage) && (
        <div className="mx-auto w-full max-w-3xl rounded-2xl border border-sky-500/40 bg-sky-950/70 px-4 py-2.5 text-center text-xs font-medium text-sky-200">
          {verifiedToast ?? statusMessage}
        </div>
      )}

      {/* Empty State: Centered Glass Card matching Hand-Drawing GalleryDeck */}
      {sceneItems.length === 0 ? (
        <div className="mx-auto mt-4 w-full max-w-xl rounded-3xl border border-slate-700/60 bg-slate-900/55 p-8 text-center shadow-2xl backdrop-blur-md">
          <h2 className="text-2xl font-bold tracking-tight text-white">
            GalleryDeck — {sceneInfo.icon} {sceneInfo.titleJa}
          </h2>
          <p className="mt-2 text-xs text-slate-300">
            制作ソフトの作業ファイルを入れて署名するだけ。完全無料・登録なし・ファイルはサーバに送りません。
          </p>

          <div className="mt-5 grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-xl border border-slate-700/70 bg-slate-950/50 px-2 py-2.5">
              <div className="text-[10px] font-semibold text-sky-400">STEP 1</div>
              <div className="mt-0.5 font-semibold text-slate-100">作業ファイルを入れる</div>
            </div>
            <div className="rounded-xl border border-slate-700/70 bg-slate-950/50 px-2 py-2.5">
              <div className="text-[10px] font-semibold text-sky-400">STEP 2</div>
              <div className="mt-0.5 font-semibold text-slate-100">指紋を検証</div>
            </div>
            <div className="rounded-xl border border-slate-700/70 bg-slate-950/50 px-2 py-2.5">
              <div className="text-[10px] font-semibold text-sky-400">STEP 3</div>
              <div className="mt-0.5 font-semibold text-slate-100">本物証明を保存</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-sky-400/50 bg-sky-950/25 px-6 py-10 transition hover:border-sky-400 hover:bg-sky-950/40"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-2xl shadow-lg shadow-blue-900/50">
              {sceneInfo.icon}
            </div>
            <span className="mt-3 text-base font-bold text-white">
              作業ファイルの追加
            </span>
            <span className="mt-1 text-xs text-slate-400">{sceneInfo.examplesJa}</span>
          </button>

          {devicePolicy.tier >= 2 && (
            <p className="mt-3 text-[11px] text-amber-300/90">
              ⚡ かるい表示モードで動いています（最大3件まで軽量プレビュー）
            </p>
          )}
        </div>
      ) : (
        <>
          {/* Hero Stage Card (matching Hand-Drawing GalleryDeck) */}
          {focusedItem && (
            <div className="rounded-3xl border border-slate-700/60 bg-slate-900/55 p-5 shadow-2xl backdrop-blur-md">
              <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
                {/* Left: Preview Stage */}
                <div className="md:col-span-6">
                  <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-800/80 bg-[#050d1e]">
                    {metaMap[focusedItem.id]?.customPreviewUrl || focusedItem.thumbnailUrl ? (
                      <img
                        src={metaMap[focusedItem.id]?.customPreviewUrl || focusedItem.thumbnailUrl}
                        alt={focusedItem.title}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 p-6 text-center">
                        <span className="text-6xl">{sceneInfo.icon}</span>
                        <span className="text-sm font-semibold text-slate-200">
                          {metaMap[focusedItem.id]?.appDetail ?? sceneInfo.titleJa}
                        </span>
                        <span className="text-xs text-slate-400">
                          {formatBytes(focusedItem.byteLength)}
                        </span>
                        <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/90 px-3 py-1 text-xs text-slate-200 hover:border-sky-400 hover:text-white">
                          🖼️ 表紙プレビューを添える
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) =>
                              handleAttachPreviewImage(focusedItem.id, e.target.files)
                            }
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Metadata & Primary Cyan CTA */}
                <div className="flex flex-col gap-3 md:col-span-6 md:px-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/50 bg-emerald-950/60 px-3 py-1 text-xs font-semibold text-emerald-300">
                      🛡️ 作業ファイル検証済み
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-sky-950/60 px-3 py-1 text-xs font-semibold text-sky-300">
                      {sceneInfo.icon} {metaMap[focusedItem.id]?.appDetail ?? sceneInfo.titleJa}
                    </span>
                    {devicePolicy.tier >= 2 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-950/60 px-2.5 py-1 text-[11px] font-medium text-amber-200">
                        ⚡ 軽量モード
                      </span>
                    )}
                  </div>

                  <h2 className="truncate text-2xl font-bold tracking-tight text-white">
                    {focusedItem.title}
                  </h2>

                  <p className="text-xs text-slate-400">
                    {formatBytes(focusedItem.byteLength)} · プレビュー枠 ({activePreviewIds.length} / {MAX_ACTIVE_PREVIEWS})
                  </p>

                  <div className="rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 font-mono text-xs tracking-wider text-slate-300">
                    {focusedItem.sha256Short ?? 'CHM-LOCAL-VERIFIED'}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleVerifyIntegrity(focusedItem)}
                    className="mt-1 w-full cursor-pointer rounded-xl bg-sky-400 px-4 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-sky-500/25 transition hover:bg-sky-300"
                  >
                    整合性を検証
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Horizontal Card Deck (matching Hand-Drawing GalleryDeck) */}
          <div className="flex items-stretch gap-3 overflow-x-auto pb-2">
            {sceneItems.map((item) => {
              const isFocused = focusedItem?.id === item.id;
              const isPreviewOpen = activePreviewIds.includes(item.id);
              const thumb = metaMap[item.id]?.customPreviewUrl || item.thumbnailUrl;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openPreviewWithLimit(item.id)}
                  className={`group relative flex w-44 shrink-0 cursor-pointer flex-col overflow-hidden rounded-2xl border bg-slate-900/80 text-left transition ${
                    isFocused
                      ? 'border-2 border-sky-400 shadow-lg shadow-sky-500/20'
                      : 'border-slate-700/70 hover:border-slate-500'
                  }`}
                >
                  <div className="relative flex aspect-[4/3] w-full items-center justify-center bg-[#071329]">
                    {thumb && isPreviewOpen ? (
                      <img
                        src={thumb}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-4xl">{sceneInfo.icon}</span>
                    )}
                    <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-sky-400 px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow">
                      🛡️ OK
                    </span>
                  </div>
                  <div className="p-2.5">
                    <div className="truncate text-xs font-semibold text-white">
                      {item.title}
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-slate-400">
                      {metaMap[item.id]?.appDetail ?? sceneInfo.titleJa} · {formatBytes(item.byteLength)}
                    </div>
                  </div>
                </button>
              );
            })}

            {/* Add More Card */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-44 shrink-0 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-700/80 bg-slate-900/40 p-4 text-center text-slate-400 transition hover:border-sky-400/70 hover:text-sky-300"
            >
              <span className="text-2xl">＋</span>
              <span className="mt-1 text-xs font-semibold">作業ファイルを追加</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
