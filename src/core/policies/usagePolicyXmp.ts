/**
 * Interoperability exporters for the signed usage policy.
 *
 * These helpers only *describe* the creator's declaration in documented
 * metadata vocabularies. They do not embed anything into image files and they
 * do not enforce the policy.
 *
 * References:
 * - PLUS / IPTC "Data Mining" XMP property `plus:DataMining`
 *   https://ns.useplus.org/LDF/ldf-XMPSpecification
 * - IPTC Photo Metadata Standard (Data Mining field, PLUS DMI vocabulary)
 *   https://www.iptc.org/std/photometadata/documentation/userguide/
 * - CAWG "Training and Data Mining" assertion 1.1 (`cawg.training-mining`)
 *   https://cawg.io/training-and-data-mining/1.1/
 */

import {
  USAGE_POLICY_FIELDS,
  describeUsagePolicy,
  isUsagePolicyUnspecified,
} from './usagePolicy';
import type { UsagePolicy } from './usagePolicy';

export const PLUS_NAMESPACE = 'http://ns.useplus.org/ldf/xmp/1.0/';
export const PLUS_DMI_VOCAB = 'http://ns.useplus.org/ldf/vocab/';

export const PLUS_DMI = {
  unspecified: `${PLUS_DMI_VOCAB}DMI-UNSPECIFIED`,
  allowed: `${PLUS_DMI_VOCAB}DMI-ALLOWED`,
  prohibited: `${PLUS_DMI_VOCAB}DMI-PROHIBITED`,
  prohibitedAiMlTraining: `${PLUS_DMI_VOCAB}DMI-PROHIBITED-AIMLTRAINING`,
  prohibitedGenerativeAiTraining: `${PLUS_DMI_VOCAB}DMI-PROHIBITED-GENAIMLTRAINING`,
  prohibitedExceptSearchEngineIndexing: `${PLUS_DMI_VOCAB}DMI-PROHIBITED-EXCEPTSEARCHENGINEINDEXING`,
} as const;

export interface IptcDataMiningMapping {
  uri: string;
  /** Short official meaning, for UI display. */
  meaning: string;
  /**
   * True when the mapping is lossy or only covers part of the signed policy.
   * The signed manifest remains the authoritative declaration.
   */
  partial: boolean;
}

/**
 * Maps the signed policy onto the single IPTC/PLUS Data Mining value.
 * Returns `null` when no single documented term accurately describes a mixed
 * policy. Omitting the property is safer than publishing a misleading one.
 */
