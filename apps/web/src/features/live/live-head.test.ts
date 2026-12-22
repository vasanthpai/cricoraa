import { describe, expect, it, vi } from 'vitest';
import { liveHead } from './live-head';

const config = { supabaseUrl: 'https://db.example', anonKey: 'anon' };
const id = '6f1c2a3b-1d2e-4f50-8a9b-0c1d2e3f4a5b';
const page = `https://cricoraa.app/m/${id}`;

const respond = (body: unknown, ok = true) =>
  vi.fn(async () => ({ ok, json: async () => body }) as Response);

describe('liveHead', () => {
  it('builds the preview from the match and its snapshot', async () => {
    const fetchFn = respond([
      {
        home: { name: 'Lions' },
        away: { name: 'Tigers' },
        match_snapshots: {
          state: {
            conditions: { ballsPerOver: 6 },
            innings: [
              {
                battingSide: 'home',
                runs: 85,
                wickets: 3,
                legalBalls: 50,
                target: null,
                ballsLimit: 60,
              },
            ],
            result: null,
          },
        },
      },
    ]);
    const head = await liveHead(config, id, page, fetchFn);
    expect(head?.title).toBe('Lions 85/3 (8.2 ov) v Tigers');
    expect(head?.tags).toContain('content="Live · Lions batting"');
    expect(head?.tags).toContain(`content="${page}"`);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(`/rest/v1/matches?id=eq.${id}`);
    expect(init.headers).toMatchObject({ apikey: 'anon' });
  });

  it('shows the teams before the first ball', async () => {
    const head = await liveHead(
      config,
      id,
      page,
      respond([{ home: { name: 'Lions' }, away: { name: 'Tigers' }, match_snapshots: null }]),
    );
    expect(head?.title).toBe('Lions v Tigers');
  });

  it('shows nothing for a private or missing match', async () => {
    expect(await liveHead(config, id, page, respond([]))).toBeNull();
    expect(await liveHead(config, id, page, respond({}, false))).toBeNull();
  });

  it('never queries with an id that is not a uuid', async () => {
    const fetchFn = respond([]);
    expect(await liveHead(config, 'x&select=*', page, fetchFn)).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  describe('the match card', () => {
    const finished = {
      home: { name: 'Lions' },
      away: { name: 'Tigers' },
      match_snapshots: {
        state: {
          conditions: { ballsPerOver: 6 },
          innings: [],
          result: { kind: 'noResult' },
        },
      },
    };
    const card = `https://db.example/storage/v1/object/public/images/matches/${id}.jpg`;
    const fetchWith = (row: unknown, cardOk: boolean) =>
      vi.fn(async (url: string) =>
        url === card
          ? ({ ok: cardOk, headers: new Headers({ etag: '"v1"' }) } as Response)
          : ({ ok: true, json: async () => [row] } as Response),
      );

    it('shows the card of a finished match, with its version', async () => {
      const fetchFn = fetchWith(finished, true);
      const head = await liveHead(config, id, page, fetchFn as unknown as typeof fetch);
      expect(head?.tags).toContain(`<meta property="og:image" content="${card}?v=%22v1%22">`);
      expect(head?.tags).toContain('content="summary_large_image"');
      expect(fetchFn).toHaveBeenCalledWith(card, { method: 'HEAD' });
    });

    it('keeps the text preview without a card', async () => {
      const head = await liveHead(
        config,
        id,
        page,
        fetchWith(finished, false) as unknown as typeof fetch,
      );
      expect(head?.tags).not.toContain('og:image');
      expect(head?.tags).toContain('content="summary"');
    });

    it('never shows a card while the match is still on', async () => {
      const live = {
        ...finished,
        match_snapshots: { state: { ...finished.match_snapshots.state, result: null } },
      };
      const head = await liveHead(
        config,
        id,
        page,
        fetchWith(live, true) as unknown as typeof fetch,
      );
      expect(head?.tags).not.toContain('og:image');
    });

    it('nor for a match the visitor may not read', async () => {
      const fetchFn = vi.fn(async (url: string) =>
        url === card
          ? ({ ok: true, headers: new Headers({ etag: '"v1"' }) } as Response)
          : ({ ok: true, json: async () => [] } as Response),
      );
      expect(await liveHead(config, id, page, fetchFn as unknown as typeof fetch)).toBeNull();
    });
  });
});
