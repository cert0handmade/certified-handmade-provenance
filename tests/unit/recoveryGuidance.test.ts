import { describe, expect, it } from 'vitest';
import {
  isSnsStrippedVerificationFailure,
  shouldOfferSnsRecovery,
} from '../../src/core/verify/recoveryGuidance';

describe('SNS-stripped verification recovery guidance', () => {
  it('recognises the verifier messages produced when social apps strip the QR', () => {
    expect(
      isSnsStrippedVerificationFailure(
        'No readable Certified Handmade QR code or Hydra Shield watermark found in this image.',
      ),
    ).toBe(true);
    expect(
      isSnsStrippedVerificationFailure(
        'No readable Certified Handmade QR code or Hydra Shield watermark/proof was found in this image.',
      ),
    ).toBe(true);
    expect(
      isSnsStrippedVerificationFailure(
        'The image does not contain a signed QR code.',
      ),
    ).toBe(true);
  });

  it('does not hijack safety, format, or unrelated errors', () => {
    expect(
      isSnsStrippedVerificationFailure(
        'Artwork safety check failed: prohibited content detected.',
      ),
    ).toBe(false);
    expect(
      isSnsStrippedVerificationFailure('Unsupported file format: image/gif'),
    ).toBe(false);
    expect(isSnsStrippedVerificationFailure('Ed25519 signature verification failed.')).toBe(false);
    expect(isSnsStrippedVerificationFailure(null)).toBe(false);
  });

  it('offers recovery for a valid signature whose pixels differ after recompression', () => {
    expect(
      shouldOfferSnsRecovery({
        isSimpleMode: true,
        signatureStatus: 'valid',
        integrityStatus: 'mismatched',
      }),
    ).toBe(true);
  });

  it('never shows the Simple recovery card in Advanced Mode or for unrelated failures', () => {
    expect(
      shouldOfferSnsRecovery({
        isSimpleMode: false,
        signatureStatus: 'valid',
        integrityStatus: 'mismatched',
      }),
    ).toBe(false);
    expect(
      shouldOfferSnsRecovery({
        isSimpleMode: true,
        failureMessage: 'Ed25519 signature verification failed.',
      }),
    ).toBe(false);
    expect(
      shouldOfferSnsRecovery({
        isSimpleMode: true,
        signatureStatus: 'invalid',
        integrityStatus: 'not-checked',
        failureMessage: 'Invalid CBOR manifest structure',
      }),
    ).toBe(false);
  });
});
