// @vitest-environment-options {"url":"https://www.certified-handmade.com/collect"}
import { afterEach, expect, it, vi } from 'vitest';
import { connectCollector } from '../../src/core/collect/bridge';
import { importCaptures } from '../../src/core/collect/store';

vi.mock('../../src/core/collect/store', () => ({ importCaptures: vi.fn() }));

let dispose: () => void;
afterEach(() => {
  dispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  history.replaceState(null, '', '/collect');
});

function setup() {
  vi.useFakeTimers();
  const post = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
  const saved = vi.fn();
  const error = vi.fn();
  dispose = connectCollector(saved, error);
  const pull = post.mock.calls[0][0];
  expect(pull).toMatchObject({ type: 'PULL_CAPTURES', protocolVersion: 1 });
  const item = { captureId: crypto.randomUUID(), pageUrl: 'https://art.test/a' };
  const batch = { ...pull, type: 'CAPTURE_BATCH', captures: [item] };
  const send = (data: unknown, options: MessageEventInit = {}) => window.dispatchEvent(
    new MessageEvent('message', { origin: location.origin, source: window, data, ...options }),
  );
  return { post, saved, error, batch, send, item };
}

it('ACKs exactly once to the canonical origin only after commit', async () => {
  const { post, saved, batch, send, item } = setup();
  let resolve!: () => void;
  vi.mocked(importCaptures).mockReturnValue(new Promise<void>(r => { resolve = r; }));
  send(batch);
  send(batch);
  expect(importCaptures).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledTimes(1);
  resolve();
  await vi.advanceTimersByTimeAsync(0);
  send(batch);
  expect(importCaptures).toHaveBeenCalledTimes(1);
  expect(saved).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenLastCalledWith({ type: 'ACK_CAPTURES', requestId: batch.requestId,
    protocolVersion: 1, captureIds: [item.captureId] }, 'https://www.certified-handmade.com');
});

it('ignores incorrect source, origin, request, path and invalid batches', () => {
  const { batch, item, send, post } = setup();
  send(batch, { source: null });
  send(batch, { origin: 'https://art.test' });
  send({ ...batch, protocolVersion: 3 });
  send({ ...batch, requestId: crypto.randomUUID() });
  send({ ...batch, extra: 1 });
  send({ ...batch, captures: [item, item] });
  send({ ...batch, captures: Array.from({ length: 101 }, () => ({ ...item, captureId: crypto.randomUUID() })) });
  send({ ...batch, captures: Array.from({ length: 100 }, () => ({ ...item, pageUrl: item.pageUrl + '/a'.repeat(1600), captureId: crypto.randomUUID() })) });
  for (const patch of [{ title: 'あ'.repeat(180) }, { key: 1 }, { imageUrl: 'data:,abc' }, { pageUrl: 'https://art.test/?token=abc' }]) {
    send({ ...batch, captures: [{ ...item, ...patch }] });
  }
  history.replaceState(null, '', '/collect/fake');
  send(batch);
  expect(importCaptures).not.toHaveBeenCalled();
  expect(post).toHaveBeenCalledTimes(1);
});

it('does not ACK failed storage and retries with a fresh request, then stops on unmount', async () => {
  const { post, error, send, batch } = setup();
  vi.mocked(importCaptures).mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'));
  send(batch);
  await vi.advanceTimersByTimeAsync(5000);
  expect(error).toHaveBeenCalledOnce();
  expect(post.mock.calls.map(([m]) => m.type)).toEqual(['PULL_CAPTURES', 'PULL_CAPTURES']);
  const next = post.mock.calls[1][0];
  expect(next.requestId).not.toBe(batch.requestId);
  dispose();
  send({ ...batch, requestId: next.requestId });
  await vi.advanceTimersByTimeAsync(30000);
  expect(post).toHaveBeenCalledTimes(2);
});
