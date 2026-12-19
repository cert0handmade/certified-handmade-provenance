export type NoteTarget = { host: string; noteId: string };

export type NotePreview = {
  host: string;
  author: string;
  handle: string;
  text: string;
  contentWarning: string;
  createdAt: string;
  fileCount: number;
};

const MAX_TEXT_CHARS = 2000;
const MAX_RESPONSE_CHARS = 256 * 1024;
const TIMEOUT_MS = 10000;

/**
 * Recognizes public Misskey-compatible note URLs. Only an explicit user action
 * may turn this into a network request (see fetchNotePreview).
 */
export function parseNoteUrl(raw: string): NoteTarget | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) return null;
  const match = /^\/notes\/([A-Za-z0-9]{1,64})$/.exec(url.pathname);
  if (!match) return null;
  const host = url.hostname.toLowerCase();
  if (
    !host.includes('.') || host.endsWith('.') ||
    host === 'localhost' || host.endsWith('.localhost') ||
    host.endsWith('.local') || host.endsWith('.internal') ||
    /^[\d.]+$/.test(host) || host.includes(':')
  ) {
    return null;
  }
  return { host, noteId: match[1] };
}

/**
 * Fetches a text-only preview from the note's origin. Images and attachments are
 * never requested or stored; only the count of attached files is reported.
 */
export async function fetchNotePreview(rawUrl: string): Promise<NotePreview> {
  const target = parseNoteUrl(rawUrl);
  if (!target) throw new Error('Unsupported preview URL');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`https://${target.host}/api/notes/show`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ noteId: target.noteId }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Preview unavailable');
    const raw = await response.text();
    if (new TextEncoder().encode(raw).length > MAX_RESPONSE_CHARS) throw new Error('Preview too large');

    const data = JSON.parse(raw) as {
      id?: unknown;
      text?: unknown;
      cw?: unknown;
      createdAt?: unknown;
      files?: unknown;
      user?: { name?: unknown; username?: unknown; host?: unknown };
    };
    if (
      !data || typeof data !== 'object' || typeof data.id !== 'string' ||
      !data.user || typeof data.user !== 'object' || typeof data.user.username !== 'string'
    ) {
      throw new Error('Unexpected preview response');
    }

    const username = data.user.username.replace(/^@+/, '');
    const userHost = typeof data.user.host === 'string' && data.user.host ? data.user.host : '';
    const handle = `@${username}${userHost ? `@${userHost}` : ''}`;
    const displayName = typeof data.user.name === 'string' ? data.user.name.trim() : '';
    const createdAt = typeof data.createdAt === 'string' && !Number.isNaN(Date.parse(data.createdAt))
      ? new Date(data.createdAt).toISOString()
      : '';

    return {
      host: target.host,
      author: displayName || handle,
      handle,
      text: typeof data.text === 'string' ? data.text.slice(0, MAX_TEXT_CHARS) : '',
      contentWarning: typeof data.cw === 'string' ? data.cw.slice(0, MAX_TEXT_CHARS) : '',
      createdAt,
      fileCount: Array.isArray(data.files) ? data.files.length : 0,
    };
  } finally {
    clearTimeout(timer);
  }
}
