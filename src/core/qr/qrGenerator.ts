import QRCode from 'qrcode';
import { ONLINE_PROOF_BASE } from '../nostr/onlineProof';

export type QrErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';

export interface QrMatrix {
  size: number;
  version: number;
  errorCorrectionLevel: QrErrorCorrectionLevel;
  data: Uint8Array; // 1 for dark module, 0 for light module
}

export function generateQrMatrix(
  text: string,
  errorCorrectionLevel: QrErrorCorrectionLevel = 'M',
  byteMode = false,
): QrMatrix {
  if (!text || text.length === 0) {
    throw new Error('QR payload text must be non-empty');
  }
  const numericPrefix = `${ONLINE_PROOF_BASE}#`;
  const suffix = text.startsWith(numericPrefix) ? text.slice(numericPrefix.length) : '';
  const encoder = new TextEncoder();
  const segments = /^2[0-9]{39}$/.test(suffix)
    ? [
        { data: encoder.encode(numericPrefix), mode: 'byte' as const },
        { data: suffix, mode: 'numeric' as const },
      ]
    : [{ data: encoder.encode(text), mode: 'byte' as const }];
  const qr = QRCode.create(byteMode ? segments : text, {
    errorCorrectionLevel,
  });
  return {
    size: qr.modules.size,
    version: qr.version,
    errorCorrectionLevel,
    data: new Uint8Array(qr.modules.data),
  };
}
