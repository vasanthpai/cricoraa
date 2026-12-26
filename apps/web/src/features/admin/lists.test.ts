import { describe, expect, it } from 'vitest';
import {
  matchFiltersFrom,
  matchNotes,
  pageCount,
  pageNumbers,
  showingText,
  tournamentFiltersFrom,
  type AdminMatchRow,
} from './lists';

describe('admin list filters', () => {
  it('reads the address and ignores what it does not know', () => {
    expect(
      matchFiltersFrom(new URLSearchParams('status=live&problem=lock&q= Lions &page=3')),
    ).toEqual({ status: 'live', problem: 'lock', search: 'Lions', page: 3 });
    expect(matchFiltersFrom(new URLSearchParams('status=done&problem=slow&page=-2'))).toEqual({
      status: null,
      problem: null,
      search: '',
      page: 1,
    });
    expect(tournamentFiltersFrom(new URLSearchParams('status=draft&page=2.5'))).toEqual({
      status: 'draft',
      search: '',
      page: 1,
    });
  });
});

describe('page numbers', () => {
  it('shows every page when there are few', () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(2, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it('leaves gaps around this page, but never hides a single page', () => {
    expect(pageNumbers(1, 20)).toEqual([1, 2, 3, null, 20]);
    expect(pageNumbers(10, 20)).toEqual([1, null, 8, 9, 10, 11, 12, null, 20]);
    expect(pageNumbers(5, 20)).toEqual([1, 2, 3, 4, 5, 6, 7, null, 20]);
    expect(pageNumbers(20, 20)).toEqual([1, null, 18, 19, 20]);
  });

  it('counts pages and says what is shown', () => {
    const list = { total: 51, pageSize: 25, rows: [] };
    expect(pageCount(list)).toBe(3);
    expect(pageCount({ ...list, total: 0 })).toBe(1);
    const words: [string, string] = ['match', 'matches'];
    expect(showingText(list, 2, words)).toBe('Showing 26–50 of 51 matches');
    expect(showingText(list, 3, words)).toBe('Showing 51–51 of 51 matches');
    expect(showingText({ ...list, total: 1 }, 1, words)).toBe('Showing 1–1 of 1 match');
    expect(showingText({ ...list, total: 0 }, 1, words)).toBe('No matches');
  });
});

describe('what needs a look', () => {
  const row: AdminMatchRow = {
    matchId: 'm',
    status: 'live',
    visibility: 'public',
    playedAt: '2026-12-20T10:00:00Z',
    teams: null,
    tournament: null,
    events: 0,
    lastBallAt: null,
    lock: null,
    help: false,
    refused: false,
    hidden: false,
  };

  it('names each problem in words', () => {
    expect(matchNotes(row)).toEqual([]);
    expect(matchNotes({ ...row, help: true, refused: true, lock: 'idle', hidden: true })).toEqual([
      'Asked for help',
      'Refused ball',
      'Phone quiet',
      'Hidden',
    ]);
  });
});
