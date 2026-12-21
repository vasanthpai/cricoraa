import { describe, expect, it, vi } from 'vitest';
import { handleDeleteAccount, type AccountStore } from '../src';

function setup(overrides: Partial<AccountStore> = {}) {
  const steps: string[] = [];
  const step = (name: string) => async () => {
    steps.push(name);
  };
  const store: AccountStore = {
    eraseData: async (keepName) => {
      steps.push(`data, name ${keepName ? 'kept' : 'removed'}`);
      return null;
    },
    removeImages: step('images'),
    eraseSignIn: step('sign-in'),
    clearSignInLog: step('log'),
    ...overrides,
  };
  return { steps, store, report: vi.fn() };
}
const fails = async () => {
  throw new Error('down');
};
const body = { confirm: 'DELETE', keepName: false };

describe('deleting an account', () => {
  it('erases our data, then the pictures, the sign-in and its log', async () => {
    const { steps, store, report } = setup();
    const reply = await handleDeleteAccount(body, true, store, report);
    expect(reply).toEqual({ status: 200, body: { ok: true } });
    expect(steps).toEqual(['data, name removed', 'images', 'sign-in', 'log']);
    expect(report).not.toHaveBeenCalled();
  });

  it('keeps the name in scorecards when asked', async () => {
    const { steps, store, report } = setup();
    await handleDeleteAccount({ ...body, keepName: true }, true, store, report);
    expect(steps[0]).toBe('data, name kept');
  });

  it.each([
    ['signed out', body, false, 401],
    ['no confirmation', { keepName: false }, true, 400],
    ['another word', { ...body, confirm: 'delete' }, true, 400],
    ['no choice about the name', { confirm: 'DELETE' }, true, 400],
    ['no body', null, true, 400],
  ])('does nothing: %s', async (_case, request, signedIn, status) => {
    const { steps, store, report } = setup();
    expect((await handleDeleteAccount(request, signedIn, store, report)).status).toBe(status);
    expect(steps).toEqual([]);
  });

  it('stops when the database refuses, and says why', async () => {
    const { steps, store, report } = setup({ eraseData: async () => ({ refused: 'An admin.' }) });
    const reply = await handleDeleteAccount(body, true, store, report);
    expect(reply).toEqual({
      status: 409,
      body: { ok: false, code: 'refused', message: 'An admin.' },
    });
    expect(steps).toEqual([]);
  });

  it('keeps the sign-in when our data could not be erased, so they can try again', async () => {
    const { steps, store, report } = setup({ eraseData: fails });
    expect((await handleDeleteAccount(body, true, store, report)).status).toBe(500);
    expect(steps).toEqual([]);
    expect(report).toHaveBeenCalledWith('data', expect.any(Error));
  });

  it('asks to try again when the sign-in could not be erased', async () => {
    const { steps, store, report } = setup({ eraseSignIn: fails });
    const reply = await handleDeleteAccount(body, true, store, report);
    expect(reply.body).toMatchObject({ ok: false, code: 'serverError' });
    expect(steps).toEqual(['data, name removed', 'images']);
  });

  it('is done even when pictures or the log are left for the next deletion', async () => {
    const { steps, store, report } = setup({ removeImages: fails, clearSignInLog: fails });
    expect((await handleDeleteAccount(body, true, store, report)).status).toBe(200);
    expect(steps).toEqual(['data, name removed', 'sign-in']);
    expect(report.mock.calls.map(([step]) => step)).toEqual(['images', 'sign-in log']);
  });
});
