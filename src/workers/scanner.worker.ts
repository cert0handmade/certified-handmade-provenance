/// <reference lib="webworker" />
import { scanImageBytes } from '../core/scanner/scan';
import type { LocalManifestEntry, ScanResult } from '../core/scanner/types';
import { RESOURCE_BUDGET, chargeBudget } from '../core/scanner/resourceBudget';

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

function assertRequestWithinBudget(request: {
  items: ScannerWorkerItem[];
  entries: LocalManifestEntry[];
}): void {
  if (!Array.isArray(request.items)) throw new Error('Malformed scan request: items must be an array');
  if (request.items.length > RESOURCE_BUDGET.batchMaxItems) {
    throw new Error(`Scan request exceeds the ${RESOURCE_BUDGET.batchMaxItems} image budget`);
  }
  if (request.entries.length > RESOURCE_BUDGET.manifestMaxEntries) {
    throw new Error(`Scan request exceeds the ${RESOURCE_BUDGET.manifestMaxEntries} manifest entry budget`);
  }
  let total = 0;
  for (const item of request.items) {
    if (!item || typeof item.fileName !== 'string' || !(item.bytes instanceof Uint8Array)) {
      throw new Error('Malformed scan request: invalid item');
    }
    total = chargeBudget(
      total,
      item.bytes.byteLength,
      RESOURCE_BUDGET.batchMaxBytes,
      'batch-bytes',
      'Worker batch bytes',
    );
  }
}

/**
 * Worker side of the scanner. Requests are validated again here (defence in
 * depth) and each item's buffer is released as soon as it has been scanned so
 * a batch does not keep every image alive for the whole run. Cancellation is
 * handled by the main thread terminating this worker; the client watchdog also
 * bounds a stalled synchronous decode.
 */
self.onmessage = async (event: MessageEvent<ScannerWorkerRequest>) => {
  const request = event.data;
  if (!request || typeof request !== 'object') return;
  if (request.type === 'ping') {
    self.postMessage({ id: request.id, type: 'result', results: [] } satisfies ScannerWorkerResponse);
    return;
  }
  if (request.type !== 'scan') return;

  try {
    assertRequestWithinBudget(request);
    const startedAt = Date.now();
    const results: ScanResult[] = [];
    // Null out processed entries so the worker's structured-clone copy can be
    // garbage-collected progressively instead of being pinned by `request`.
    const items: Array<ScannerWorkerItem | null> = request.items;
    for (let index = 0; index < items.length; index++) {
      if (Date.now() - startedAt > RESOURCE_BUDGET.workerPerItemDeadlineMs) {
        throw new Error(
          `Scan exceeded the ${RESOURCE_BUDGET.workerPerItemDeadlineMs} ms worker deadline`,
        );
      }
      const item = items[index];
      if (!item) continue;
      self.postMessage({
        id: request.id,
        type: 'progress',
        processed: index,
        total: items.length,
        current: item.fileName,
      } satisfies ScannerWorkerResponse);
      results.push(
        await scanImageBytes(item.bytes, item.fileName, request.entries, {
          detectWatermark: request.detectWatermark,
          perceptualThreshold: request.perceptualThreshold,
        }),
      );
      items[index] = null;
    }
    self.postMessage({
      id: request.id,
      type: 'progress',
      processed: items.length,
      total: items.length,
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
