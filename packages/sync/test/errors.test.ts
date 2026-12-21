import { describe, expect, it, vi } from 'vitest';
import { handleErrors } from '../src';

const settings = { token: 'secret-token', org: 'our-org', project: 'our-app' };
const body = { action: 'errors', environment: 'production' };
const sentry = (reply: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(reply), { status }));

describe('new errors in Sentry', () => {
  it('counts them, and gives away neither titles nor the token', async () => {
    const fetchFn = sentry([{ title: 'Lalit broke it' }, { title: 'b' }]);
    const reply = await handleErrors(body, true, settings, fetchFn);
    expect(reply).toEqual({
      status: 200,
      body: { ok: true, errors: { kind: 'counted', count: 2, more: false } },
    });
    const [url, init] = fetchFn.mock.calls[0]!;
    const asked = new URL(url as string);
    expect(asked.origin + asked.pathname).toBe(
      'https://sentry.io/api/0/organizations/our-org/issues/',
    );
    expect(Object.fromEntries(asked.searchParams)).toMatchObject({
      project: 'our-app',
      environment: 'production',
      query: 'is:unresolved',
      statsPeriod: '24h',
    });
    expect(init!.headers).toEqual({ Authorization: 'Bearer secret-token' });
  });

  it('asks the EU address when told to', async () => {
    const fetchFn = sentry([]);
    await handleErrors(body, true, { ...settings, url: 'https://de.sentry.io/' }, fetchFn);
    expect(fetchFn.mock.calls[0]![0]).toMatch(/^https:\/\/de\.sentry\.io\/api\/0\//);
  });

  it('says when the list is cut off', async () => {
    const reply = await handleErrors(body, true, settings, sentry(Array(100).fill({})));
    expect(reply.body).toMatchObject({ errors: { count: 100, more: true } });
  });

  it('asks nothing for others, bad requests or without a token', async () => {
    const fetchFn = sentry([]);
    expect((await handleErrors(body, false, settings, fetchFn)).status).toBe(403);
    expect((await handleErrors({ action: 'errors' }, true, settings, fetchFn)).status).toBe(400);
    expect((await handleErrors(body, true, { ...settings, token: '' }, fetchFn)).body).toEqual({
      ok: true,
      errors: { kind: 'notConnected' },
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('never calls a failure "no errors"', async () => {
    const refused = await handleErrors(body, true, settings, sentry({ detail: 'x' }, 401));
    expect(refused.body).toMatchObject({ errors: { kind: 'unreachable', status: 401 } });
    const odd = await handleErrors(body, true, settings, sentry({}));
    expect(odd.body).toMatchObject({ errors: { kind: 'unreachable' } });
    const down = vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('no network')));
    expect((await handleErrors(body, true, settings, down)).body).toMatchObject({
      errors: { kind: 'unreachable', status: null },
    });
  });
});
