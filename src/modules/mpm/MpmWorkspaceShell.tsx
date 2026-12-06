import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ALLOWED_PROJECT_EXT_TO_SCENE,
  evaluateMpmHandoff,
  verifyProjectFileMagicBytes,
} from '../../core/mpmHandoff';
import { detectBrowserDevicePolicy } from './deviceProfiler';
import {
  GalleryDeck,
  type GalleryDeckItem,
  type GallerySceneId,
} from './GalleryDeck';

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
        ? `Blender ${ver[0]}.${Number(ver.slice(1))} 作業ファイル`
        : 'Blender 作業ファイル';
    }
    return 'Blender 圧縮作業ファイル (.blend)';
  }
  if (ext === 'vroid') return 'VRoid Studio 作業ファイル';
  if (ext === 'flp') return 'FL Studio 作業ファイル';
  if (ext === 'als') return 'Ableton Live 作業ファイル';
  if (ext === 'prproj') return 'Premiere Pro プロジェクト';
  if (ext === 'aep') return 'After Effects プロジェクト';
  if (ext === 'aseprite' || ext === 'ase') return 'Aseprite 作業ファイル';
  if (ext === 'cmo3' || ext === 'can3') return 'Live2D Cubism 作業ファイル';
  return `.${ext} 制作作業ファイル`;
}

