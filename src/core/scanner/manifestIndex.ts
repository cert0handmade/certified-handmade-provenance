import { base64UrlEncode } from '../crypto/sha256';
import { decodeSignedProofEnvelope } from '../manifest/cborCodec';
import { extractProofBytesFromInput } from '../manifest/proofUrl';
import { parseOnlineProofUrl } from '../nostr/onlineProof';
import { validateUsagePolicy } from '../policies/usagePolicy';
import type { UsagePolicy } from '../policies/usagePolicy';
import type { LocalManifestEntry } from './types';

export const MAX_MANIFEST_BUNDLE_BYTES = 2 * 1024 * 1024;
export const MAX_MANIFEST_ENTRIES = 500;

const HEX_32 = /^[0-9a-fA-F]{64}$/;
const HEX_16 = /^[0-9a-fA-F]{16}$/;
const HEX_ID = /^(?:[0-9a-fA-F]{32}|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
const BASE64URL = /^[A-Za-z0-9_-]{40,1024}$/;
const MAX_PROOF_INPUT_CHARS = 4096;
const MAX_LABEL_CHARS = 200;

function asString(value: unknown, field: string, max: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new Error(`${field} must be a string`);
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > max) throw new Error(`${field} exceeds ${max} characters`);
  return trimmed;
}

function asHex(
  value: unknown,
  field: string,
  pattern: RegExp,
): string | undefined {
  const text = asString(value, field, 256);
  if (text === undefined) return undefined;
  if (!pattern.test(text)) throw new Error(`${field} is not a valid hex digest`);
  return text.toLowerCase();
}

/**
 * Strictly validates a local manifest bundle. JSON is never executed, and all
 * fields, sizes, and entry counts are bounded before any cryptographic work.
 */
export function parseManifestBundle(jsonText: string, sourceName = 'manifests.json'): LocalManifestEntry[] {
  if (typeof jsonText !== 'string' || jsonText.length === 0) {
    throw new Error('Manifest bundle is empty');
  }
  if (jsonText.length > MAX_MANIFEST_BUNDLE_BYTES) {
    throw new Error('Manifest bundle exceeds the 2 MB limit');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Manifest bundle is not valid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Manifest bundle must be a JSON object');
  }
  const record = parsed as Record<string, unknown>;
  const rawEntries = Array.isArray(record.entries)
    ? record.entries
    : Array.isArray(record.manifests)
      ? record.manifests
      : null;
  if (!rawEntries) throw new Error('Manifest bundle must contain an entries array');
  if (rawEntries.length === 0) return [];
  if (rawEntries.length > MAX_MANIFEST_ENTRIES) {
    throw new Error(`Manifest bundle exceeds ${MAX_MANIFEST_ENTRIES} entries`);
  }
  const entries: LocalManifestEntry[] = [];
  rawEntries.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(`entries[${index}] must be an object`);
    }
    const entry = raw as Record<string, unknown>;
    const proofInput = asString(entry.proof ?? entry.proofInput, `entries[${index}].proof`, MAX_PROOF_INPUT_CHARS);
    const sha256Hex = asHex(entry.sha256Hex, `entries[${index}].sha256Hex`, HEX_32);
    const dHashHex = asHex(entry.dHashHex, `entries[${index}].dHashHex`, HEX_16);
    const pHashHex = asHex(entry.pHashHex, `entries[${index}].pHashHex`, HEX_16);
    const artworkIdHex = asHex(entry.artworkIdHex, `entries[${index}].artworkIdHex`, HEX_ID)?.replace(/-/g, '');
    const label = asString(entry.label, `entries[${index}].label`, MAX_LABEL_CHARS);
    let usagePolicy: UsagePolicy | undefined;
    if (entry.usagePolicy !== undefined) {
      const validation = validateUsagePolicy(entry.usagePolicy);
      if (!validation.valid || !validation.policy) {
        throw new Error(`entries[${index}].usagePolicy is invalid: ${validation.errors.join('; ')}`);
      }
      usagePolicy = validation.policy;
    }
    if (!proofInput && !sha256Hex && !dHashHex && !pHashHex && !artworkIdHex) {
      throw new Error(`entries[${index}] has no proof, hash, or artwork id`);
    }
    const derived = proofInput ? deriveFromProofInput(proofInput) : null;
    // A bundle entry may carry both a proof and hand-written fields. Anything
    // inside the proof bytes is the only candidate for a *signed* claim, so it
    // must win: unsigned JSON must never override the signed artwork hash,
    // artwork id, or usage policy (invariant I12).
    const signed = derived ? 'signed-proof' : null;
    if (signed && sha256Hex && derived?.sha256Hex && sha256Hex !== derived.sha256Hex) {
      throw new Error(`entries[${index}].sha256Hex contradicts the attached signed proof`);
    }
    if (signed && artworkIdHex && derived?.artworkIdHex && artworkIdHex !== derived.artworkIdHex) {
      throw new Error(`entries[${index}].artworkIdHex contradicts the attached signed proof`);
    }
    entries.push({
      id: `local-${index + 1}`,
      label: label ?? derived?.label ?? sourceName,
      proofInput,
      sha256Hex: derived?.sha256Hex ?? sha256Hex,
      artworkIdHex: derived?.artworkIdHex ?? artworkIdHex,
      dHashHex,
      pHashHex,
      authorName: derived?.authorName,
      artworkTitle: derived?.artworkTitle,
      usagePolicy: derived?.usagePolicy ?? usagePolicy,
      onlineProofKeyHex: derived?.onlineProofKeyHex,
      publicKeyBase64Url: derived?.publicKeyBase64Url,
      source: proofInput ? 'proof' : 'reference-image',
    });
  });
  return entries;
}

