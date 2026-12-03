import type { ArtworkIntegrityStatus, SignatureStatus } from '../manifest/types';

const SNS_STRIPPED_PATTERNS = [
  /no readable certified handmade qr/i,
  /no readable.*qr code/i,
  /does not contain a signed qr/i,
  /not contain.*metadata/i,
  /social[- ]media/i,
];

const NON_RECOVERABLE_PATTERNS = [
  /safety/i,
  /prohibited/i,
  /unsafe/i,
  /file exceeds/i,
  /unsupported.*(format|file)/i,
];

/**
 * Identifies the failure mode that social platforms create: the uploaded file
 * has no readable CHM QR/metadata. This is deliberately message-driven because
 * the verifier throws before it can return a structured result.
 */
export function isSnsStrippedVerificationFailure(
  message: string | null | undefined,
): boolean {
  if (!message) return false;
  if (NON_RECOVERABLE_PATTERNS.some((pattern) => pattern.test(message))) return false;
  return SNS_STRIPPED_PATTERNS.some((pattern) => pattern.test(message));
}

/**
 * True when the actionable SNS recovery card should replace generic crypto
 * errors in Simple Mode. A valid signature with a different pixel hash also
 * counts: the artwork is genuine but the uploaded copy was recompressed.
 */
export function shouldOfferSnsRecovery(params: {
  isSimpleMode: boolean;
  failureMessage?: string | null;
  signatureStatus?: SignatureStatus | null;
  integrityStatus?: ArtworkIntegrityStatus | null;
}): boolean {
  const { isSimpleMode, failureMessage, signatureStatus, integrityStatus } = params;
  if (!isSimpleMode) return false;
  if (signatureStatus === 'valid' && integrityStatus === 'mismatched') return true;
  return isSnsStrippedVerificationFailure(failureMessage);
}
