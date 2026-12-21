import { describe, expect, it } from 'vitest';
import { deletionProblem, isConfirmed } from './deletion';

describe('deleting an account', () => {
  it('is confirmed only by the typed word', () => {
    expect(['DELETE', ' delete ', 'Delete'].map(isConfirmed)).toEqual([true, true, true]);
    expect(['', 'DELET', 'DELETE IT', 'yes'].map(isConfirmed)).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('says what went wrong in the server’s words', () => {
    expect(deletionProblem({ ok: true })).toBeNull();
    expect(
      deletionProblem({ ok: false, code: 'refused', message: 'Remove this account first.' }),
    ).toBe('Remove this account first.');
  });

  it('explains a lost reply: the account may be gone already', () => {
    expect(deletionProblem({ ok: false, code: 'signedOut', message: 'Sign in.' })).toMatch(
      /may already be deleted/,
    );
    expect(deletionProblem(null)).toMatch(/Check your connection/);
  });
});
