import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, RefObject } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, Loader2, Mail, Send, X } from 'lucide-react';
import {
  CONTACT_TOPIC_VALUES,
  ContactSubmitError,
  submitContactForm,
} from '../../core/contact/formspree';
import type { ContactErrorCode, ContactTopic } from '../../core/contact/formspree';
import { useAccessibleModal } from '../../hooks/useAccessibleModal';
import { useI18n } from '../../i18n/context';

interface ContactDialogProps {
  open: boolean;
  onClose: () => void;
}

interface ContactFormValues {
  name: string;
  email: string;
  topic: '' | ContactTopic;
  reference: string;
  message: string;
  consent: boolean;
}

type ContactField = 'name' | 'email' | 'topic' | 'message' | 'consent';

const EMPTY_VALUES: ContactFormValues = {
  name: '',
  email: '',
  topic: '',
  reference: '',
  message: '',
  consent: false,
};

const MESSAGE_MAX_LENGTH = 5000;
const MESSAGE_MIN_LENGTH = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const REQUIRED_FIELD_ORDER: ContactField[] = ['name', 'email', 'topic', 'message', 'consent'];

const FIELD_IDS: Record<ContactField, string> = {
  name: 'contact-name',
  email: 'contact-email',
  topic: 'contact-topic',
  message: 'contact-message',
  consent: 'contact-consent',
};

const FIELD_ERROR_IDS: Record<ContactField, string> = {
  name: 'contact-name-error',
  email: 'contact-email-error',
  topic: 'contact-topic-error',
  message: 'contact-message-error',
  consent: 'contact-consent-error',
};

function isContactField(value: string): value is ContactField {
  return value in FIELD_IDS;
}

/**
 * Read the live DOM values rather than React state so browser autofill (which
 * does not always fire change events) is validated and submitted correctly.
 */
function readFormValues(form: HTMLFormElement): ContactFormValues {
  const data = new FormData(form);
  const topic = String(data.get('topic') ?? '');
  return {
    name: String(data.get('name') ?? ''),
    email: String(data.get('email') ?? ''),
    topic: CONTACT_TOPIC_VALUES.includes(topic as ContactTopic) ? (topic as ContactTopic) : '',
    reference: String(data.get('reference') ?? ''),
    message: String(data.get('message') ?? ''),
    consent: data.get('consent') !== null,
  };
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 text-xs font-medium text-[var(--ga-error-text)]">
      {message}
    </p>
  );
}

