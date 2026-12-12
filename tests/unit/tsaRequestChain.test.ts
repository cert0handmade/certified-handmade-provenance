import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { requestTimestamp } from '../../src/core/tsa/requestTimestamp';
import { browserTsaTargets } from '../../src/core/tsa/endpoints';

const ABC_SHA256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const token = readFileSync(resolve(__dirname, '../fixtures/tsa/sectigo-sha256.tsr'));
const hash = Uint8Array.from(Buffer.from(ABC_SHA256, 'hex'));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('browser TSA request chain', () => {
  it('tries the same-origin Pages Function before third-party gateways', () => {
    const targets = browserTsaTargets('https://www.certified-handmade.com');
    expect(targets[0]).toBe('https://www.certified-handmade.com/api/tsa');
    expect(targets).toContain('https://rfc3161.ai.moda');
  });

  it('returns the token when the first endpoint grants a matching imprint', async () => {
    const fetchMock = vi.fn(async () => new Response(token, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await requestTimestamp({
      hash,
      expectedSha256Hex: ABC_SHA256,
      origin: 'https://www.certified-handmade.com',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.endpoint).toBe('https://www.certified-handmade.com/api/tsa');
    expect(result.info.status).toBe('granted');
    expect(result.info.genTime).toBe('2026-12-12T08:44:02.000Z');
    expect(result.tokenBytes.byteLength).toBe(token.byteLength);
    // Never attach cookies to a TSA request.
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ credentials: 'omit' });
  });

  it('falls through to the next endpoint when the first one is unreachable', async () => {
    let call = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        call += 1;
        if (call === 1) throw new TypeError('Failed to fetch');
        return new Response(token, { status: 200 });
      }),
    );

    const result = await requestTimestamp({
      hash,
      expectedSha256Hex: ABC_SHA256,
      origin: 'https://www.certified-handmade.com',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.endpoint).toBe('https://rfc3161.ai.moda');
  });

  it('rejects a token that stamps a different hash', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(token, { status: 200 })));

    const result = await requestTimestamp({
      hash,
      expectedSha256Hex: 'f'.repeat(64),
      origin: 'https://www.certified-handmade.com',
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.attempts.some((a) => a.error === 'imprint mismatch')).toBe(true);
  });

  it('never throws when every endpoint fails, and explains why', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );

    const result = await requestTimestamp({
      hash,
      expectedSha256Hex: ABC_SHA256,
      origin: 'https://www.certified-handmade.com',
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toMatch(/CLI|unavailable/i);
    expect(result.attempts.length).toBeGreaterThan(0);
  });
});
