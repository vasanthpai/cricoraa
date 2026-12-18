import { describe, expect, it } from 'vitest';
import { syncStatus } from './sync-status';

describe('syncStatus', () => {
  it('says synced, waiting or offline in a line', () => {
    expect(syncStatus({ kind: 'synced' }, true).text).toBe('✓ Synced');
    expect(syncStatus({ kind: 'syncing', pending: 1 }, true).text).toBe('⟳ 1 ball waiting');
    expect(syncStatus({ kind: 'offline', pending: 3 }, false)).toMatchObject({
      text: 'Offline · 3 balls waiting, saved on this phone',
      tone: 'waiting',
    });
    expect(syncStatus(undefined, false).text).toBe('Offline · saved on this phone');
  });

  it('turns problems into "tap for details" with the reason', () => {
    const rejected = syncStatus({ kind: 'rejected', seq: 4, message: 'Bad ball.' }, true);
    expect(rejected).toMatchObject({ text: 'Sync problem: tap for details', tone: 'problem' });
    expect(rejected.detail).toMatch(/^The server refused entry 5: Bad ball\./);
  });

  it('says when the match is gone from the server, and that the balls are kept', () => {
    const gone = syncStatus({ kind: 'gone', pending: 6 }, true);
    expect(gone).toMatchObject({ text: 'Not on the server: tap for details', tone: 'problem' });
    expect(gone.detail).toMatch(/isn’t on the server any more.*6 balls are kept on this phone/);
  });

  it('says scoring moved to the other phone, with the balls that can’t be added', () => {
    const held = syncStatus(
      { kind: 'lockHeld', pending: 2, lastSeenAt: null, holder: 'you' },
      true,
    );
    expect(held.text).toBe('Scoring moved to your other phone');
    const support = { kind: 'lockHeld', pending: 0, lastSeenAt: null, holder: 'support' } as const;
    expect(syncStatus(support, true).text).toBe('Scoring moved to Cricoraa support');
    expect(held.detail).toMatch(/2 balls scored here weren’t sent/);
  });
});
