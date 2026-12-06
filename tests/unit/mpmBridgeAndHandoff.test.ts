import { describe, expect, it } from 'vitest';
import {
  ALLOWED_MPM_ORIGINS,
  MPM_DOMAIN_PREFIX,
  validateIncomingMpmSignRequest,
} from '../../src/core/mpmSignBridge';
import {
  evaluateMpmHandoff,
  verifyProjectFileMagicBytes,
} from '../../src/core/mpmHandoff';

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
      projectTitle: 'demo.blend',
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

    const forged = {
      ...validPayload,
      signingBytesBase64Url: toBase64Url('CHM-CORE-V3\0{"forged":true}'),
    };
    expect(
      validateIncomingMpmSignRequest(ALLOWED_MPM_ORIGINS[0], forged),
    ).toBeNull();
  });
});

describe('Core Smart Drop & Handmade Project-File Gate', () => {
  it('keeps native illustration project formats inside Core', () => {
    expect(evaluateMpmHandoff('layers.psd').shouldSuggestMpm).toBe(false);
    expect(evaluateMpmHandoff('layers.psd').rejectedAsPublicFormat).toBe(false);
    expect(evaluateMpmHandoff('draft.clip').shouldSuggestMpm).toBe(false);
  });

  it('strictly rejects exported public formats (.gif, .mp3, .mp4, .glb)', () => {
    for (const name of ['loop.gif', 'song.mp3', 'bgm.wav', 'clip.mp4', 'tree.glb', 'mesh.obj']) {
      const res = evaluateMpmHandoff(name);
      expect(res.rejectedAsPublicFormat).toBe(true);
      expect(res.shouldSuggestMpm).toBe(false);
      expect(res.bodyJa).toContain('手作りの証明');
    }
  });

  it('accepts major creator authoring project files across all multimedia scenes', () => {
    expect(evaluateMpmHandoff('character.blend').scene).toBe('3d');
    expect(evaluateMpmHandoff('avatar.vroid').scene).toBe('3d');
    expect(evaluateMpmHandoff('voxel.bbmodel').scene).toBe('3d');
    expect(evaluateMpmHandoff('edit.prproj').scene).toBe('video');
    expect(evaluateMpmHandoff('movie.ymmp').scene).toBe('video');
    expect(evaluateMpmHandoff('track.flp').scene).toBe('audio');
    expect(evaluateMpmHandoff('vocal.svp').scene).toBe('audio');
    expect(evaluateMpmHandoff('sprite.aseprite').scene).toBe('gif');
    expect(evaluateMpmHandoff('rig.cmo3').scene).toBe('gif');
  });

  it('blocks naive extension spoofing via magic-byte inspection', () => {
    const enc = new TextEncoder();
    expect(verifyProjectFileMagicBytes('model.blend', enc.encode('BLENDER-v305')).ok).toBe(true);
    const fakeMp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    expect(verifyProjectFileMagicBytes('fake.blend', fakeMp4).ok).toBe(false);
    expect(verifyProjectFileMagicBytes('fake.vroid', enc.encode('glTF\x02\x00\x00\x00')).ok).toBe(false);
  });
});
