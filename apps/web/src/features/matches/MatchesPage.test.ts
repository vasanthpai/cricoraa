import { PRESETS } from '@cricoraa/schema';
import { describe, expect, it } from 'vitest';
import { filtersFrom, OVERS_CHOICES } from './MatchesPage';
import { summaryText, whenText } from './MatchRows';
import { toRow } from './list-api';

describe('the Matches page filters', () => {
  it('offers the overs of every ready-made format', () => {
    const presetOvers = [
      ...new Set(Object.values(PRESETS).flatMap((p) => p.oversPerInnings ?? [])),
    ].sort((a, b) => a - b);
    expect(OVERS_CHOICES).toEqual(presetOvers);
  });

  it('starts with the user’s own matches when signed in, public ones otherwise', () => {
    expect(filtersFrom(new URLSearchParams(), true).scope).toBe('mine');
    expect(filtersFrom(new URLSearchParams(), false).scope).toBe('public');
    expect(filtersFrom(new URLSearchParams('scope=public'), true).scope).toBe('public');
    expect(filtersFrom(new URLSearchParams('scope=mine'), false).scope).toBe('public');
  });

  it('reads the filters from the address and ignores what it doesn’t know', () => {
    expect(
      filtersFrom(new URLSearchParams('status=live&overs=10&q=lions&sort=oldest'), false),
    ).toEqual({ scope: 'public', status: 'live', overs: 10, search: 'lions', oldestFirst: true });
    expect(filtersFrom(new URLSearchParams('status=over&overs=7'), false)).toMatchObject({
      status: null,
      overs: null,
    });
  });
});

describe('a match row', () => {
  const base = {
    id: 'm1',
    status: 'completed',
    played_at: '2026-12-21T10:00:00+05:30',
    tournament_id: null,
    tournament_name: null,
    tournament_slug: null,
    home: { id: 'h', name: 'Lions', short_name: 'LIO', logo_path: null, colour: null },
    away: { id: 'a', name: 'Tigers', short_name: null, logo_path: null, colour: null },
    overs: 10,
    balls_per_over: 6,
    innings: [],
    result: { kind: 'win', winner: 'home', margin: { type: 'runs', runs: 18 } },
  };

  it('says the result of a finished match, with its tournament', () => {
    expect(summaryText(toRow(base))).toBe('Lions won by 18 runs');
    expect(
      summaryText(
        toRow({ ...base, tournament_id: 't', tournament_name: 'Cup', tournament_slug: 'c' }),
      ),
    ).toBe('Lions won by 18 runs · Cup');
  });

  it('gives the format of a live match', () => {
    expect(summaryText(toRow({ ...base, status: 'live', result: null }))).toBe('10 overs a side');
  });

  it('shows the time of a fixture that hasn’t started', () => {
    expect(whenText(toRow(base))).toMatch(/21 Dec/);
    expect(whenText(toRow({ ...base, status: 'scheduled' }))).toMatch(/21 Dec, \d/);
  });
});
