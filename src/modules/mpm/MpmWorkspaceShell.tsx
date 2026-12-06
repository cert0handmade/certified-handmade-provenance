import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ALLOWED_PROJECT_EXT_TO_SCENE,
  evaluateMpmHandoff,
  verifyProjectFileMagicBytes,
} from '../../core/mpmHandoff';
import {
  GalleryDeck,
  type GalleryDeckItem,
  type GallerySceneId,
} from './GalleryDeck';

export interface MpmWorkspaceShellProps {
  initialScene?: GallerySceneId;
  initialFiles?: File[];
  /** Existing hand-drawn artworks restored from IndexedDB / Google Drive */
  existingArtItems?: GalleryDeckItem[];
  onBackToHandDrawing?: () => void;
}

function detectSceneFromFile(file: File): GallerySceneId {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return ALLOWED_PROJECT_EXT_TO_SCENE[ext] ?? 'art';
}

async function computeSha256Short(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const hashBuf = await crypto.subtle.digest('SHA-256', buf);
  const bytes = new Uint8Array(hashBuf);
  return Array.from(bytes.slice(0, 6))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Lazy-loaded Multiple Purpose Module Shell inside CHM Core.
 * Zero bytes are loaded for users who only use the hand-drawing workflow.
 */
export default function MpmWorkspaceShell({
  initialScene = 'art',
  initialFiles,
  existingArtItems = [],
  onBackToHandDrawing,
}: MpmWorkspaceShellProps) {
  const [items, setItems] = useState<GalleryDeckItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<GalleryDeckItem | null>(null);
  const [mode, setMode] = useState<'simple' | 'advance'>('simple');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const processedInitialRef = useRef<File[] | null>(null);

  const handleFileArray = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    setStatusMessage('作業ファイルの指紋をチェック中…（PC内で完結・送信されません）');

    const added: GalleryDeckItem[] = [];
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
      const magicCheck = verifyProjectFileMagicBytes(file.name, new Uint8Array(headerBuf));
      if (!magicCheck.ok) {
        setStatusMessage(`⚠️ ${magicCheck.reasonJa ?? '作業ファイルの検証に失敗しました。'}`);
        return;
      }
      const scene = detectSceneFromFile(file);
      const sha256Short = await computeSha256Short(file);
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: file.name,
        scene,
        verified: true,
        sha256Short,
        byteLength: file.size,
      });
    }

    setItems((prev) => [...added, ...prev]);
    setStatusMessage(`✅ ${added.length}件の作業ファイルを追加しました。`);
  }, []);

  const handleFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      await handleFileArray(Array.from(fileList));
    },
    [handleFileArray],
  );

  useEffect(() => {
    if (initialFiles && initialFiles.length > 0 && processedInitialRef.current !== initialFiles) {
      processedInitialRef.current = initialFiles;
      void handleFileArray(initialFiles);
    }
  }, [initialFiles, handleFileArray]);

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            マルチメディア本物証明（写真・GIF・音源・動画・3D）
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ファイルは外に送信されません（あなたのPC内で完結・低スペック時は自動軽量化）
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

      <GalleryDeck
        items={[...existingArtItems, ...items]}
        initialScene={initialScene}
        mode={mode}
        onModeChange={setMode}
        onSelectItem={(item) => setSelectedItem(item)}
        onSceneUnload={() => setSelectedItem(null)}
      />

      {selectedItem && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 text-sm dark:border-blue-900 dark:bg-blue-950/30">
          <div className="flex items-center justify-between">
            <strong>選択中: {selectedItem.title}</strong>
            <button
              type="button"
              onClick={() => setSelectedItem(null)}
              className="text-xs text-slate-500 underline"
            >
              閉じる
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            シーン: {selectedItem.scene} / 状態: {selectedItem.verified ? '✅ 指紋チェック済み' : '未チェック'}
            {mode === 'advance' && selectedItem.sha256Short
              ? ` / SHA-256: ${selectedItem.sha256Short}…`
              : ''}
          </p>
        </div>
      )}
    </div>
  );
}
