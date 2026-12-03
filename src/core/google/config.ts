export const DEFAULT_GOOGLE_CLIENT_ID =
  '948913138881-4k5avda66dnimie2lou6erofuo9d9gmm.apps.googleusercontent.com';

export const PRODUCTION_ORIGIN = 'https://www.certified-handmade.com';
export const PRODUCTION_HOST = 'www.certified-handmade.com';
export const PRODUCTION_APEX_HOST = 'certified-handmade.com';

/**
 * True when the origin is the bare apex of the production domain.
 * Apex is a 301-only redirect target: it must never run the app, because Google
 * Identity Services sends `window.location.origin` verbatim and the apex is not
 * (and must not be) a registered Authorized JavaScript Origin.
 */
export function isApexProductionOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'https:' && parsed.hostname === PRODUCTION_APEX_HOST;
  } catch {
    return false;
  }
}

/**
 * Returns the canonical HTTPS URL to replace the current document with when the
 * page is being served on the apex (a stale service worker can bypass the 301).
 * Returns null for every other origin, including localhost, preview deployments
 * and self-hosted installations.
 */
export function buildCanonicalRedirectUrl(href: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(href);
  } catch {
    return null;
  }
  if (!isApexProductionOrigin(parsed.origin)) {
    return null;
  }
  return `${PRODUCTION_ORIGIN}${parsed.pathname}${parsed.search}${parsed.hash}`;
}

export const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
export const GOOGLE_DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
/** @deprecated Legacy visible My Drive scope; retained as constant only for disclosure references. */
export const GOOGLE_DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const GOOGLE_DRIVE_SYNC_SCOPE = GOOGLE_DRIVE_APPDATA_SCOPE;
export const GOOGLE_DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
export const GOOGLE_DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export interface GoogleEnvironmentSupport {
  supported: boolean;
  reason:
    | 'ok'
    | 'no-window'
    | 'missing-client-id'
    | 'apex-origin'
    | 'insecure-origin'
    | 'custom-origin-client-id-required';
  clientId: string;
  origin: string;
  message: string;
}

export function getGoogleClientId(overrideClientId?: string): string {
  if (overrideClientId && overrideClientId.trim()) {
    return overrideClientId.trim();
  }
  const envClientId =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_GOOGLE_CLIENT_ID === 'string'
      ? import.meta.env.VITE_GOOGLE_CLIENT_ID.trim()
      : '';
  return envClientId || DEFAULT_GOOGLE_CLIENT_ID;
}

export function checkGoogleDriveEnvironmentSupport(params?: {
  origin?: string;
  clientId?: string;
}): GoogleEnvironmentSupport {
  const clientId = getGoogleClientId(params?.clientId);
  const origin =
    params?.origin ??
    (typeof window !== 'undefined' && window.location ? window.location.origin : '');

  if (!origin) {
    return {
      supported: false,
      reason: 'no-window',
      clientId,
      origin: '',
      message: 'Browser window context is required for Google OAuth sign-in.',
    };
  }

  if (!clientId) {
    return {
      supported: false,
      reason: 'missing-client-id',
      clientId: '',
      origin,
      message: 'VITE_GOOGLE_CLIENT_ID is not configured for this build.',
    };
  }

  if (isApexProductionOrigin(origin)) {
    return {
      supported: false,
      reason: 'apex-origin',
      clientId,
      origin,
      message:
        'This page is running on https://certified-handmade.com, which is not a registered OAuth origin, so Google blocks sign-in with origin_mismatch. Reload at https://www.certified-handmade.com.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return {
      supported: false,
      reason: 'insecure-origin',
      clientId,
      origin,
      message: 'Current page origin is not a valid HTTP/HTTPS origin for Google Identity Services.',
    };
  }

  const isLocalDev =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');

  if (parsed.protocol !== 'https:' && !isLocalDev) {
    return {
      supported: false,
      reason: 'insecure-origin',
      clientId,
      origin,
      message: 'Google OAuth requires an HTTPS origin (e.g. https://www.certified-handmade.com).',
    };
  }

  // The official production Client ID is only authorized for the official
  // origin. Self-hosted deployments must register their own HTTPS origin and
  // build with their own public Client ID; never assume the official one works.
  const isOfficialOrigin =
    parsed.protocol === 'https:' && parsed.hostname === PRODUCTION_HOST;
  // Loopback remains a local-development origin (http://localhost / 127.0.0.1),
  // not an arbitrary self-hosted domain. Custom HTTPS domains must bring their
  // own authorized Client ID.
  if (!isOfficialOrigin && !isLocalDev && clientId === DEFAULT_GOOGLE_CLIENT_ID) {
    return {
      supported: false,
      reason: 'custom-origin-client-id-required',
      clientId,
      origin,
      message:
        'Google Drive sync is optional and requires your own public OAuth Client ID for this origin. Rebuild with --google-client-id <id>.apps.googleusercontent.com and register this HTTPS origin in your Google Cloud project. Local app, signing and verification keep working without it.',
    };
  }

  return {
    supported: true,
    reason: 'ok',
    clientId,
    origin,
    message: 'Google Drive appDataFolder sync is supported in this environment.',
  };
}
