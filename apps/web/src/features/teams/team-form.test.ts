import { describe, expect, it } from 'vitest';
import {
  playerDetailsText,
  suggestShortName,
  validateContact,
  validatePlayer,
  validatePlayerDetails,
  validateTeam,
} from './team-form';

describe('suggestShortName', () => {
  it('uses the initials of a name with several words', () => {
    expect(suggestShortName('Royal Strikers')).toBe('RS');
    expect(suggestShortName('  mumbai   street  eleven ')).toBe('MSE');
  });

  it('uses the first letters of a single word', () => {
    expect(suggestShortName('Warriors')).toBe('WAR');
    expect(suggestShortName('XI')).toBe('XI');
  });

  it('never goes over six characters', () => {
    expect(suggestShortName('a b c d e f g h')).toBe('ABCDEF');
  });

  it('keeps digits and skips symbols', () => {
    expect(suggestShortName('Sector 7 Kings')).toBe('S7K');
    expect(suggestShortName('Team & Co.')).toBe('TC');
    expect(suggestShortName('')).toBe('');
  });
});

describe('validateTeam', () => {
  it('accepts a name and trims it', () => {
    expect(validateTeam({ name: '  Royal Strikers ', shortName: ' rs ' })).toEqual({
      ok: true,
      value: { name: 'Royal Strikers', short_name: 'RS' },
    });
  });

  it('stores a missing short name as null', () => {
    expect(validateTeam({ name: 'Warriors', shortName: '  ' })).toEqual({
      ok: true,
      value: { name: 'Warriors', short_name: null },
    });
  });

  it('needs a name of at most 80 characters', () => {
    expect(validateTeam({ name: '   ', shortName: '' })).toEqual({
      ok: false,
      error: 'Enter a team name.',
    });
    expect(validateTeam({ name: 'x'.repeat(81), shortName: '' }).ok).toBe(false);
  });

  it('keeps short names to six characters', () => {
    expect(validateTeam({ name: 'Warriors', shortName: 'WARRIOR' })).toEqual({
      ok: false,
      error: 'Short name: 6 characters at most.',
    });
  });
});

describe('validatePlayer', () => {
  it('accepts a name with an optional nickname', () => {
    expect(validatePlayer({ name: ' Ravi Kumar ', nickname: '' })).toEqual({
      ok: true,
      value: { name: 'Ravi Kumar', nickname: null },
    });
    expect(validatePlayer({ name: 'Ravi', nickname: ' Chotu ' })).toEqual({
      ok: true,
      value: { name: 'Ravi', nickname: 'Chotu' },
    });
  });

  it('needs a name of at most 80 characters', () => {
    expect(validatePlayer({ name: '', nickname: 'Chotu' })).toEqual({
      ok: false,
      error: 'Enter the player’s name.',
    });
    expect(validatePlayer({ name: 'x'.repeat(81), nickname: '' }).ok).toBe(false);
  });

  it('keeps nicknames to 40 characters', () => {
    expect(validatePlayer({ name: 'Ravi', nickname: 'x'.repeat(41) }).ok).toBe(false);
  });
});

describe('player details', () => {
  const empty = { role: '', battingStyle: '', bowlingStyle: '', jerseyNumber: '' };

  it('reads as one short line, leaving out what is not filled in', () => {
    const details = validatePlayerDetails({
      role: 'allRounder',
      battingStyle: 'left',
      bowlingStyle: 'legSpin',
      jerseyNumber: ' 07 ',
    });
    if (!details.ok) throw new Error(details.error);
    expect(playerDetailsText(details.value)).toBe('#7 · All-rounder · Bats left · Leg spin');
    const none = validatePlayerDetails(empty);
    expect(none.ok && playerDetailsText(none.value)).toBe('');
    const duck = validatePlayerDetails({ ...empty, jerseyNumber: '0' });
    expect(duck.ok && playerDetailsText(duck.value)).toBe('#0');
  });

  it('refuses a jersey number that is not one', () => {
    for (const jerseyNumber of ['1000', '-1', 'ten', '1.5']) {
      expect(validatePlayerDetails({ ...empty, jerseyNumber }).ok).toBe(false);
    }
  });
});

describe('validateContact', () => {
  it('takes the usual ways of writing a phone number', () => {
    for (const phone of ['+91 98765 43210', '(080) 2345-6789', '9876543210']) {
      expect(validateContact({ name: ' Ravi ', phone })).toEqual({
        ok: true,
        value: { name: 'Ravi', phone },
      });
    }
  });

  it('can be empty, but not something that can’t be called', () => {
    expect(validateContact({ name: '', phone: ' ' })).toEqual({
      ok: true,
      value: { name: null, phone: null },
    });
    for (const phone of ['call me', '123', '-----', '98765 43210 ext 4']) {
      expect(validateContact({ name: '', phone }).ok).toBe(false);
    }
  });
});
