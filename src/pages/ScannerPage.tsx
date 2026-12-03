import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileArchive,
  FolderOpen,
  Loader2,
  ScanSearch,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n/context';
import { useAppPreferences } from '../components/useAppPreferences';
import { ScannerClient } from '../core/scanner/scannerClient';
import { parseManifestFile } from '../core/scanner/manifestIndex';
import { extractImagesFromZip, isSupportedImageName } from '../core/scanner/zipImport';
import { RESOURCE_BUDGET } from '../core/scanner/resourceBudget';
import { resultsToCsv, resultsToJson, SCAN_STATUS_LABELS } from '../core/scanner/exportFormats';
import type { LocalManifestEntry, ScanResult, ScanStatus } from '../core/scanner/types';

const MAX_FILES = RESOURCE_BUDGET.batchMaxItems;

interface PendingImage {
  fileName: string;
  bytes: Uint8Array;
  size: number;
}

const STATUS_TONE: Record<ScanStatus, string> = {
  'verified-signature': 'ga-status-success',
  'exact-match': 'ga-status-info',
  'probable-visual-match': 'ga-status-warning',
  'watermark-detected': 'ga-status-info',
  'manifest-unavailable': 'ga-surface-subtle',
  'signature-invalid': 'ga-status-error',
  inconclusive: 'ga-surface-subtle',
  error: 'ga-status-error',
};

