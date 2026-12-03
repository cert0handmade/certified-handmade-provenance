import type { ScannerWorkerRequest, ScannerWorkerResponse } from '../../workers/scanner.worker';
import type { LocalManifestEntry, ScanResult } from './types';

export interface ScannerClientOptions {
  detectWatermark: boolean;
  perceptualThreshold: number;
}

/**
 * Thin worker bridge. Cancelling terminates the worker immediately, which is
 * the only reliable way to interrupt the synchronous DCT watermark search.
 */
export class ScannerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private active: {
    id: number;
    resolve: (results: ScanResult[]) => void;
    reject: (error: Error) => void;
    onProgress?: (processed: number, total: number, current: string) => void;
  } | null = null;

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    this.worker = new Worker(new URL('../../workers/scanner.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (event: MessageEvent<ScannerWorkerResponse>) => {
      const message = event.data;
      if (!this.active || message.id !== this.active.id) return;
      if (message.type === 'progress') {
        this.active.onProgress?.(message.processed, message.total, message.current);
      } else if (message.type === 'result') {
        const active = this.active;
        this.active = null;
        active.resolve(message.results);
      } else if (message.type === 'error') {
        const active = this.active;
        this.active = null;
        active.reject(new Error(message.message));
      }
    };
    this.worker.onerror = () => {
      const active = this.active;
      this.active = null;
      active?.reject(new Error('Scanner worker crashed'));
      this.worker?.terminate();
      this.worker = null;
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
    const worker = this.ensureWorker();
    const id = this.nextId++;
    return new Promise<ScanResult[]>((resolve, reject) => {
      this.active = { id, resolve, reject, onProgress };
      const request: ScannerWorkerRequest = {
        id,
        type: 'scan',
        items,
        entries: [...entries],
        detectWatermark: options.detectWatermark,
        perceptualThreshold: options.perceptualThreshold,
      };
      worker.postMessage(request);
    });
  }

  cancel(): void {
    if (!this.active) return;
    const active = this.active;
    this.active = null;
    this.worker?.terminate();
    this.worker = null;
    active.reject(new DOMException('Scan cancelled', 'AbortError'));
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.active = null;
  }
}
