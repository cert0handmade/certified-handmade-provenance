/**
 * Formspree integration for the footer contact form.
 *
 * The public endpoint is intentionally hard-coded: it is a publishable form ID
 * (the same value that would appear in a plain HTML `action`), not a secret.
 * Submissions use the AJAX protocol (`multipart/form-data` + `Accept:
 * application/json`) because the site's CSP sets `form-action 'self'`, which
 * blocks a native cross-origin form POST.
 */
export const CONTACT_FORM_ENDPOINT = 'https://formspree.io/f/xvkajjzz';

export const CONTACT_TOPIC_VALUES = [
  'bug',
  'feature',
  'license',
  'artwork',
  'press',
  'other',
] as const;

export type ContactTopic = (typeof CONTACT_TOPIC_VALUES)[number];

export interface ContactSubmissionMeta {
  /** Email subject line shown in the Formspree notification. */
  subject: string;
  /** Current UI locale, included for context when replying. */
  locale: string;
  /** Path of the page the dialog was opened from (never includes the hash). */
  page: string;
}

export type ContactErrorCode =
  | 'aborted'
  | 'network'
  | 'timeout'
  | 'rate_limited'
  | 'validation'
  | 'server';

export class ContactSubmitError extends Error {
  readonly code: ContactErrorCode;
  readonly status?: number;
  readonly field?: string;

  constructor(code: ContactErrorCode, details: { status?: number; field?: string } = {}) {
    super(code);
    this.name = 'ContactSubmitError';
    this.code = code;
    this.status = details.status;
    this.field = details.field;
  }
}

const REQUEST_TIMEOUT_MS = 20_000;

interface FormspreeErrorBody {
  errors?: Array<{ field?: string; message?: string }>;
  error?: string;
  ok?: boolean;
}

function firstFieldError(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const errors = (payload as FormspreeErrorBody).errors;
  if (!Array.isArray(errors)) return undefined;
  return errors.find((entry) => typeof entry?.field === 'string' && entry.field.length > 0)?.field;
}

/**
 * POST the form to Formspree and normalise the many failure modes into a
 * small, UI-friendly error code. Resolves only on an accepted submission.
 */
export async function submitContactForm(
  form: HTMLFormElement,
  meta: ContactSubmissionMeta,
  options: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<void> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const body = new FormData(form);
  for (const key of ['name', 'email', 'reference', 'message']) {
    const value = body.get(key);
    if (typeof value === 'string') body.set(key, value.trim());
  }
  body.set('subject', meta.subject);
  body.set('locale', meta.locale);
  body.set('page', meta.page);

  const externalSignal = options.signal;
  if (externalSignal?.aborted) throw new ContactSubmitError('aborted');

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const abortFromCaller = () => controller.abort();
  externalSignal?.addEventListener('abort', abortFromCaller, { once: true });

  try {
    let response: Response;
    try {
      response = await fetchImpl(CONTACT_FORM_ENDPOINT, {
        method: 'POST',
        body,
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        signal: controller.signal,
      });
    } catch {
      if (externalSignal?.aborted) throw new ContactSubmitError('aborted');
      if (controller.signal.aborted) throw new ContactSubmitError('timeout');
      throw new ContactSubmitError('network');
    }

    const contentType = response.headers.get('content-type') ?? '';
    const payload: unknown = contentType.includes('application/json')
      ? await response.json().catch(() => null)
      : null;

    if (response.ok) {
      const bodyOk = payload && typeof payload === 'object' ? (payload as FormspreeErrorBody).ok : undefined;
      if (bodyOk === false) {
        throw new ContactSubmitError('validation', {
          status: response.status,
          field: firstFieldError(payload),
        });
      }
      return;
    }

    if (response.status === 429) {
      throw new ContactSubmitError('rate_limited', { status: response.status });
    }
    if (response.status === 400 || response.status === 422) {
      throw new ContactSubmitError('validation', {
        status: response.status,
        field: firstFieldError(payload),
      });
    }
    throw new ContactSubmitError('server', { status: response.status });
  } finally {
    globalThis.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', abortFromCaller);
  }
}