function deriveFromProofInput(proofInput: string): {
  sha256Hex?: string;
  artworkIdHex?: string;
  authorName?: string;
  artworkTitle?: string;
  usagePolicy?: UsagePolicy;
  onlineProofKeyHex?: string;
  publicKeyBase64Url?: string;
  label?: string;
} | null {
  const trimmed = proofInput.trim();
  const onlineKey = parseOnlineProofUrl(trimmed);
  if (onlineKey) {
    return { onlineProofKeyHex: hexOf(onlineKey), label: 'Online proof link' };
  }
  try {
    const proofBytes = extractProofBytesFromInput(trimmed);
    const decoded = decodeSignedProofEnvelope(proofBytes);
    const manifest = decoded.manifest;
    return {
      sha256Hex: hexOf(manifest.sha256),
      artworkIdHex: manifest.artworkIdHex.replace(/-/g, ''),
      authorName: manifest.authorName,
      artworkTitle: manifest.artworkTitle,
      usagePolicy: manifest.usagePolicy,
      publicKeyBase64Url: base64UrlEncode(manifest.publicKey),
      label: manifest.artworkTitle || manifest.authorName || 'Signed proof',
    };
  } catch {
    // A malformed proof entry is kept only if it also has hashes; otherwise the
    // caller will report it. Signature verification will surface the reason.
    return null;
  }
}

function hexOf(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function buildManifestEntryFromProof(proofInput: string, label?: string): LocalManifestEntry {
  const derived = deriveFromProofInput(proofInput);
  if (!derived) throw new Error('Could not decode this proof');
  return {
    id: `proof-${(derived.sha256Hex ?? derived.artworkIdHex ?? 'unknown').slice(0, 12)}`,
    label: label ?? derived.label,
    proofInput,
    sha256Hex: derived.sha256Hex,
    artworkIdHex: derived.artworkIdHex,
    authorName: derived.authorName,
    artworkTitle: derived.artworkTitle,
    usagePolicy: derived.usagePolicy,
    onlineProofKeyHex: derived.onlineProofKeyHex,
    publicKeyBase64Url: derived.publicKeyBase64Url,
    source: 'proof',
  };
}

export function parseManifestFile(jsonText: string, sourceName: string): LocalManifestEntry[] {
  const trimmed = jsonText.trim();
  if (!trimmed) throw new Error('Manifest file is empty');
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed.format === 'certified-handmade-proof-bundle' ||
        typeof parsed.proofBase64Url === 'string')
    ) {
      return [buildManifestEntryFromProof(trimmed, sourceName)];
    }
  } catch {
    // Fall through to the strict bundle parser for a clearer error.
  }
  return parseManifestBundle(trimmed, sourceName);
}

export function buildManifestEntryFromReference(params: {
  id: string;
  label?: string;
  sha256Hex: string;
  dHashHex: string;
  pHashHex: string;
  requiresProof?: boolean;
}): LocalManifestEntry {
  if (!HEX_32.test(params.sha256Hex) || !HEX_16.test(params.dHashHex) || !HEX_16.test(params.pHashHex)) {
    throw new Error('Reference image hashes are malformed');
  }
  return {
    id: params.id,
    label: params.label,
    sha256Hex: params.sha256Hex.toLowerCase(),
    dHashHex: params.dHashHex.toLowerCase(),
    pHashHex: params.pHashHex.toLowerCase(),
    source: 'reference-image',
  };
}

export function isValidBase64Url(value: string): boolean {
  return BASE64URL.test(value);
}