function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  // iOS Safari ignores clicks on detached anchors.
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ScannerPage() {
  const { locale } = useI18n();
  const { isAdvanced } = useAppPreferences();
  const isJa = locale === 'ja';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const manifestInputRef = useRef<HTMLInputElement | null>(null);
  const clientRef = useRef<ScannerClient | null>(null);

  const [pending, setPending] = useState<PendingImage[]>([]);
  const [entries, setEntries] = useState<LocalManifestEntry[]>([]);
  const [results, setResults] = useState<ScanResult[]>([]);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState({ processed: 0, total: 0, current: '' });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [detectWatermark, setDetectWatermark] = useState(true);
  const [threshold, setThreshold] = useState(20);
  const [statusFilter, setStatusFilter] = useState<'all' | ScanStatus>('all');

  const counts = useMemo(() => {
    const map = new Map<ScanStatus, number>();
    for (const result of results) map.set(result.status, (map.get(result.status) ?? 0) + 1);
    return map;
  }, [results]);

  const filteredResults = useMemo(
    () => (statusFilter === 'all' ? results : results.filter((result) => result.status === statusFilter)),
    [results, statusFilter],
  );

  const pendingRef = useRef<PendingImage[]>([]);
  const entriesRef = useRef<LocalManifestEntry[]>([]);
  const importQueue = useRef<Promise<void>>(Promise.resolve());

  // The worker outlives individual scans; dispose it when the page unmounts so
  // its cloned image buffers and pending promise are not leaked.
  useEffect(() => {
    return () => {
      clientRef.current?.dispose();
      clientRef.current = null;
    };
  }, []);

  const enqueueImport = useCallback((task: () => Promise<void>) => {
    importQueue.current = importQueue.current
      .then(task)
      .catch((importError: unknown) => {
        setError(importError instanceof Error ? importError.message : String(importError));
      });
  }, []);

  const addFiles = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files);
      enqueueImport(async () => {
        setError(null);
        setNotice(null);
        const next: PendingImage[] = [];
        const queuedCount = () => pendingRef.current.length + next.length;
        let totalBytes = pendingRef.current.reduce((sum, item) => sum + item.size, 0);
        const tooMany = () =>
          setError(
            isJa
              ? `一度に処理できるのは最大 ${MAX_FILES} 件です。`
              : `At most ${MAX_FILES} files can be queued at once.`,
          );
        const tooLarge = (name: string) =>
          setError(
            isJa
              ? `${name} は ${Math.round(RESOURCE_BUDGET.imageMaxFileBytes / (1024 * 1024))} MB を超えています。`
              : `${name} exceeds ${Math.round(RESOURCE_BUDGET.imageMaxFileBytes / (1024 * 1024))} MB.`,
          );
        const overBudget = () =>
          setError(
            isJa
              ? `選択したファイルの合計が ${Math.round(RESOURCE_BUDGET.batchMaxBytes / (1024 * 1024))} MB を超えています。分割してスキャンしてください。`
              : `The selected files exceed ${Math.round(RESOURCE_BUDGET.batchMaxBytes / (1024 * 1024))} MB in total. Scan them in smaller batches.`,
          );

        for (const file of list) {
          if (queuedCount() >= MAX_FILES) {
            tooMany();
            break;
          }
          if (file.size > RESOURCE_BUDGET.imageMaxFileBytes) {
            tooLarge(file.name);
            break;
          }
          if (totalBytes + file.size > RESOURCE_BUDGET.batchMaxBytes) {
            overBudget();
            break;
          }
          const bytes = new Uint8Array(await file.arrayBuffer());
          totalBytes += bytes.byteLength;
          if (/\.zip$/i.test(file.name)) {
            try {
              if (bytes.byteLength > RESOURCE_BUDGET.archiveMaxBytes) {
                setError(
                  isJa
                    ? `${file.name}: ZIP が ${Math.round(RESOURCE_BUDGET.archiveMaxBytes / (1024 * 1024))} MB の上限を超えています。`
                    : `${file.name}: ZIP exceeds the ${Math.round(RESOURCE_BUDGET.archiveMaxBytes / (1024 * 1024))} MB limit.`,
                );
                continue;
              }
              const extracted = extractImagesFromZip(bytes);
              for (const image of extracted) {
                if (queuedCount() >= MAX_FILES) {
                  tooMany();
                  break;
                }
                // Extracted bytes are charged *as well as* the archive bytes:
                // they both live in memory until the queue is released.
                if (totalBytes + image.bytes.byteLength > RESOURCE_BUDGET.batchMaxBytes) {
                  overBudget();
                  break;
                }
                totalBytes += image.bytes.byteLength;
                next.push({
                  fileName: `${file.name}:${image.fileName}`,
                  bytes: image.bytes,
                  size: image.bytes.byteLength,
                });
              }
            } catch (zipError) {
              setError(
                isJa
                  ? `${file.name}: ZIP を安全に展開できませんでした (${zipError instanceof Error ? zipError.message : 'invalid zip'})`
                  : `${file.name}: ZIP could not be safely extracted (${zipError instanceof Error ? zipError.message : 'invalid zip'})`,
              );
            }
            continue;
          }
          if (!isSupportedImageName(file.name)) continue;
          next.push({
            fileName: file.webkitRelativePath || file.name,
            bytes,
            size: file.size,
          });
        }
        if (next.length > 0) {
          const merged = [...pendingRef.current, ...next].slice(0, MAX_FILES);
          pendingRef.current = merged;
          setPending(merged);
        }
      });
    },
    [enqueueImport, isJa],
  );

  const importManifests = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files);
      enqueueImport(async () => {
        setError(null);
        setNotice(null);
        const imported: LocalManifestEntry[] = [];
        let importedTextBytes = 0;
        for (const file of list) {
          if (file.size > RESOURCE_BUDGET.manifestMaxFileBytes) {
            setError(
              isJa
                ? `${file.name} は ${Math.round(RESOURCE_BUDGET.manifestMaxFileBytes / (1024 * 1024))} MB のマニフェスト上限を超えています。`
                : `${file.name} exceeds the ${Math.round(RESOURCE_BUDGET.manifestMaxFileBytes / (1024 * 1024))} MB manifest limit.`,
            );
            continue;
          }
          if (entriesRef.current.length + imported.length >= RESOURCE_BUDGET.manifestMaxEntries) {
            setError(
              isJa
                ? `ローカルマニフェストは最大 ${RESOURCE_BUDGET.manifestMaxEntries} 件です。`
                : `At most ${RESOURCE_BUDGET.manifestMaxEntries} local manifest entries are supported.`,
            );
            break;
          }
          if (importedTextBytes + file.size > RESOURCE_BUDGET.manifestMaxTotalBytes) {
            setError(
              isJa
                ? '選択したマニフェストの合計サイズが上限を超えています。'
                : 'The selected manifests exceed the total size budget.',
            );
            break;
          }
          importedTextBytes += file.size;
          try {
            const text = await file.text();
            for (const entry of parseManifestFile(text, file.name)) {
              if (entriesRef.current.length + imported.length >= RESOURCE_BUDGET.manifestMaxEntries) {
                setError(
                  isJa
                    ? `ローカルマニフェストは最大 ${RESOURCE_BUDGET.manifestMaxEntries} 件です。`
                    : `At most ${RESOURCE_BUDGET.manifestMaxEntries} local manifest entries are supported.`,
                );
                break;
              }
              imported.push({ ...entry, id: `${file.name}:${entry.id}` });
            }
          } catch (manifestError) {
            setError(
              isJa
                ? `${file.name}: マニフェストを読み込めませんでした (${manifestError instanceof Error ? manifestError.message : 'invalid'})`
                : `${file.name}: manifest could not be imported (${manifestError instanceof Error ? manifestError.message : 'invalid'})`,
            );
          }
        }
        if (imported.length > 0) {
          const merged = [...entriesRef.current, ...imported].slice(
            0,
            RESOURCE_BUDGET.manifestMaxEntries,
          );
          entriesRef.current = merged;
          setEntries(merged);
          setNotice(
            isJa
              ? `${imported.length} 件のローカルマニフェストを読み込みました。`
              : `Imported ${imported.length} local manifest entr${imported.length === 1 ? 'y' : 'ies'}.`,
          );
        }
      });
    },
    [enqueueImport, isJa],
  );

  const runScan = useCallback(async () => {
    if (pending.length === 0 || scanning) return;
    setScanning(true);
    setError(null);
    setNotice(null);
    setResults([]);
    setProgress({ processed: 0, total: pending.length, current: '' });
    if (!clientRef.current) clientRef.current = new ScannerClient();
    try {
      const scanned = await clientRef.current.scan(
        pending.map((item) => ({ fileName: item.fileName, bytes: item.bytes })),
        entries,
        { detectWatermark, perceptualThreshold: threshold },
        (processed, total, current) => setProgress({ processed, total, current }),
      );
      setResults(scanned);
    } catch (scanError) {
      if (!(scanError instanceof DOMException && scanError.name === 'AbortError')) {
        setError(scanError instanceof Error ? scanError.message : 'Scan failed');
      } else {
        setNotice(isJa ? 'スキャンを停止しました。' : 'Scan cancelled.');
      }
    } finally {
      setScanning(false);
    }
  }, [detectWatermark, entries, isJa, pending, scanning, threshold]);

  const cancelScan = useCallback(() => {
    clientRef.current?.cancel();
    setScanning(false);
  }, []);

  const statusLabel = useCallback(
    (status: ScanStatus) =>
      isJa
        ? (
            {
              'verified-signature': '署名検証済み',
              'exact-match': '完全一致',
              'probable-visual-match': '視覚的に類似',
              'watermark-detected': '透かし検出',
              'manifest-unavailable': 'マニフェスト未取得',
              'signature-invalid': '署名が無効',
              inconclusive: '判定不能',
              error: 'エラー',
            } as Record<ScanStatus, string>
          )[status]
        : SCAN_STATUS_LABELS[status],
    [isJa],
  );

  const exportResults = useCallback(
    (format: 'json' | 'csv') => {
      if (results.length === 0) return;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      if (format === 'json') {
        downloadText(`chm-scan-${stamp}.json`, resultsToJson(results), 'application/json');
      } else {
        downloadText(`chm-scan-${stamp}.csv`, resultsToCsv(results), 'text/csv;charset=utf-8');
      }
    },
    [results],
  );

  return (
    <div className="space-y-6 min-w-0" data-testid="scanner-page">
      <header className="space-y-2 border-b ga-border pb-5">
        <h1 className="text-2xl sm:text-3xl font-semibold ga-text flex items-center gap-2">
          <ScanSearch className="h-6 w-6 text-[var(--ga-accent)]" aria-hidden="true" />
          <span>{isJa ? 'Hydra Scanner（ローカル一括検証）' : 'Hydra Scanner — local batch verification'}</span>
        </h1>
        <p className="text-sm ga-text-secondary leading-relaxed max-w-3xl">
          {isJa
            ? '画像はアップロードされません。すべての処理はこの端末内で行われ、署名・完全一致・視覚的類似・透かしを分けて表示します。類似や透かしの欠落だけで「盗用」と判定することはありません。'
            : 'Images never leave your device. Everything runs locally, and the results keep signatures, exact matches, visual similarity, and watermark detection separate. Similarity or a missing watermark is never treated as proof of theft.'}
        </p>
      </header>

      <section className="ga-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <h2 className="text-sm font-semibold ga-text flex items-center gap-2">
              <Upload className="h-4 w-4" aria-hidden="true" />
              {isJa ? '画像・フォルダ・ZIP' : 'Images, folder, or ZIP'}
            </h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="ga-btn-secondary rounded-lg px-3 py-2 text-xs min-h-[40px] cursor-pointer"
                data-testid="scanner-pick-files"
              >
                {isJa ? '画像を選択' : 'Choose images'}
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="ga-btn-secondary rounded-lg px-3 py-2 text-xs min-h-[40px] cursor-pointer"
                data-testid="scanner-pick-folder"
              >
                <span className="inline-flex items-center gap-1.5">
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  {isJa ? 'フォルダを選択' : 'Choose folder'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => manifestInputRef.current?.click()}
                className="ga-btn-secondary rounded-lg px-3 py-2 text-xs min-h-[40px] cursor-pointer"
                data-testid="scanner-import-manifests"
              >
                {isJa ? 'マニフェストを読み込む' : 'Import manifests'}
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,.zip"
              className="hidden"
              data-testid="scanner-file-input"
              onChange={(event) => {
                if (event.target.files) void addFiles(event.target.files);
                event.target.value = '';
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              className="hidden"
              data-testid="scanner-folder-input"
              // Chromium/WebKit folder picker; ignored by browsers that do not support it.
              {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
              onChange={(event) => {
                if (event.target.files) void addFiles(event.target.files);
                event.target.value = '';
              }}
            />
            <input
              ref={manifestInputRef}
              type="file"
              multiple
              accept="application/json,.json,.chproof.json"
              className="hidden"
              data-testid="scanner-manifest-input"
              onChange={(event) => {
                if (event.target.files) void importManifests(event.target.files);
                event.target.value = '';
              }}
            />
            <p className="text-[11px] ga-text-muted">
              {isJa
                ? `待機中: ${pending.length} 枚 / ローカルマニフェスト: ${entries.length} 件（最大 ${MAX_FILES} 枚）`
                : `Queued: ${pending.length} image(s) · local manifests: ${entries.length} (max ${MAX_FILES})`}
            </p>
            {pending.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  pendingRef.current = [];
                  setPending([]);
                }}
                disabled={scanning}
                className="text-[11px] ga-text-muted underline cursor-pointer disabled:opacity-50"
              >
                {isJa ? '待機リストを空にする' : 'Clear queue'}
              </button>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-semibold ga-text flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {isJa ? '検証オプション' : 'Verification options'}
            </h2>
            <label className="flex items-start gap-2 text-xs ga-text-secondary">
              <input
                type="checkbox"
                checked={detectWatermark}
                onChange={(event) => setDetectWatermark(event.target.checked)}
                className="mt-0.5"
              />
              <span>
                {isJa
                  ? '不可視透かし（Hydra Shield）を検出する（遅くなります）'
                  : 'Detect invisible Hydra Shield watermark (slower)'}
                <span className="block text-[11px] ga-text-muted mt-0.5">
                  {isJa
                    ? '実測: 1枚あたり約0.3〜1.5秒（端末により変動）。オフにすると高速です。'
                    : 'Measured: about 0.3–1.5 s per image (device dependent). Turn off for a faster pass.'}
                </span>
              </span>
            </label>
            {isAdvanced && (
              <label className="block text-xs ga-text-secondary">
                <span className="block mb-1">
                  {isJa
                    ? `視覚類似のしきい値（dHash + pHash 合計 / 128）: ${threshold}`
                    : `Visual-match threshold (dHash + pHash, of 128): ${threshold}`}
                </span>
                <input
                  type="range"
                  min={0}
                  max={40}
                  step={1}
                  value={threshold}
                  onChange={(event) => setThreshold(Number(event.target.value))}
                  className="w-full"
                />
              </label>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => void runScan()}
                disabled={scanning || pending.length === 0}
                className="ga-btn-primary rounded-lg px-3 py-2 text-xs font-medium min-h-[40px] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                data-testid="scanner-run"
              >
                {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />}
                {isJa ? 'スキャン開始' : 'Start scan'}
              </button>
              {scanning && (
                <button
                  type="button"
                  onClick={cancelScan}
                  className="ga-btn-secondary rounded-lg px-3 py-2 text-xs min-h-[40px] cursor-pointer inline-flex items-center gap-1.5"
                  data-testid="scanner-cancel"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  {isJa ? '中止' : 'Cancel'}
                </button>
              )}
              <button
                type="button"
                onClick={() => exportResults('json')}
                disabled={results.length === 0}
                className="ga-btn-secondary rounded-lg px-3 py-2 text-xs min-h-[40px] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                data-testid="scanner-export-json"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                JSON
              </button>
              <button
                type="button"
                onClick={() => exportResults('csv')}
                disabled={results.length === 0}
                className="ga-btn-secondary rounded-lg px-3 py-2 text-xs min-h-[40px] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                data-testid="scanner-export-csv"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                CSV
              </button>
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" className="ga-status-error rounded-xl border px-3 py-2 text-xs" data-testid="scanner-error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="ga-status-info rounded-xl border px-3 py-2 text-xs">
            {notice}
          </p>
        )}
        {scanning && (
          <div role="status" aria-live="polite" className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] ga-text-muted">
              <span className="truncate max-w-[70%]">{progress.current || (isJa ? '準備中…' : 'Preparing…')}</span>
              <span>
                {progress.processed}/{progress.total}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--ga-border)] overflow-hidden">
              <div
                className="h-full bg-[var(--ga-accent)] transition-[width] duration-200"
                style={{ width: `${progress.total ? (progress.processed / progress.total) * 100 : 0}%` }}
              />
            </div>
          </div>
        )}
      </section>

      {results.length > 0 && (
        <section className="ga-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold ga-text">
              {isJa ? `結果 ${results.length} 件` : `${results.length} result(s)`}
            </h2>
            <label className="text-xs ga-text-secondary flex items-center gap-1.5">
              <span>{isJa ? '表示' : 'Filter'}</span>
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as 'all' | ScanStatus)}
                className="ga-input rounded-lg px-2 py-1 text-xs"
                data-testid="scanner-status-filter"
              >
                <option value="all">{isJa ? 'すべて' : 'All'}</option>
                {(Object.keys(SCAN_STATUS_LABELS) as ScanStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {statusLabel(status)} ({counts.get(status) ?? 0})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs" data-testid="scanner-results-table">
              <caption className="sr-only">
                {isJa ? 'ローカル検証結果' : 'Local verification results'}
              </caption>
              <thead>
                <tr className="border-b ga-border ga-text-muted">
                  <th scope="col" className="py-2 pe-2 font-medium">{isJa ? 'ファイル' : 'File'}</th>
                  <th scope="col" className="py-2 pe-2 font-medium">{isJa ? '判定' : 'Status'}</th>
                  <th scope="col" className="py-2 pe-2 font-medium">{isJa ? '署名' : 'Signature'}</th>
                  <th scope="col" className="py-2 pe-2 font-medium">{isJa ? '一致' : 'Match'}</th>
                  <th scope="col" className="py-2 pe-2 font-medium">{isJa ? '透かし' : 'Watermark'}</th>
                  <th scope="col" className="py-2 pe-2 font-medium">SHA-256</th>
                </tr>
              </thead>
              <tbody>
                {filteredResults.map((result) => (
                  <tr key={`${result.fileName}-${result.sha256Hex ?? 'x'}`} className="border-b ga-border/60 align-top">
                    <td className="py-2 pe-2 min-w-[140px] break-all">{result.fileName}</td>
                    <td className="py-2 pe-2">
                      <span className={`inline-block rounded-lg border px-2 py-0.5 text-[11px] ${STATUS_TONE[result.status]}`}>
                        {statusLabel(result.status)}
                      </span>
                    </td>
                    <td className="py-2 pe-2">
                      {result.proof
                        ? `${result.proof.signatureStatus} · ${result.proof.integrityStatus}`
                        : '—'}
                    </td>
                    <td className="py-2 pe-2">
                      {result.match
                        ? `${result.match.kind}${result.match.hammingDistance !== undefined ? ` (${result.match.hammingDistance}/128)` : ''}`
                        : '—'}
                    </td>
                    <td className="py-2 pe-2">
                      {result.watermark ? (result.watermark.detected ? (isJa ? '検出' : 'detected') : (isJa ? 'なし' : 'none')) : '—'}
                    </td>
                    <td className="py-2 pe-2 font-mono text-[10px] break-all max-w-[160px]">
                      {result.sha256Hex?.slice(0, 16) ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-2">
            {filteredResults
              .filter((result) => result.warnings.length > 0 || result.errors.length > 0)
              .slice(0, 20)
              .map((result) => (
                <details key={`detail-${result.fileName}`} className="ga-surface-subtle rounded-lg border ga-border px-3 py-2 text-[11px]">
                  <summary className="cursor-pointer ga-text-secondary">
                    {result.fileName} — {statusLabel(result.status)}
                  </summary>
                  <ul className="mt-1.5 space-y-1 list-disc ps-4">
                    {result.warnings.map((warning) => (
                      <li key={warning} className="ga-text-muted">{warning}</li>
                    ))}
                    {result.errors.map((scanError) => (
                      <li key={scanError} className="text-rose-500">{scanError}</li>
                    ))}
                  </ul>
                </details>
              ))}
          </div>

        </section>
      )}

      <p className="text-[11px] ga-text-muted flex items-start gap-1.5 leading-relaxed">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          {isJa
            ? 'この結果は端末内の検証に基づくものであり、著作権侵害や盗用の法的判断ではありません。'
            : 'These results describe local verification only. They are not a legal finding of copyright infringement or theft.'}
        </span>
      </p>

      {pending.length > 0 && results.length === 0 && (
        <section className="ga-card rounded-2xl p-4 space-y-2">
          <h2 className="text-sm font-semibold ga-text flex items-center gap-2">
            <FileArchive className="h-4 w-4" aria-hidden="true" />
            {isJa ? '待機中のファイル' : 'Queued files'}
          </h2>
          <ul className="text-xs ga-text-secondary space-y-1 max-h-64 overflow-y-auto">
            {pending.slice(0, 100).map((item, index) => (
              <li key={`${item.fileName}-${index}`} className="flex items-center justify-between gap-2">
                <span className="truncate">{item.fileName}</span>
                <button
                  type="button"
                  aria-label={isJa ? '削除' : 'Remove'}
                  onClick={() => {
                    // Keep the ref authoritative: a stale ref would resurrect
                    // removed items on the next import.
                    const nextPending = pendingRef.current.filter((_, i) => i !== index);
                    pendingRef.current = nextPending;
                    setPending(nextPending);
                  }}
                  className="cursor-pointer ga-text-muted hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {pending.length > 100 && (
            <p className="text-[11px] ga-text-muted">
              {isJa ? `他 ${pending.length - 100} 件` : `and ${pending.length - 100} more`}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
