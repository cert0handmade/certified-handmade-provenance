import type { ScanResult } from './types';

export const SCAN_STATUS_LABELS: Record<ScanResult['status'], string> = {
  'verified-signature': 'Verified signature',
  'exact-match': 'Exact image match',
  'probable-visual-match': 'Probable visual match',
  'watermark-detected': 'Watermark detected',
  'manifest-unavailable': 'Manifest unavailable',
  'signature-invalid': 'Signature invalid',
  inconclusive: 'Inconclusive',
  error: 'Error',
};

/** Prevents spreadsheet formula injection without changing the displayed value. */
export function csvCell(value: unknown): string {
  if (value === undefined || value === null) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

const COLUMNS: Array<[string, (result: ScanResult) => unknown]> = [
  ['file', (r) => r.fileName],
  ['status', (r) => SCAN_STATUS_LABELS[r.status]],
  ['size_bytes', (r) => r.byteLength],
  ['width', (r) => r.width ?? ''],
  ['height', (r) => r.height ?? ''],
  ['sha256', (r) => r.sha256Hex ?? ''],
  ['dhash', (r) => r.dHashHex ?? ''],
  ['phash', (r) => r.pHashHex ?? ''],
  ['qr_detected', (r) => (r.qr.detected ? 'yes' : 'no')],
  ['qr_text', (r) => r.qr.text ?? ''],
  ['watermark_detected', (r) => (r.watermark?.detected ? 'yes' : 'no')],
  ['watermark_confidence', (r) => r.watermark?.confidence?.toFixed(3) ?? ''],
  ['signature_status', (r) => r.proof?.signatureStatus ?? ''],
  ['integrity_status', (r) => r.proof?.integrityStatus ?? ''],
  ['artwork_id', (r) => r.proof?.artworkIdHex ?? ''],
  ['author', (r) => r.proof?.authorName ?? ''],
  ['title', (r) => r.proof?.artworkTitle ?? ''],
  ['usage_policy', (r) => (r.proof?.usagePolicy ? JSON.stringify(r.proof.usagePolicy) : '')],
  ['match_kind', (r) => r.match?.kind ?? ''],
  ['match_entry', (r) => r.match?.entryLabel ?? r.match?.entryId ?? ''],
  ['match_hamming', (r) => r.match?.hammingDistance ?? ''],
  ['warnings', (r) => r.warnings.join(' | ')],
  ['errors', (r) => r.errors.join(' | ')],
];

export function resultsToCsv(results: readonly ScanResult[]): string {
  const lines = [COLUMNS.map(([header]) => csvCell(header)).join(',')];
  for (const result of results) {
    lines.push(COLUMNS.map(([, pick]) => csvCell(pick(result))).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

export function resultsToJson(results: readonly ScanResult[]): string {
  return `${JSON.stringify(
    {
      format: 'certified-handmade-scan-results',
      version: 1,
      generatedAt: new Date().toISOString(),
      disclaimer:
        'Local verification results only. Visual similarity and missing watermarks are not proof of theft. This file is not evidence of authorship.',
      results,
    },
    null,
    2,
  )}\n`;
}
