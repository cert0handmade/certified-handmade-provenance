// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  GOOGLE_DRIVE_APPDATA_SCOPE,
  GoogleDriveClient,
  InMemoryGoogleAuthManager,
  type GisOAuth2Global,
} from '../../src/core/google';

const ORIGIN = 'https://www.certified-handmade.com';

function createMockGis(
  onRequest: (cfg: Parameters<GisOAuth2Global['initTokenClient']>[0]) => void,
): GisOAuth2Global {
  return {
    initTokenClient: (cfg) => ({
      requestAccessToken: () => onRequest(cfg),
    }),
    hasGrantedAllScopes: (resp, scope) => (resp.scope ?? '').includes(scope),
    revoke: (_token, done) => done?.(),
  };
}

const aboutResponse = { accountKey: 'acct-1', permissionId: 'acct-1' };

describe('Google OAuth popup gesture handling (iOS/iPadOS Safari)', () => {
  it('requests the token inside the original click task once GIS is preloaded', async () => {
    // Models Safari: transient activation is gone as soon as the click task ends.
    let gestureActive = true;
    let observedDuringRequest: boolean | null = null;
    let requestCalls = 0;

    const mockGis = createMockGis((cfg) => {
      requestCalls++;
      observedDuringRequest = gestureActive;
      queueMicrotask(() =>
        cfg.callback({
          access_token: 'ram-token',
          expires_in: 3600,
          scope: GOOGLE_DRIVE_APPDATA_SCOPE,
        }),
      );
    });

    const auth = new InMemoryGoogleAuthManager({
      loadGisScript: async () => mockGis,
      fetchAbout: async () => aboutResponse,
    });

    // Opening the Drive panel preloads GIS before the artist taps Connect.
    expect(await auth.preloadGis()).toBe(true);
    expect(auth.getLoadedGis()).toBe(mockGis);

    const pending = auth.connectInteractive({ origin: ORIGIN });
    gestureActive = false;
    const session = await pending;

    expect(requestCalls).toBe(1);
    expect(observedDuringRequest).toBe(true);
    expect(session.connected).toBe(true);
  });

  it('caches GIS so only one script load happens across retries and account switches', async () => {
    let loadCalls = 0;
    const mockGis = createMockGis((cfg) =>
      cfg.callback({
        access_token: 'ram-token',
        expires_in: 3600,
        scope: GOOGLE_DRIVE_APPDATA_SCOPE,
      }),
    );
    const auth = new InMemoryGoogleAuthManager({
      loadGisScript: async () => {
        loadCalls++;
        return mockGis;
      },
      fetchAbout: async () => aboutResponse,
    });

    await auth.connectInteractive({ origin: ORIGIN });
    await auth.connectInteractive({ origin: ORIGIN });
    await auth.connectInteractive({ origin: ORIGIN });

    expect(loadCalls).toBe(1);
  });

  it('tells the artist to tap once more when the popup is blocked by a just-in-time GIS load', async () => {
    const mockGis = createMockGis((cfg) => cfg.error_callback?.({ type: 'popup_failed_to_open' }));
    const auth = new InMemoryGoogleAuthManager({
      loadGisScript: async () => mockGis,
      fetchAbout: async () => aboutResponse,
    });

    await expect(auth.connectInteractive({ origin: ORIGIN })).rejects.toThrow(/once more/i);
    // The GIS instance is now cached, so the retry is synchronous and works.
    expect(auth.getLoadedGis()).toBe(mockGis);
  });

  it('keeps a failed preload non-fatal so the next attempt can still load GIS', async () => {
    let calls = 0;
    const mockGis = createMockGis((cfg) =>
      cfg.callback({
        access_token: 'ram-token',
        expires_in: 3600,
        scope: GOOGLE_DRIVE_APPDATA_SCOPE,
      }),
    );
    const auth = new InMemoryGoogleAuthManager({
      loadGisScript: async () => {
        calls++;
        if (calls === 1) throw new Error('offline');
        return mockGis;
      },
      fetchAbout: async () => aboutResponse,
    });

    expect(await auth.preloadGis()).toBe(false);
    expect(await auth.preloadGis()).toBe(true);
    expect(calls).toBe(2);
  });
});

describe('GoogleDriveClient files.list pagination', () => {
  it('follows nextPageToken so appDataFolder files past page one are not silently lost', async () => {
    const requestedPageTokens: Array<string | null> = [];
    const requestedFields: Array<string | null> = [];

    const fetchImpl = async (input: RequestInfo | URL): Promise<Response> => {
      const url = new URL(String(input));
      requestedPageTokens.push(url.searchParams.get('pageToken'));
      requestedFields.push(url.searchParams.get('fields'));
      const pageToken = url.searchParams.get('pageToken');
      if (pageToken === null) {
        return new Response(
          JSON.stringify({
            files: [
              { id: 'chunk-1', name: 'chunk-1.chmv', mimeType: 'application/json' },
              { id: 'chunk-2', name: 'chunk-2.chmv', mimeType: 'application/json' },
            ],
            nextPageToken: 'page-2',
          }),
          { status: 200 },
        );
      }
      if (pageToken === 'page-2') {
        return new Response(
          JSON.stringify({
            files: [{ id: 'chunk-3', name: 'chunk-3.chmv', mimeType: 'application/json' }],
            nextPageToken: 'page-3',
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          files: [{ id: 'deleted-chunk', name: 'old.chmv', mimeType: 'application/json', trashed: true }],
        }),
        { status: 200 },
      );
    };

    const client = new GoogleDriveClient({ fetchImpl });
    const files = await client.listAppFiles({
      accessToken: 'drive-token',
      query: "'folder-1' in parents and trashed=false",
      pageSize: 2,
    });

    expect(files.map((f) => f.id)).toEqual(['chunk-1', 'chunk-2', 'chunk-3']);
    expect(requestedPageTokens).toEqual([null, 'page-2', 'page-3']);
    expect(requestedFields[0]).toContain('nextPageToken');
  });
});
