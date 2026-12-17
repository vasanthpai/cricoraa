import { afterEach, describe, expect, it, vi } from 'vitest';
import { inviteErrorMessage, inviteShareText, joinUrl, squadRowAccess } from './invites';

const OWNER = 'owner';
const ASHA = 'asha';

describe('squad row access', () => {
  it('lets the team edit and remove a record it typed in', () => {
    expect(squadRowAccess({ owner_id: OWNER, profile_id: null }, OWNER, true)).toEqual({
      isMe: false,
      joined: false,
      canEdit: true,
      canRemove: true,
      canLeave: false,
      canUnlink: false,
    });
  });

  it('once claimed, only the player edits; the team can unlink a wrong claim or remove', () => {
    const asha = { owner_id: OWNER, profile_id: ASHA };
    expect(squadRowAccess(asha, OWNER, true)).toMatchObject({
      joined: true,
      canEdit: false,
      canRemove: true,
      canUnlink: true,
    });
    expect(squadRowAccess(asha, ASHA, false)).toMatchObject({
      isMe: true,
      canEdit: true,
      canRemove: false,
      canLeave: true,
      canUnlink: false,
    });
  });

  it('a player who joined with a new record owns it; the team removes or unlinks them', () => {
    expect(squadRowAccess({ owner_id: ASHA, profile_id: ASHA }, OWNER, true)).toMatchObject({
      canEdit: false,
      canRemove: true,
      canUnlink: true,
    });
  });

  it('a captain manages records the owner typed in', () => {
    expect(squadRowAccess({ owner_id: OWNER, profile_id: null }, 'kiran', true)).toMatchObject({
      canEdit: true,
      canRemove: true,
    });
  });

  it('visitors and other players change nothing', () => {
    const row = { owner_id: OWNER, profile_id: null };
    expect(squadRowAccess(row, null, false)).toMatchObject({
      canEdit: false,
      canRemove: false,
      canLeave: false,
      canUnlink: false,
    });
    expect(squadRowAccess({ owner_id: OWNER, profile_id: ASHA }, 'bilal', false)).toMatchObject({
      canEdit: false,
      canLeave: false,
    });
  });
});

describe('invite links', () => {
  it('builds the join address and the share text', () => {
    expect(joinUrl('https://cricoraa.app', 'abc_DEF-123')).toBe(
      'https://cricoraa.app/join/abc_DEF-123',
    );
    expect(inviteShareText('Eagles')).toBe('Join Eagles on Cricoraa');
  });
});

describe('invite errors', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the database’s message for a refused invite, written for the player', () => {
    vi.stubGlobal('navigator', { onLine: true });
    expect(
      inviteErrorMessage({ code: '22023', message: 'Someone has already claimed this player' }),
    ).toBe('Someone has already claimed this player');
  });

  it('hides anything else behind a plain message', () => {
    vi.stubGlobal('navigator', { onLine: true });
    expect(inviteErrorMessage({ code: '42501', message: 'permission denied for table x' })).toBe(
      'Couldn’t join. Check your connection and try again.',
    );
    vi.stubGlobal('navigator', { onLine: false });
    expect(inviteErrorMessage(new Error('fetch failed'))).toBe('You’re offline. Connect to join.');
  });
});
