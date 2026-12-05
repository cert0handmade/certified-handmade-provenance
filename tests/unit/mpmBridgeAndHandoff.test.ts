import { describe, expect, it } from 'vitest';
import {
  ALLOWED_MPM_ORIGINS,
  MPM_DOMAIN_PREFIX,
  validateIncomingMpmSignRequest,
} from '../../src/core/mpmSignBridge';
import { evaluateMpmHandoff } from '../../src/core/mpmHandoff';

function toBase64Url(str: string): string {
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

describe('Core MPM Sign Bridge Validator', () => {
  const validPayload = {
    type: 'CHM_SIGN_REQUEST',
    contractVersion: '1.0.0',
    requestId: 'req-abc-123',
    domainPrefix: MPM_DOMAIN_PREFIX,
    payloadSha256Hex: 'a'.repeat(64),
    signingBytesBase64Url: toBase64Url(`${MPM_DOMAIN_PREFIX}{"project":"demo"}`),
    displaySummary: {
      projectTitle: 'demo.glb',
      assetCount: 1,
      mediaTypes: ['3d'],
      rootAssetSha256Short: 'aaaaaaaa',
    },
  };

  it('accepts valid MPM sign requests from the official MPM origin', () => {
    const res = validateIncomingMpmSignRequest(ALLOWED_MPM_ORIGINS[0], validPayload);
    expect(res).not.toBeNull();
    expect(res?.request.requestId).toBe('req-abc-123');
  });

  it('rejects untrusted origins and cross-protocol signing payloads', () => {
    expect(
      validateIncomingMpmSignRequest('https://evil.example.com', validPayload),
    ).toBeNull();

    // Missing MPM domain prefix inside signingBytes (cross-protocol attack attempt)
    const forged = {
      ...validPayload,
      signingBytesBase64Url: toBase64Url('CHM-CORE-V3\0{"forged":true}'),
    };
    expect(
      validateIncomingMpmSignRequest(ALLOWED_MPM_ORIGINS[0], forged),
    ).toBeNull();
  });
});

describe('Core Smart Drop Fallback (MPM Handoff)', () => {
  it('keeps native illustration formats inside Core', () => {
    expect(evaluateMpmHandoff('artwork.png', 'image/png').shouldSuggestMpm).toBe(false);
    expect(evaluateMpmHandoff('layers.psd').shouldSuggestMpm).toBe(false);
    expect(evaluateMpmHandoff('draft.clip').shouldSuggestMpm).toBe(false);
  });

  it('gently suggests MPM with the right scene for 3D, Video, Audio, and GIF', () => {
    const res3d = evaluateMpmHandoff('character.glb');
    expect(res3d.shouldSuggestMpm).toBe(true);
    expect(res3d.scene).toBe('3d');
    expect(res3d.targetUrl).toContain('?scene=3d');

    expect(evaluateMpmHandoff('clip.mp4', 'video/mp4').scene).toBe('video');
    expect(evaluateMpmHandoff('bgm.wav', 'audio/wav').scene).toBe('audio');
    expect(evaluateMpmHandoff('loop.gif', 'image/gif').scene).toBe('gif');
  });
});
