import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScannerClient } from '../../src/core/scanner/scannerClient';
import { RESOURCE_BUDGET } from '../../src/core/scanner/resourceBudget';
import type { ScannerWorkerRequest, ScannerWorkerResponse } from '../../src/workers/scanner.worker';
import type { ScanResult } from '../../src/core/scanner/types';

class FakeWorker {
  static instances: FakeWorker[] = [];

  onmessage: ((event: MessageEvent<ScannerWorkerResponse>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  posted: ScannerWorkerRequest[] = [];
  terminated = false;

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(message: ScannerWorkerRequest): void {
    this.posted.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  respond(message: ScannerWorkerResponse): void {
    this.onmessage?.({ data: message } as MessageEvent<ScannerWorkerResponse>);
  }
}

function stubResult(fileName: string): ScanResult {
  return {
    fileName,
    byteLength: 1,
    qr: { detected: false },
    watermark: null,
    proof: null,
    match: null,
    status: 'inconclusive',
    warnings: [],
    errors: [],
  };
}

const item = (fileName: string) => ({ fileName, bytes: new Uint8Array([1, 2, 3]) });

beforeEach(() => {
  FakeWorker.instances = [];
  vi.stubGlobal('Worker', FakeWorker as unknown as typeof Worker);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ScannerClient resource and cancellation contract', () => {
  it('dispatches one image per message and aggregates results', async () => {
    const client = new ScannerClient();
    const promise = client.scan(
      [item('a.png'), item('b.png')],
      [],
      { detectWatermark: false, perceptualThreshold: 20 },
    );
    const worker = FakeWorker.instances[0]!;
    expect(worker.posted).toHaveLength(1);
    expect(worker.posted[0]!.type).toBe('scan');
    if (worker.posted[0]!.type !== 'scan') throw new Error('unexpected request');
    expect(worker.posted[0]!.items).toHaveLength(1);

    worker.respond({
      id: worker.posted[0]!.id,
      type: 'progress',
      processed: 0,
      total: 2,
      current: 'a.png',
    });
    worker.respond({
      id: worker.posted[0]!.id,
      type: 'result',
      results: [stubResult('a.png')],
    });

    expect(worker.posted).toHaveLength(2);
    const second = worker.posted[1]!;
    if (second.type !== 'scan') throw new Error('unexpected request');
    worker.respond({ id: second.id, type: 'result', results: [stubResult('b.png')] });

    await expect(promise).resolves.toHaveLength(2);
    expect(FakeWorker.instances).toHaveLength(1);
    client.dispose();
  });

  it('rejects the pending promise and terminates the worker on dispose', async () => {
    const client = new ScannerClient();
    const promise = client.scan([item('a.png')], [], {
      detectWatermark: false,
      perceptualThreshold: 20,
    });
    const worker = FakeWorker.instances[0]!;
    client.dispose();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.terminated).toBe(true);
  });

  it('rejects the pending promise and terminates the worker on cancel', async () => {
    const client = new ScannerClient();
    const promise = client.scan([item('a.png')], [], {
      detectWatermark: false,
      perceptualThreshold: 20,
    });
    const worker = FakeWorker.instances[0]!;
    client.cancel();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.terminated).toBe(true);
  });

  it('ignores stale results from a cancelled worker', async () => {
    const client = new ScannerClient();
    const first = client.scan([item('old.png')], [], {
      detectWatermark: false,
      perceptualThreshold: 20,
    });
    const oldWorker = FakeWorker.instances[0]!;
    const oldId = oldWorker.posted[0]!.id;
    client.cancel();
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    // Late message from the terminated worker must not resurrect the scan.
    oldWorker.respond({ id: oldId, type: 'result', results: [stubResult('old.png')] });

    const second = client.scan([item('new.png')], [], {
      detectWatermark: false,
      perceptualThreshold: 20,
    });
    const newWorker = FakeWorker.instances[1]!;
    const request = newWorker.posted[0]!;
    newWorker.respond({ id: request.id, type: 'result', results: [stubResult('new.png')] });
    await expect(second).resolves.toEqual([stubResult('new.png')]);
    client.dispose();
  });

  it('rejects when the worker reports an error', async () => {
    const client = new ScannerClient();
    const promise = client.scan([item('a.png')], [], {
      detectWatermark: false,
      perceptualThreshold: 20,
    });
    const worker = FakeWorker.instances[0]!;
    worker.respond({ id: worker.posted[0]!.id, type: 'error', message: 'decode exploded' });
    await expect(promise).rejects.toThrow('decode exploded');
    client.dispose();
  });

  it('rejects a batch over the item or byte budget before spawning a worker', async () => {
    const client = new ScannerClient();
    const tooMany = Array.from({ length: RESOURCE_BUDGET.batchMaxItems + 1 }, (_, index) =>
      item(`f${index}.png`),
    );
    await expect(
      client.scan(tooMany, [], { detectWatermark: false, perceptualThreshold: 20 }),
    ).rejects.toMatchObject({ code: 'batch-items' });

    const fakeBytes = {
      byteLength: RESOURCE_BUDGET.batchMaxBytes + 1,
    } as unknown as Uint8Array;
    await expect(
      client.scan([{ fileName: 'huge.png', bytes: fakeBytes }], [], {
        detectWatermark: false,
        perceptualThreshold: 20,
      }),
    ).rejects.toMatchObject({ code: 'batch-bytes' });
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it('rejects and terminates a worker that stops making progress', async () => {
    vi.useFakeTimers();
    const client = new ScannerClient();
    const promise = client.scan([item('stall.png')], [], {
      detectWatermark: false,
      perceptualThreshold: 20,
    });
    const worker = FakeWorker.instances[0]!;
    const settled = promise.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(RESOURCE_BUDGET.workerPerItemDeadlineMs + 1);
    const error = (await settled) as { code?: string };
    expect(error.code).toBe('deadline');
    expect(worker.terminated).toBe(true);
    client.dispose();
  });
});

describe('scanner worker request validation', () => {
  it('rejects malformed or oversized worker requests instead of scanning them', async () => {
    const fakeSelf = {
      onmessage: null as null | ((event: { data: ScannerWorkerRequest }) => Promise<void>),
      postMessage: vi.fn(),
    };
    vi.stubGlobal('self', fakeSelf);
    await import('../../src/workers/scanner.worker');
    expect(fakeSelf.onmessage).toBeTypeOf('function');

    const oversized: ScannerWorkerRequest = {
      id: 7,
      type: 'scan',
      items: Array.from({ length: RESOURCE_BUDGET.batchMaxItems + 1 }, () => ({
        fileName: 'x.png',
        bytes: new Uint8Array(0),
      })),
      entries: [],
      detectWatermark: false,
      perceptualThreshold: 20,
    };
    await fakeSelf.onmessage!({ data: oversized });
    expect(fakeSelf.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ id: 7, type: 'error' }),
    );

    fakeSelf.postMessage.mockClear();
    const malformed = {
      id: 8,
      type: 'scan',
      items: [{ fileName: 'x.png', bytes: 'not-bytes' }],
      entries: [],
      detectWatermark: false,
      perceptualThreshold: 20,
    } as unknown as ScannerWorkerRequest;
    await fakeSelf.onmessage!({ data: malformed });
    expect(fakeSelf.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ id: 8, type: 'error' }),
    );
  });
});