export function mapUsagePolicyToIptcDataMining(policy: UsagePolicy): IptcDataMiningMapping | null {
  if (isUsagePolicyUnspecified(policy)) return null;

  const miningFields = [
    policy.aiTraining,
    policy.generativeAiTraining,
    policy.datasetInclusion,
    policy.automatedBulkCollection,
  ] as const;
  const allMiningProhibited = miningFields.every((value) => value === 'prohibited');
  const aiProhibited = policy.aiTraining === 'prohibited' && policy.generativeAiTraining === 'prohibited';

  if (allMiningProhibited) {
    if (policy.searchIndexing === 'allowed') {
      return {
        uri: PLUS_DMI.prohibitedExceptSearchEngineIndexing,
        meaning: 'Prohibited except for search engine indexing',
        partial: policy.commercialUse !== 'prohibited' || policy.redistribution !== 'prohibited',
      };
    }
    return {
      uri: PLUS_DMI.prohibited,
      meaning: 'Prohibited',
      partial: false,
    };
  }

  if (aiProhibited) {
    return {
      uri: PLUS_DMI.prohibitedAiMlTraining,
      meaning: 'Prohibited for AI/ML training',
      partial: policy.datasetInclusion !== 'prohibited' || policy.automatedBulkCollection !== 'prohibited',
    };
  }

  if (policy.generativeAiTraining === 'prohibited') {
    return {
      uri: PLUS_DMI.prohibitedGenerativeAiTraining,
      meaning: 'Prohibited for generative AI/ML training',
      partial: true,
    };
  }

  if (USAGE_POLICY_FIELDS.every((field) => policy[field] === 'allowed')) {
    return { uri: PLUS_DMI.allowed, meaning: 'Allowed', partial: false };
  }

  return null;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeXmlText(value: string, maxChars: number): string {
  // Drop C0 controls other than tab/LF/CR and bound the size. Iterating code
  // points avoids a control-character regex while still stripping U+0000..1F.
  let cleaned = '';
  for (const char of value) {
    const code = char.codePointAt(0)!;
    const allowedControl = code === 0x09 || code === 0x0a || code === 0x0d;
    if ((code < 0x20 && !allowedControl) || code === 0x7f) continue;
    cleaned += char;
    if (cleaned.length >= maxChars) break;
  }
  return escapeXml(cleaned);
}

export interface XmpExportOptions {
  creator?: string;
  title?: string;
  /** Public verification URL shown as the rights web statement. */
  webStatement?: string;
  locale?: 'en' | 'ja';
}

/**
 * Builds a complete, deterministic XMP packet (UTF-8, no timestamps) that can
 * be attached to a sidecar file or exported by a creator's own tooling.
 */
export function buildUsagePolicyXmp(policy: UsagePolicy, options: XmpExportOptions = {}): string {
  const locale = options.locale ?? 'en';
  const mapping = mapUsagePolicyToIptcDataMining(policy);
  const rights = describeUsagePolicy(policy, locale);
  const descriptionParts: string[] = [];
  if (options.title) {
    descriptionParts.push(`<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${sanitizeXmlText(options.title, 200)}</rdf:li></rdf:Alt></dc:title>`);
  }
  if (options.creator) {
    descriptionParts.push(`<dc:creator><rdf:Seq><rdf:li>${sanitizeXmlText(options.creator, 200)}</rdf:li></rdf:Seq></dc:creator>`);
  }
  descriptionParts.push(
    `<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${sanitizeXmlText(rights, 1000)}</rdf:li></rdf:Alt></dc:rights>`,
  );
  if (mapping) {
    descriptionParts.push(`<plus:DataMining>${escapeXml(mapping.uri)}</plus:DataMining>`);
  }
  if (options.webStatement) {
    descriptionParts.push(
      `<xmpRights:WebStatement>${sanitizeXmlText(options.webStatement, 500)}</xmpRights:WebStatement>`,
    );
    descriptionParts.push('<xmpRights:Marked>True</xmpRights:Marked>');
  }

  return [
    '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Certified Handmade Usage Policy Export">',
    ' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    '  <rdf:Description rdf:about=""',
    '    xmlns:dc="http://purl.org/dc/elements/1.1/"',
    `    xmlns:plus="${PLUS_NAMESPACE}"`,
    '    xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/">',
    ...descriptionParts.map((line) => `   ${line}`),
    '  </rdf:Description>',
    ' </rdf:RDF>',
    '</x:xmpmeta>',
    '<?xpacket end="w"?>',
    '',
  ].join('\n');
}

export interface CawgTrainingMiningAssertion {
  label: 'cawg.training-mining';
  data: {
    entries: Record<string, { use: 'allowed' | 'notAllowed' }>;
  };
}

/**
 * Builds the CAWG 1.1 `cawg.training-mining` assertion body. `unspecified`
 * entries are omitted because CAWG has no "unspecified" value.
 *
 * `cawg.ai_inference` is intentionally not emitted: the signed policy has no
 * inference field, and inferring it from training permissions would be wrong.
 */
export function buildCawgTrainingMiningAssertion(
  policy: UsagePolicy,
): CawgTrainingMiningAssertion | null {
  const entries: CawgTrainingMiningAssertion['data']['entries'] = {};
  const put = (label: string, decision: UsagePolicy['aiTraining']) => {
    if (decision === 'unspecified') return;
    entries[label] = { use: decision === 'allowed' ? 'allowed' : 'notAllowed' };
  };
  put('cawg.ai_training', policy.aiTraining);
  put('cawg.ai_generative_training', policy.generativeAiTraining);
  put('cawg.data_mining', policy.datasetInclusion);
  if (Object.keys(entries).length === 0) return null;
  return { label: 'cawg.training-mining', data: { entries } };
}

export interface PolicyExportBundle {
  policy: UsagePolicy;
  iptcDataMining: IptcDataMiningMapping | null;
  cawg: CawgTrainingMiningAssertion | null;
  xmp: string;
  disclaimer: string;
}

export function buildPolicyExportBundle(
  policy: UsagePolicy,
  options: XmpExportOptions = {},
): PolicyExportBundle {
  return {
    policy,
    iptcDataMining: mapUsagePolicyToIptcDataMining(policy),
    cawg: buildCawgTrainingMiningAssertion(policy),
    xmp: buildUsagePolicyXmp(policy, options),
    disclaimer:
      'These declarations communicate creator permissions. They cannot technically enforce them against non-compliant crawlers or tools.',
  };
}
