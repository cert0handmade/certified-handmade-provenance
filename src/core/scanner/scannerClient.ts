import type { ScannerWorkerRequest, ScannerWorkerResponse } from '../../workers/scanner.worker';
import type { LocalManifestEntry, ScanResult } from './types';
import { RESOURCE_BUDGET, ResourceBudgetError, chargeBudget } from './resourceBudget';

export interface ScannerClientOptions {
  detectWatermark: boolean;
  perceptualThreshold: number;
}

interface ActiveScan {
  items: ReadonlyArray<{ fileName: string; bytes: Uint8Array }>;
  entries: readonly LocalManifestEntry[];
  options: ScannerClientOptions;
  onProgress?: (processed: number, total: number, current: string) => void;
  index: number;
  currentId: number | null;
  results: ScanResult[];
  timer: ReturnType<typeof setTimeout> | null;
  resolve: (results: ScanResult[]) => void;
  reject: (error: Error) => void;
}

/**
 * Thin worker bridge.
 *
 * Images are dispatched one at a time so structured cloning never duplicates
 * the whole queued batch into the worker address space. Cancellation and
 * disposal always settle the pending promise (AbortError); a stalled worker is
 * terminated by an inactivity watchdog instead of leaving the UI awaiting a
 * promise that can never settle.
 */
export class ScannerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private active: ActiveScan | null = null;

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    this.worker = new Worker(new URL('../../workers/scanner.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (event: MessageEvent<ScannerWorkerResponse>) => {
      const message = event.data;
      const active = this.active;
      if (!active || !message || message.id !== active.currentId) return;
      if (message.type === 'progress') {
        this.armDeadline();
        active.onProgress?.(active.index, active.items.length, message.current);
      } else if (message.type === 'result') {
        this.clearDeadline();
        active.results.push(...message.results);
        active.index += 1;
        active.currentId = null;
        this.dispatchNext();
      } else if (message.type === 'error') {
        this.fail(new Error(message.message));
      }
    };
    this.worker.onerror = () => {
      this.fail(new Error('Scanner worker crashed'), true);
    };
    this.worker.onmessageerror = () => {
      this.fail(new Error('Scanner worker returned an unreadable message'), true);
    };
    return this.worker;
  }

  scan(
    items: Array<{ fileName: string; bytes: Uint8Array }>,
    entries: readonly LocalManifestEntry[],
    options: ScannerClientOptions,
    onProgress?: (processed: number, total: number, current: string) => void,
  ): Promise<ScanResult[]> {
    if (this.active) this.cancel();
    try {
      this.assertBatchWithinBudget(items, entries);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
    return new Promise<ScanResult[]>((resolve, reject) => {
      try {
        this.active = {
          items,
          entries,
          options,
          onProgress,
          index: 0,
          currentId: null,
          results: [],
          timer: null,
          resolve,
          reject,
        };
        this.ensureWorker();
        this.dispatchNext();
      } catch (error) {
        this.active = null;
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  cancel(): void {
    const active = this.active;
    if (!active) return;
    this.abortWorker(new DOMException('Scan cancelled', 'AbortError'));
  }

  dispose(): void {
    const active = this.active;
    this.clearDeadline();
    this.worker?.terminate();
    this.worker = null;
    this.active = null;
    // A pending promise must never be left dangling when the page unmounts.
    active?.reject(new DOMException('Scan cancelled', 'AbortError'));
  }

  private assertBatchWithinBudget(
    items: ReadonlyArray<{ fileName: string; bytes: Uint8Array }>,
    entries: readonly LocalManifestEntry[],
  ): void {
    if (items.length > RESOURCE_BUDGET.batchMaxItems) {
      throw new ResourceBudgetError(
        'batch-items',
        `Batch contains ${items.length} images, over the ${RESOURCE_BUDGET.batchMaxItems} image budget`,
      );
    }
    if (entries.length > RESOURCE_BUDGET.manifestMaxEntries) {
      throw new ResourceBudgetError(
        'manifest-entries',
        `Manifest contains ${entries.length} entries, over the ${RESOURCE_BUDGET.manifestMaxEntries} entry budget`,
      );
    }
    let total = 0;
    for (const item of items) {
      total = chargeBudget(
        total,
        item.bytes.byteLength,
        RESOURCE_BUDGET.batchMaxBytes,
        'batch-bytes',
        'Queued image bytes',
      );
    }
  }

  private dispatchNext(): void {
    const active = this.active;
    if (!active) return;
    if (active.index >= active.items.length) {
      const results = active.results;
      this.active = null;
      this.clearDeadline();
      active.resolve(results);
      return;
    }
    const worker = this.worker;
    if (!worker) {
      this.fail(new Error('Scanner worker is unavailable'));
      return;
    }
    const item = active.items[active.index]!;
    const id = this.nextId++;
    active.currentId = id;
    active.onProgress?.(active.index, active.items.length, item.fileName);
    this.armDeadline();
    const request: ScannerWorkerRequest = {
      id,
      type: 'scan',
      items: [{ fileName: item.fileName, bytes: item.bytes }],
      entries: [...active.entries],
      detectWatermark: active.options.detectWatermark,
      perceptualThreshold: active.options.perceptualThreshold,
    };
    worker.postMessage(request);
  }

  private armDeadline(): void {
    const active = this.active;
    if (!active) return;
    this.clearDeadline();
    active.timer = setTimeout(() => {
      this.fail(
        new ResourceBudgetError(
          'deadline',
          `Scanner worker exceeded the ${RESOURCE_BUDGET.workerPerItemDeadlineMs} ms decode deadline`,
        ),
        true,
      );
    }, RESOURCE_BUDGET.workerPerItemDeadlineMs);
  }

  private clearDeadline(): void {
    if (this.active?.timer) {
      clearTimeout(this.active.timer);
      this.active.timer = null;
    }
  }

  private fail(error: Error, terminate = false): void {
    const active = this.active;
    this.clearDeadline();
    this.active = null;
    if (terminate) {
      this.worker?.terminate();
      this.worker = null;
    }
    active?.reject(error);
  }

  private abortWorker(error: Error): void {
    this.clearDeadline();
    const active = this.active;
    this.active = null;
    this.worker?.terminate();
    this.worker = null;
    active?.reject(error);
  }
}