export function ContactDialog({ open, onClose }: ContactDialogProps) {
  const { t, locale } = useI18n();
  const [values, setValues] = useState<ContactFormValues>(EMPTY_VALUES);
  const [errors, setErrors] = useState<Partial<Record<ContactField, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success'>('idle');
  const [referenceOpen, setReferenceOpen] = useState(false);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const topicSelectRef = useRef<HTMLSelectElement | null>(null);
  const messageInputRef = useRef<HTMLTextAreaElement | null>(null);
  const referenceInputRef = useRef<HTMLInputElement | null>(null);
  const consentInputRef = useRef<HTMLInputElement | null>(null);
  const successHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleClose = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    // Clear the draft on close so message contents never linger in memory or the DOM.
    setValues(EMPTY_VALUES);
    setErrors({});
    setFormError(null);
    setStatus('idle');
    setReferenceOpen(false);
    onClose();
  }, [onClose]);

  const dialogRef = useAccessibleModal(open, handleClose, nameInputRef);

  useEffect(() => {
    if (status === 'success') successHeadingRef.current?.focus();
  }, [status]);

  useEffect(() => {
    if (referenceOpen) referenceInputRef.current?.focus();
  }, [referenceOpen]);

  const clearFieldError = (field: ContactField) => {
    setErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  const fieldRefs: Record<ContactField, RefObject<HTMLElement | null>> = {
    name: nameInputRef,
    email: emailInputRef,
    topic: topicSelectRef,
    message: messageInputRef,
    consent: consentInputRef,
  };

  const validate = (current: ContactFormValues): Partial<Record<ContactField, string>> => {
    const next: Partial<Record<ContactField, string>> = {};
    const name = current.name.trim();
    const email = current.email.trim();
    const message = current.message.trim();

    if (!name) next.name = t.contact.nameError;
    if (!email) next.email = t.contact.emailError;
    else if (!EMAIL_PATTERN.test(email)) next.email = t.contact.emailError;
    if (!current.topic) next.topic = t.contact.topicError;
    if (!message) next.message = t.contact.messageError;
    else if (message.length < MESSAGE_MIN_LENGTH) next.message = t.contact.messageTooShort;
    if (!current.consent) next.consent = t.contact.consentError;

    return next;
  };

  const errorMessageFor = (code: ContactErrorCode): string => {
    switch (code) {
      case 'timeout':
        return t.contact.errorTimeout;
      case 'rate_limited':
        return t.contact.errorRateLimited;
      case 'validation':
        return t.contact.errorValidation;
      case 'server':
        return t.contact.errorServer;
      default:
        return t.contact.errorNetwork;
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status === 'submitting') return;

    const form = event.currentTarget;
    const submittedValues = readFormValues(form);
    setValues(submittedValues);
    const nextErrors = validate(submittedValues);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setFormError(t.contact.errorValidation);
      const firstInvalid = REQUIRED_FIELD_ORDER.find((field) => nextErrors[field]);
      if (firstInvalid) fieldRefs[firstInvalid].current?.focus();
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setFormError(t.contact.offline);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setErrors({});
    setFormError(null);
    setStatus('submitting');

    try {
      await submitContactForm(
        form,
        {
          subject: `[Certified Handmade] ${t.contact.topics[submittedValues.topic as ContactTopic]}`,
          locale,
          page: typeof window !== 'undefined' ? window.location.pathname : '/',
        },
        { signal: controller.signal },
      );
      if (!controller.signal.aborted) setStatus('success');
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ContactSubmitError && error.code === 'aborted') return;

      setStatus('idle');
      if (error instanceof ContactSubmitError) {
        if (error.code === 'validation' && error.field && isContactField(error.field)) {
          const field = error.field;
          setErrors({ [field]: t.contact.errorValidation });
          fieldRefs[field].current?.focus();
        }
        setFormError(errorMessageFor(error.code));
      } else {
        setFormError(t.contact.errorNetwork);
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const handleMessageKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  const resetForAnotherMessage = () => {
    setValues(EMPTY_VALUES);
    setErrors({});
    setFormError(null);
    setStatus('idle');
    setReferenceOpen(false);
    globalThis.setTimeout(() => nameInputRef.current?.focus(), 0);
  };

  const toggleReference = () => {
    if (referenceOpen) setValues((previous) => ({ ...previous, reference: '' }));
    setReferenceOpen(!referenceOpen);
  };

  if (!open) return null;

  const submitting = status === 'submitting';

  return (
    <div className="fixed inset-0 z-[78] flex items-center justify-center bg-[#041226]/75 p-3 backdrop-blur-sm sm:p-6">
      <button
        type="button"
        tabIndex={-1}
        aria-label={t.contact.closeLabel}
        onClick={handleClose}
        className="fixed inset-0 cursor-default"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="contact-dialog-title"
        aria-describedby="contact-dialog-description"
        tabIndex={-1}
        data-testid="contact-dialog"
        className="relative z-10 flex max-h-[min(92dvh,860px)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border ga-border-strong bg-[var(--ga-surface-solid)] text-[var(--ga-text)] shadow-[var(--ga-shadow-lg)] focus:outline-none"
      >
        <div className="flex items-start gap-3.5 border-b ga-border p-5 pe-14 sm:p-6 sm:pe-16">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[var(--ga-accent-soft)] text-[var(--ga-accent)] ring-1 ring-[var(--ga-border)]">
            <Mail className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="contact-dialog-title" className="text-lg font-semibold tracking-tight">
              {t.contact.title}
            </h2>
            <p
              id="contact-dialog-description"
              className="mt-1 text-xs leading-relaxed ga-text-secondary sm:text-sm"
            >
              {t.contact.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t.contact.closeLabel}
            className="absolute end-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--ga-surface-subtle)] text-[var(--ga-text-secondary)] transition-colors hover:bg-[var(--ga-accent-soft)] hover:text-[var(--ga-text)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {status === 'success' ? (
          <div className="overflow-y-auto p-5 sm:p-6">
            <div role="status" aria-live="polite" className="space-y-5 px-1 py-6 text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[var(--ga-success-bg)] text-[var(--ga-success-text)] ring-1 ring-[var(--ga-success-border)]">
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              </span>
              <h3
                ref={successHeadingRef}
                tabIndex={-1}
                className="text-lg font-semibold focus:outline-none"
              >
                {t.contact.successTitle}
              </h3>
              <p className="mx-auto max-w-sm text-sm leading-relaxed ga-text-secondary">
                {t.contact.successBody}
              </p>
              <div className="flex flex-col-reverse justify-center gap-2 pt-1 sm:flex-row">
                <button
                  type="button"
                  onClick={resetForAnotherMessage}
                  className="ga-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium cursor-pointer"
                >
                  {t.contact.successAgain}
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="ga-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer"
                >
                  {t.contact.successClose}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form
            aria-label={t.contact.formAriaLabel}
            aria-busy={submitting}
            noValidate
            onSubmit={handleSubmit}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <label
                    htmlFor={FIELD_IDS.name}
                    className="mb-1.5 block text-xs font-semibold ga-text-secondary"
                  >
                    {t.contact.nameLabel}
                    <span className="ms-1 text-[var(--ga-error-text)]" aria-hidden="true">
                      *
                    </span>
                    <span className="sr-only"> ({t.contact.requiredHint})</span>
                  </label>
                  <input
                    ref={nameInputRef}
                    id={FIELD_IDS.name}
                    name="name"
                    type="text"
                    required
                    maxLength={100}
                    autoComplete="name"
                    value={values.name}
                    aria-invalid={errors.name ? true : undefined}
                    aria-describedby={errors.name ? FIELD_ERROR_IDS.name : undefined}
                    onChange={(event) => {
                      setValues((previous) => ({ ...previous, name: event.target.value }));
                      clearFieldError('name');
                    }}
                    placeholder={t.contact.namePlaceholder}
                    className="ga-input w-full min-w-0 rounded-xl px-3 py-2.5 text-sm min-h-[44px]"
                  />
                  <FieldError id={FIELD_ERROR_IDS.name} message={errors.name} />
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor={FIELD_IDS.email}
                    className="mb-1.5 block text-xs font-semibold ga-text-secondary"
                  >
                    {t.contact.emailLabel}
                    <span className="ms-1 text-[var(--ga-error-text)]" aria-hidden="true">
                      *
                    </span>
                    <span className="sr-only"> ({t.contact.requiredHint})</span>
                  </label>
                  <input
                    ref={emailInputRef}
                    id={FIELD_IDS.email}
                    name="email"
                    type="email"
                    required
                    maxLength={254}
                    inputMode="email"
                    autoComplete="email"
                    spellCheck={false}
                    value={values.email}
                    aria-invalid={errors.email ? true : undefined}
                    aria-describedby={errors.email ? FIELD_ERROR_IDS.email : undefined}
                    onChange={(event) => {
                      setValues((previous) => ({ ...previous, email: event.target.value }));
                      clearFieldError('email');
                    }}
                    placeholder={t.contact.emailPlaceholder}
                    className="ga-input w-full min-w-0 rounded-xl px-3 py-2.5 text-sm min-h-[44px]"
                  />
                  <FieldError id={FIELD_ERROR_IDS.email} message={errors.email} />
                </div>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor={FIELD_IDS.topic}
                  className="mb-1.5 block text-xs font-semibold ga-text-secondary"
                >
                  {t.contact.topicLabel}
                  <span className="ms-1 text-[var(--ga-error-text)]" aria-hidden="true">
                    *
                  </span>
                  <span className="sr-only"> ({t.contact.requiredHint})</span>
                </label>
                <select
                  ref={topicSelectRef}
                  id={FIELD_IDS.topic}
                  name="topic"
                  required
                  value={values.topic}
                  aria-invalid={errors.topic ? true : undefined}
                  aria-describedby={errors.topic ? FIELD_ERROR_IDS.topic : undefined}
                  onChange={(event) => {
                    setValues((previous) => ({
                      ...previous,
                      topic: event.target.value as ContactFormValues['topic'],
                    }));
                    clearFieldError('topic');
                  }}
                  className="ga-input w-full rounded-xl px-3 py-2.5 text-sm min-h-[44px]"
                >
                  <option value="">{t.contact.topicPlaceholder}</option>
                  {CONTACT_TOPIC_VALUES.map((topic) => (
                    <option key={topic} value={topic}>
                      {t.contact.topics[topic]}
                    </option>
                  ))}
                </select>
                <FieldError id={FIELD_ERROR_IDS.topic} message={errors.topic} />
              </div>

              <div className="min-w-0">
                <button
                  type="button"
                  onClick={toggleReference}
                  aria-expanded={referenceOpen}
                  aria-controls="contact-reference-fields"
                  className="inline-flex items-center gap-1 rounded-lg text-xs font-medium text-[var(--ga-accent)] hover:text-[var(--ga-accent-hover)] cursor-pointer"
                >
                  <ChevronRight
                    className={`h-3.5 w-3.5 transition-transform ${referenceOpen ? 'rotate-90' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{referenceOpen ? t.contact.referenceHide : t.contact.referenceAdd}</span>
                </button>
                {referenceOpen && (
                  <div id="contact-reference-fields" className="mt-2.5">
                    <label
                      htmlFor="contact-reference"
                      className="mb-1.5 flex flex-wrap items-baseline gap-x-1.5 text-xs font-semibold ga-text-secondary"
                    >
                      <span>{t.contact.referenceLabel}</span>
                      <span className="font-normal ga-text-muted">({t.contact.optionalHint})</span>
                    </label>
                    <input
                      ref={referenceInputRef}
                      id="contact-reference"
                      name="reference"
                      type="text"
                      maxLength={200}
                      value={values.reference}
                      onChange={(event) =>
                        setValues((previous) => ({ ...previous, reference: event.target.value }))
                      }
                      placeholder={t.contact.referencePlaceholder}
                      aria-describedby="contact-reference-hint"
                      className="ga-input w-full rounded-xl px-3 py-2.5 text-sm min-h-[44px]"
                    />
                    <p id="contact-reference-hint" className="mt-1.5 text-[11px] ga-text-muted">
                      {t.contact.referenceHint}
                    </p>
                  </div>
                )}
              </div>

              <div className="min-w-0">
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <label
                    htmlFor={FIELD_IDS.message}
                    className="text-xs font-semibold ga-text-secondary"
                  >
                    {t.contact.messageLabel}
                    <span className="ms-1 text-[var(--ga-error-text)]" aria-hidden="true">
                      *
                    </span>
                    <span className="sr-only"> ({t.contact.requiredHint})</span>
                  </label>
                  <span className="text-[11px] tabular-nums ga-text-muted" aria-hidden="true">
                    {values.message.length} / {MESSAGE_MAX_LENGTH}
                  </span>
                </div>
                <textarea
                  ref={messageInputRef}
                  id={FIELD_IDS.message}
                  name="message"
                  required
                  rows={5}
                  maxLength={MESSAGE_MAX_LENGTH}
                  value={values.message}
                  aria-invalid={errors.message ? true : undefined}
                  aria-describedby={errors.message ? FIELD_ERROR_IDS.message : undefined}
                  onChange={(event) => {
                    setValues((previous) => ({ ...previous, message: event.target.value }));
                    clearFieldError('message');
                  }}
                  onKeyDown={handleMessageKeyDown}
                  placeholder={t.contact.messagePlaceholder}
                  className="ga-input w-full resize-y rounded-xl px-3 py-2.5 text-sm min-h-[120px]"
                />
                <FieldError id={FIELD_ERROR_IDS.message} message={errors.message} />
              </div>

              <div className="space-y-2">
                <div className="flex items-start gap-2.5">
                  <input
                    ref={consentInputRef}
                    id={FIELD_IDS.consent}
                    name="consent"
                    type="checkbox"
                    value="agreed"
                    required
                    checked={values.consent}
                    aria-labelledby="contact-consent-text"
                    aria-invalid={errors.consent ? true : undefined}
                    aria-describedby={errors.consent ? FIELD_ERROR_IDS.consent : undefined}
                    onChange={(event) => {
                      setValues((previous) => ({ ...previous, consent: event.target.checked }));
                      clearFieldError('consent');
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--ga-border-strong)] accent-[var(--ga-accent)]"
                  />
                  <div
                    id="contact-consent-text"
                    className="min-w-0 text-xs leading-relaxed ga-text-secondary"
                  >
                    <label htmlFor={FIELD_IDS.consent} className="cursor-pointer">
                      {t.contact.consentPrefix}
                    </label>
                    <a
                      href="/privacypolicy"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${t.contact.consentLinkLabel} (${t.contact.opensInNewTab})`}
                      className="font-medium text-[var(--ga-accent)] underline underline-offset-2 hover:text-[var(--ga-accent-hover)]"
                    >
                      {t.contact.consentLinkLabel}
                    </a>
                    <label htmlFor={FIELD_IDS.consent} className="cursor-pointer">
                      {t.contact.consentAgreeLabel}
                    </label>
                  </div>
                </div>
                <FieldError id={FIELD_ERROR_IDS.consent} message={errors.consent} />
              </div>

            </div>

            <div className="border-t ga-border p-4 sm:p-5">
              {formError && (
                <div
                  role="alert"
                  className="ga-status-error mb-3 flex items-start gap-2.5 rounded-xl border p-3"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">{t.contact.errorTitle}</p>
                    <p className="mt-0.5 text-xs leading-relaxed opacity-90">{formError}</p>
                  </div>
                </div>
              )}

              <div className="flex flex-row items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="ga-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium cursor-pointer"
                >
                  {t.contact.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="ga-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{submitting ? t.contact.submitting : t.contact.submit}</span>
                </button>
              </div>
            </div>

            {/* Bot trap: real users never see or focus this field. */}
            <div
              className="pointer-events-none absolute -left-[9999px] top-0 h-px w-px overflow-hidden"
              aria-hidden="true"
            >
              <label htmlFor="contact-gotcha">Leave this field empty</label>
              <input
                id="contact-gotcha"
                name="_gotcha"
                type="text"
                tabIndex={-1}
                autoComplete="off"
              />
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