async function computeSha256Short(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const hashBuf = await crypto.subtle.digest('SHA-256', buf);
  const bytes = new Uint8Array(hashBuf);
  return Array.from(bytes.slice(0, 6))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Lazy-loaded Multiple Purpose Module Shell inside CHM Core.
 * Enforces MAX_ACTIVE_PREVIEWS = 3 (FIFO eviction) so local memory stays light.
 */
export default function MpmWorkspaceShell({
  initialScene = 'art',
  initialFiles,
  existingArtItems = [],
  onBackToHandDrawing,
}: MpmWorkspaceShellProps) {
  const [items, setItems] = useState<GalleryDeckItem[]>([]);
  const [metaMap, setMetaMap] = useState<Record<string, StoredMeta>>({});
  /** Ordered list of currently open preview IDs (oldest first, max 3) */
  const [activePreviewIds, setActivePreviewIds] = useState<string[]>([]);
  const [mode, setMode] = useState<'simple' | 'advance'>('simple');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const processedInitialRef = useRef<File[] | null>(null);
  const devicePolicy = detectBrowserDevicePolicy();

  const allItems = [...existingArtItems, ...items];

  const openPreviewWithLimit = useCallback((itemId: string) => {
    setActivePreviewIds((prev) => {
      if (prev.includes(itemId)) {
        // Move to most-recent position
        return [...prev.filter((id) => id !== itemId), itemId];
      }
      const next = [...prev, itemId];
      // Evict oldest previews if exceeding MAX_ACTIVE_PREVIEWS (3)
      if (next.length > MAX_ACTIVE_PREVIEWS) {
        return next.slice(next.length - MAX_ACTIVE_PREVIEWS);
      }
      return next;
    });
  }, []);

  const closePreview = useCallback((itemId: string) => {
    setActivePreviewIds((prev) => prev.filter((id) => id !== itemId));
  }, []);

  const handleFileArray = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    setStatusMessage('作業ファイルの指紋をチェック中…（PC内で完結・送信されません）');

    const added: GalleryDeckItem[] = [];
    const addedMeta: Record<string, StoredMeta> = {};

    for (const file of files) {
      const check = evaluateMpmHandoff(file.name, file.type);
      if (check.rejectedAsPublicFormat) {
        setStatusMessage(`⚠️ ${check.headlineJa} — ${check.bodyJa}`);
        return;
      }
      if (!check.shouldSuggestMpm) {
        setStatusMessage(
          `⚠️ 「${file.name}」は対応する制作ソフトの作業ファイルではありません（.blend / .aep / .prproj / .als / .flp / .aseprite 等を入れてください）。`,
        );
        return;
      }
      const headerBuf = await file.slice(0, 16).arrayBuffer();
      const headerBytes = new Uint8Array(headerBuf);
      const magicCheck = verifyProjectFileMagicBytes(file.name, headerBytes);
      if (!magicCheck.ok) {
        setStatusMessage(`⚠️ ${magicCheck.reasonJa ?? '作業ファイルの検証に失敗しました。'}`);
        return;
      }
      const scene = detectSceneFromFile(file);
      const sha256Short = await computeSha256Short(file);
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      added.push({
        id,
        title: file.name,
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
    setStatusMessage(`✅ ${added.length}件の作業ファイルを追加しました。カードをタップするとプレビューが開きます（最大3件まで同時表示）。`);
  }, [openPreviewWithLimit]);

  const handleFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      await handleFileArray(Array.from(fileList));
    },
    [handleFileArray],
  );

  const handleAttachPreviewImage = useCallback((itemId: string, fileList: FileList | null) => {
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
  }, []);

  useEffect(() => {
    if (initialFiles && initialFiles.length > 0 && processedInitialRef.current !== initialFiles) {
      processedInitialRef.current = initialFiles;
      void handleFileArray(initialFiles);
    }
  }, [initialFiles, handleFileArray]);

  const activePreviewItems = activePreviewIds
    .map((id) => allItems.find((it) => it.id === id))
    .filter((it): it is GalleryDeckItem => Boolean(it));

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            マルチメディア本物証明（写真・GIF・音源・動画・3D）
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ファイルは外に送信されません（あなたのPC内で完結・最大3件まで軽量プレビュー）
          </p>
        </div>
        {onBackToHandDrawing && (
          <button
            type="button"
            onClick={onBackToHandDrawing}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            ← 手描きイラスト画面に戻る
          </button>
        )}
      </div>

      {/* Simple 1-step local dropzone */}
      <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/40 p-6 text-center transition hover:bg-blue-50 dark:border-blue-800 dark:bg-blue-950/20">
        <span className="text-2xl">📁</span>
        <span className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-100">
          ここに「制作ソフトの作業ファイル」をドロップ、またはクリックして選択
        </span>
        <span className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          作業ファイル必須（.blend / .aep / .prproj / .als / .flp / .aseprite 等）※ .gif / .mp3 / .mp4 / .glb 等の書き出し済み形式は不可
        </span>
        <input
          type="file"
          multiple
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
      </label>

      {statusMessage && (
        <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          {statusMessage}
        </div>
      )}

      {/* Active Preview Deck (Max 3 concurrent previews; oldest auto-hidden) */}
      {activePreviewItems.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-blue-500/30 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span className="font-semibold">
              👁️ プレビュー表示中（{activePreviewItems.length} / {MAX_ACTIVE_PREVIEWS}）
              <span className="ml-2 font-normal text-slate-400">
                ※ 3件を超えると古いプレビューから自動で非表示になります
              </span>
            </span>
            <button
              type="button"
              onClick={() => setActivePreviewIds([])}
              className="text-slate-400 underline hover:text-white"
            >
              すべて閉じる
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {activePreviewItems.map((item) => {
              const meta = metaMap[item.id];
              const thumb = meta?.customPreviewUrl ?? item.thumbnailUrl;
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-700/80 bg-slate-950/80 p-3 text-slate-100"
                >
                  <div>
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="truncate text-sm font-semibold">{item.title}</div>
                      <button
                        type="button"
                        onClick={() => closePreview(item.id)}
                        aria-label="プレビューを閉じる"
                        className="shrink-0 rounded px-1.5 py-0.5 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
                      >
                        ✕
                      </button>
                    </div>

                    <div className="mb-2 flex aspect-video w-full items-center justify-center overflow-hidden rounded-lg bg-slate-900">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.title}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-1 p-3 text-center">
                          <span className="text-3xl">
                            {item.scene === '3d'
                              ? '🧊'
                              : item.scene === 'video'
                                ? '🎬'
                                : item.scene === 'audio'
                                  ? '🎵'
                                  : item.scene === 'gif'
                                    ? '🎞️'
                                    : '🎨'}
                          </span>
                          <span className="text-xs text-slate-300">
                            {meta?.appDetail ?? '制作作業ファイル'}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatBytes(item.byteLength)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-0.5 text-xs text-slate-300">
                      <div>状態: {item.verified ? '✅ 作業ファイル検証済み' : '未検証'}</div>
                      {mode === 'advance' && (
                        <div className="font-mono text-[10px] text-slate-400">
                          Tier {devicePolicy.tier} / SHA256: {item.sha256Short ?? '-'}…
                        </div>
                      )}
                    </div>
                  </div>

                  {!thumb && (
                    <label className="mt-2 inline-flex cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800">
                      🖼️ 表紙プレビュー画像を添える（任意）
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handleAttachPreviewImage(item.id, e.target.files)}
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <GalleryDeck
        items={allItems}
        initialScene={initialScene}
        mode={mode}
        onModeChange={setMode}
        onSelectItem={(item) => openPreviewWithLimit(item.id)}
        onSceneUnload={() => setActivePreviewIds([])}
      />
    </div>
  );
}
