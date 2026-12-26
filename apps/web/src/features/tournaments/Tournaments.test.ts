import { describe, expect, it } from 'vitest';
import { tournamentFiltersFrom } from './Tournaments';

describe('the Tournaments page filters', () => {
  it('starts with the user’s own tournaments when signed in, public ones otherwise', () => {
    expect(tournamentFiltersFrom(new URLSearchParams(), true).scope).toBe('mine');
    expect(tournamentFiltersFrom(new URLSearchParams(), false).scope).toBe('public');
    expect(tournamentFiltersFrom(new URLSearchParams('scope=public'), true).scope).toBe('public');
  });

  it('reads the filters from the address and ignores what it doesn’t know', () => {
    expect(
      tournamentFiltersFrom(new URLSearchParams('status=live&q=cup&sort=start'), false),
    ).toEqual({ scope: 'public', status: 'live', search: 'cup', byStart: true });
    expect(tournamentFiltersFrom(new URLSearchParams('status=draft&sort=x'), false)).toMatchObject({
      status: null,
      byStart: false,
    });
  });
});
