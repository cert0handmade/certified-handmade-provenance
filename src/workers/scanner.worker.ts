/// <reference lib="webworker" />
import { scanImageBytes } from '../core/scanner/scan';
import type { LocalManifestEntry, ScanResult } from '../core/scanner/types';

export interface ScannerWorkerItem {
  fileName: string;
  bytes: Uint8Array;
}

export type ScannerWorkerRequest =
  | {
      id: number;
      type: 'scan';
      items: ScannerWorkerItem[];
      entries: LocalManifestEntry[];
      detectWatermark: boolean;
      perceptualThreshold: number;
    }
  | { id: number; type: 'ping' };

export type ScannerWorkerResponse =
  | { id: number; type: 'progress'; processed: number; total: number; current: string }
  | { id: number; type: 'result'; results: ScanResult[] }
  | { id: number; type: 'error'; message: string };

self.onmessage = async (event: MessageEvent<ScannerWorkerRequest>) => {
  const request = event.data;
  if (!request || typeof request !== 'object') return;
  if (request.type === 'ping') {
    self.postMessage({ id: request.id, type: 'result', results: [] } satisfies ScannerWorkerResponse);
    return;
  }
  if (request.type !== 'scan') return;

  try {
    const results: ScanResult[] = [];
    for (let index = 0; index < request.items.length; index++) {
      const item = request.items[index]!;
      self.postMessage({
        id: request.id,
        type: 'progress',
        processed: index,
        total: request.items.length,
        current: item.fileName,
      } satisfies ScannerWorkerResponse);
      results.push(
        await scanImageBytes(item.bytes, item.fileName, request.entries, {
          detectWatermark: request.detectWatermark,
          perceptualThreshold: request.perceptualThreshold,
        }),
      );
    }
    self.postMessage({
      id: request.id,
      type: 'progress',
      processed: request.items.length,
      total: request.items.length,
      current: '',
    } satisfies ScannerWorkerResponse);
    self.postMessage({ id: request.id, type: 'result', results } satisfies ScannerWorkerResponse);
  } catch (error) {
    self.postMessage({
      id: request.id,
      type: 'error',
      message: error instanceof Error ? error.message : 'Scan failed',
    } satisfies ScannerWorkerResponse);
  }
};
