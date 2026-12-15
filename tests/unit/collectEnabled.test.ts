import { afterEach, describe, expect, it, vi } from 'vitest';

describe('Collect feature flag', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('is enabled by default', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_CHM_COLLECT', '');
    const { collectEnabled } = await import('../../src/core/collect/enabled');
    expect(collectEnabled).toBe(true);
  });

  it('can be disabled with VITE_CHM_COLLECT=0', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_CHM_COLLECT', '0');
    const { collectEnabled } = await import('../../src/core/collect/enabled');
    expect(collectEnabled).toBe(false);
  });
});
