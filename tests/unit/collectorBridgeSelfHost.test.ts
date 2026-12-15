// @vitest-environment-options {"url":"https://gallery.example.org/collect"}
import { afterEach, expect, it, vi } from 'vitest';
import { connectCollector } from '../../src/core/collect/bridge';
import { importCaptures } from '../../src/core/collect/store';

vi.mock('../../src/core/collect/store', () => ({ importCaptures: vi.fn() }));

let dispose: () => void;
afterEach(() => {
  dispose();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it('posts pull and ACK messages to the self-hosted gallery origin', async () => {
  const post = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
  dispose = connectCollector(() => {}, () => {});
  const pull = post.mock.calls[0][0];
  expect(post.mock.calls[0][1]).toBe('https://gallery.example.org');
  const item = { captureId: crypto.randomUUID(), pageUrl: 'https://art.test/a' };
  window.dispatchEvent(new MessageEvent('message', {
    origin: location.origin, source: window,
    data: { ...pull, type: 'CAPTURE_BATCH', captures: [item] },
  }));
  await vi.waitFor(() => expect(post).toHaveBeenLastCalledWith({
    type: 'ACK_CAPTURES', requestId: pull.requestId, protocolVersion: 1, captureIds: [item.captureId],
  }, 'https://gallery.example.org'));
  expect(importCaptures).toHaveBeenCalledOnce();
});
