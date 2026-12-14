import { describe, expect, it, vi } from 'vitest';
import { tournamentHead } from './tournament-head';

const config = { supabaseUrl: 'https://db.example', anonKey: 'anon' };
const page = 'https://cricoraa.app/t/sunday-league-k3fz';
const respond = (body: unknown, ok = true) =>
  vi.fn(async () => ({ ok, json: async () => body }) as Response);
const match = (status: string, home = 'Lions', away = 'Tigers') => ({
  status,
  home: { name: home },
  away: { name: away },
});
const describeWith = async (over: object) => {
  const row = { name: 'Sunday League', status: 'live', tournament_teams: [{ count: 5 }], ...over };
  const head = await tournamentHead(config, 'sunday-league-k3fz', page, respond([row]));
  return /name="description" content="([^"]*)"/.exec(head!.tags)![1];
};

describe('tournamentHead', () => {
  it('shows the teams and how far the tournament is', async () => {
    const fetchFn = respond([
      {
        name: 'Sunday League',
        status: 'live',
        tournament_teams: [{ count: 3 }],
        matches: [match('completed'), match('scheduled'), match('scheduled')],
      },
    ]);
    const head = await tournamentHead(config, 'sunday-league-k3fz', page, fetchFn);
    expect(head?.title).toBe('Sunday League');
    expect(head?.tags).toContain('content="3 teams · 1 of 3 matches played"');
    expect(head?.tags).toContain(`content="${page}"`);
    const [url] = fetchFn.mock.calls[0] as unknown as [string];
    expect(url).toContain('/rest/v1/tournaments?slug=eq.sunday-league-k3fz');
  });

  it('names a live match, or counts several', async () => {
    expect(await describeWith({ matches: [match('live')] })).toBe(
      'Live now: Lions v Tigers · 5 teams · 0 of 1 matches played',
    );
    expect(await describeWith({ matches: [match('live'), match('live')] })).toContain(
      '2 matches live now',
    );
  });

  it('says when it is finished or not planned yet', async () => {
    expect(await describeWith({ status: 'completed', matches: [match('completed')] })).toBe(
      'Finished · 5 teams · 1 match played',
    );
    expect(await describeWith({ matches: [] })).toBe('5 teams · fixtures coming soon');
  });

  it('shows the banner, or the logo, as the picture', async () => {
    const tags = async (over: object) => {
      const row = { name: 'Cup', status: 'live', tournament_teams: [], matches: [], ...over };
      return (await tournamentHead(config, 'cup-k3fz', page, respond([row])))!.tags;
    };
    const both = await tags({
      logo_path: 'tournaments/t/l.webp',
      banner_path: 'tournaments/t/b.jpg',
    });
    expect(both).toContain(
      'og:image" content="https://db.example/storage/v1/object/public/images/tournaments/t/b.jpg"',
    );
    expect(both).toContain('summary_large_image');
    const logo = await tags({ logo_path: 'tournaments/t/l.webp', banner_path: null });
    expect(logo).toContain('tournaments/t/l.webp"');
    expect(logo).toContain('content="summary"');
    expect(await tags({ logo_path: null, banner_path: null })).not.toContain('og:image');
  });

  it('shows nothing for a private or missing tournament', async () => {
    expect(await tournamentHead(config, 'gone-abcd', page, respond([]))).toBeNull();
    expect(await tournamentHead(config, 'gone-abcd', page, respond({}, false))).toBeNull();
  });

  it('never queries with something that is not a link name', async () => {
    const fetchFn = respond([]);
    expect(await tournamentHead(config, 'x&select=*', page, fetchFn)).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
