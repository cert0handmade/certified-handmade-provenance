// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContactDialog } from '../../src/components/contact/ContactDialog';
import {
  CONTACT_FORM_ENDPOINT,
  ContactSubmitError,
  submitContactForm,
} from '../../src/core/contact/formspree';
import { I18nProvider } from '../../src/i18n';

const originalLanguage = Object.getOwnPropertyDescriptor(Navigator.prototype, 'language');
const originalOnLine = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function buildForm(values: Record<string, string>): HTMLFormElement {
  const form = document.createElement('form');
  for (const [name, value] of Object.entries(values)) {
    const input = document.createElement('input');
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  return form;
}

describe('Formspree contact submission', () => {
  it('sends all fields as multipart FormData to the configured endpoint', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ ok: true, next: 'https://formspree.io/thanks' }),
    );
    const form = buildForm({
      name: '  Jane Doe  ',
      email: '  jane@example.com ',
      topic: 'bug',
      reference: ' chm_123 ',
      message: '  The QR code is unreadable.  ',
      consent: 'agreed',
      _gotcha: '',
    });

    await submitContactForm(
      form,
      { subject: '[Certified Handmade] Bug report', locale: 'ja', page: '/verify' },
      { fetchImpl: fetchMock as unknown as typeof fetch },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(CONTACT_FORM_ENDPOINT);
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>).Accept).toBe('application/json');

    const body = init?.body as FormData;
    expect(body.get('name')).toBe('Jane Doe');
    expect(body.get('email')).toBe('jane@example.com');
    expect(body.get('topic')).toBe('bug');
    expect(body.get('reference')).toBe('chm_123');
    expect(body.get('message')).toBe('The QR code is unreadable.');
    expect(body.get('subject')).toBe('[Certified Handmade] Bug report');
    expect(body.get('locale')).toBe('ja');
    expect(body.get('page')).toBe('/verify');
    expect(body.get('_gotcha')).toBe('');
  });

  it('does not touch the network when the caller already aborted', async () => {
    const fetchMock = vi.fn();
    const controller = new AbortController();
    controller.abort();

    await expect(
      submitContactForm(
        buildForm({ email: 'jane@example.com' }),
        { subject: 'x', locale: 'en', page: '/' },
        { signal: controller.signal, fetchImpl: fetchMock as unknown as typeof fetch },
      ),
    ).rejects.toMatchObject({ code: 'aborted' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps 422 field errors to a validation error with the offending field', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ errors: [{ field: 'email', message: 'is invalid' }] }, 422),
    );

    await expect(
      submitContactForm(
        buildForm({ email: 'nope' }),
        { subject: 'x', locale: 'en', page: '/' },
        { fetchImpl: fetchMock as unknown as typeof fetch },
      ),
    ).rejects.toMatchObject({ code: 'validation', field: 'email', status: 422 });
  });

  it('distinguishes rate limiting, server failures, and network failures', async () => {
    const rateLimited = vi.fn(async () => jsonResponse({}, 429));
    await expect(
      submitContactForm(
        buildForm({ email: 'a@b.co' }),
        { subject: 'x', locale: 'en', page: '/' },
        { fetchImpl: rateLimited as unknown as typeof fetch },
      ),
    ).rejects.toMatchObject({ code: 'rate_limited' });

    const serverError = vi.fn(async () => jsonResponse({}, 503));
    await expect(
      submitContactForm(
        buildForm({ email: 'a@b.co' }),
        { subject: 'x', locale: 'en', page: '/' },
        { fetchImpl: serverError as unknown as typeof fetch },
      ),
    ).rejects.toMatchObject({ code: 'server', status: 503 });

    const networkError = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const failure = await submitContactForm(
      buildForm({ email: 'a@b.co' }),
      { subject: 'x', locale: 'en', page: '/' },
      { fetchImpl: networkError as unknown as typeof fetch },
    ).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ContactSubmitError);
    expect((failure as ContactSubmitError).code).toBe('network');
  });
});

describe('ContactDialog', () => {
  beforeEach(() => {
    Object.defineProperty(Navigator.prototype, 'language', {
      configurable: true,
      get: () => 'en-US',
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (originalLanguage) Object.defineProperty(Navigator.prototype, 'language', originalLanguage);
    if (originalOnLine) Object.defineProperty(Navigator.prototype, 'onLine', originalOnLine);
  });

  function renderDialog(onClose = vi.fn()) {
    const result = render(
      <I18nProvider>
        <ContactDialog open onClose={onClose} />
      </I18nProvider>,
    );
    return { ...result, onClose };
  }

  it('focuses the first field on open and exposes a labelled modal form', () => {
    renderDialog();

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Contact' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText(/^Name/));
    expect(screen.getByLabelText(/^Message/)).toBeTruthy();
    expect(screen.getByRole('checkbox')).toBeTruthy();
  });

  it('blocks empty submissions and focuses the first invalid field', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(screen.getByText('Please enter your name (up to 100 characters).')).toBeTruthy();
    expect(screen.getByText('Please choose a topic.')).toBeTruthy();
    expect(screen.getByText('Please agree to the Privacy Policy before sending.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText(/^Name/));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('submits, shows the success panel, and sends the chosen topic', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    renderDialog();

    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Jane Doe' } });
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'jane@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Topic/), { target: { value: 'license' } });
    fireEvent.change(screen.getByLabelText(/^Message/), {
      target: { value: 'I would like to license an artwork.' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByText('Message sent')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const body = fetchMock.mock.calls[0][1]?.body as FormData;
    expect(body.get('name')).toBe('Jane Doe');
    expect(body.get('topic')).toBe('license');
    expect(body.get('consent')).toBe('agreed');
    expect(body.get('subject')).toBe('[Certified Handmade] Commercial use / license');
    expect(body.get('_gotcha')).toBe('');
  });

  it('shows a localized error and re-enables the form when Formspree is rate limited', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({}, 429));
    vi.stubGlobal('fetch', fetchMock);

    renderDialog();

    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Jane' } });
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'jane@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Topic/), { target: { value: 'other' } });
    fireEvent.change(screen.getByLabelText(/^Message/), {
      target: { value: 'Hello from the contact form.' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(
      await screen.findByText('Too many messages in a short time. Please wait a moment and try again.'),
    ).toBeTruthy();
    await waitFor(() => {
      expect((screen.getByRole('button', { name: 'Send message' }) as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
  });

  it('stops offline submissions before any network request is made', async () => {
    Object.defineProperty(Navigator.prototype, 'onLine', {
      configurable: true,
      get: () => false,
    });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    renderDialog();

    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Jane' } });
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'jane@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Topic/), { target: { value: 'other' } });
    fireEvent.change(screen.getByLabelText(/^Message/), {
      target: { value: 'Hello from the contact form.' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    expect(
      screen.getByText(
        'You’re offline, so the message can’t be sent. Check your connection and try again.',
      ),
    ).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('closes on Escape through the accessible modal hook', () => {
    const { onClose } = renderDialog();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
