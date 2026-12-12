/**
 * Free RFC 3161 TSA endpoints, ordered by preference.
 *
 * `transport` explains *how* a browser can reach each one:
 * - `browser`      : the endpoint returns CORS headers, so `fetch()` works from the app.
 * - `same-origin`  : reachable only through our own `/api/tsa` Pages Function.
 * - `cli`          : http-only or otherwise unreachable from a https page; use `npm run tsa`.
 *
 * Nothing here is a "relay we run": the browser talks to a public TSA that
 * already sends the required headers, so the feature costs nothing to operate.
 */

export type TsaTransport = 'browser' | 'same-origin' | 'cli';

export interface TsaEndpoint {
  id: string;
  name: string;
  url: string;
  transport: TsaTransport;
  /** Short, user-facing description of the trust anchor. */
  trust: 'digicert' | 'sectigo' | 'open-tsa' | 'other';
  note?: string;
}

/** Endpoints the browser may call directly (CORS verified). */
export const BROWSER_TSA_ENDPOINTS: readonly TsaEndpoint[] = [
  {
    id: 'aimoda',
    name: 'ai.moda (DigiCert chain)',
    url: 'https://rfc3161.ai.moda',
    transport: 'browser',
    trust: 'digicert',
    note: 'CORS-enabled gateway to the DigiCert SHA256 timestamp authority.',
  },
];

/** Same-origin endpoint served by `functions/api/tsa.ts` when deployed. */
export const SAME_ORIGIN_TSA_PATH = '/api/tsa';

/** Endpoints documented for the CLI / self-hosted relay. */
export const CLI_TSA_ENDPOINTS: readonly TsaEndpoint[] = [
  {
    id: 'sectigo',
    name: 'Sectigo',
    url: 'https://timestamp.sectigo.com',
    transport: 'cli',
    trust: 'sectigo',
  },
  {
    id: 'digicert',
    name: 'DigiCert',
    url: 'http://timestamp.digicert.com',
    transport: 'cli',
    trust: 'digicert',
    note: 'http only: not callable from a https page.',
  },
  {
    id: 'open-tsa',
    name: 'Open TSA',
    url: 'https://tsr.open-tsa.eu',
    transport: 'cli',
    trust: 'open-tsa',
    note: 'Root CA is not in most trust stores; ship the chain for verification.',
  },
];

export const ALL_TSA_ENDPOINTS: readonly TsaEndpoint[] = [
  ...BROWSER_TSA_ENDPOINTS,
  ...CLI_TSA_ENDPOINTS,
];

/**
 * Ordered targets for an in-browser timestamp request.
 *
 * The same-origin Pages Function comes first: it needs no third party and no
 * CORS. Public CORS-enabled gateways are the fallback so self-hosters who do
 * not deploy `functions/api/tsa.ts` still get Lv3.
 */
export function browserTsaTargets(origin?: string): string[] {
  const targets: string[] = [];
  const base = origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  if (base && base !== 'null' && !base.startsWith('file:')) {
    targets.push(`${base.replace(/\/$/, '')}${SAME_ORIGIN_TSA_PATH}`);
  }
  targets.push(...BROWSER_TSA_ENDPOINTS.map((e) => e.url));
  return targets;
}
