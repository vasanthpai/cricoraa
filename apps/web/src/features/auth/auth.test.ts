import { describe, expect, it } from 'vitest';
import type { User } from '@supabase/supabase-js';
import { authErrorMessage, clearNext, peekNext, rememberNext, safeNext } from './redirect';
import { displayName, homeWhileChecking, storedUser } from './stored-session';

class MemoryStorage implements Storage {
  private items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(i: number) {
    return [...this.items.keys()][i] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

describe('safeNext', () => {
  it('keeps same-site paths', () => {
    expect(safeNext('/account')).toBe('/account');
    expect(safeNext('/matches/1?tab=card')).toBe('/matches/1?tab=card');
  });

  it('rejects other sites and missing paths', () => {
    for (const bad of ['//evil.example', '/\\evil.example', 'https://evil.example', '', null]) {
      expect(safeNext(bad)).toBe('/');
    }
  });

  it('never loops back to the sign-in pages', () => {
    expect(safeNext('/sign-in')).toBe('/');
    expect(safeNext('/auth/callback')).toBe('/');
  });
});

describe('remember and take the next path', () => {
  it('returns the remembered path until cleared', () => {
    const s = new MemoryStorage();
    rememberNext(s, '/account');
    expect(peekNext(s)).toBe('/account');
    expect(peekNext(s)).toBe('/account');
    clearNext(s);
    expect(peekNext(s)).toBe('/');
  });

  it('never remembers another site', () => {
    const s = new MemoryStorage();
    rememberNext(s, '//evil.example');
    expect(peekNext(s)).toBe('/');
  });
});

describe('authErrorMessage', () => {
  it('is null without an error', () => {
    expect(authErrorMessage(new URLSearchParams('code=abc'))).toBeNull();
  });

  it('explains an expired link', () => {
    const p = new URLSearchParams('error=access_denied&error_code=otp_expired');
    expect(authErrorMessage(p)).toMatch(/expired/);
  });

  it('explains a cancelled Google sign-in', () => {
    expect(authErrorMessage(new URLSearchParams('error=access_denied'))).toMatch(/cancelled/);
  });

  it('falls back to the description from Supabase', () => {
    const p = new URLSearchParams('error=server_error&error_description=Database+error');
    expect(authErrorMessage(p)).toBe('Database error');
  });
});

describe('storedUser', () => {
  it('reads the user from a stored session', () => {
    const raw = JSON.stringify({ access_token: 'x', user: { id: 'u1', email: 'a@b.c' } });
    expect(storedUser(raw)?.id).toBe('u1');
  });

  it('is null for missing or malformed sessions', () => {
    for (const raw of [null, '', 'not json', '{}', '{"user":null}', '{"user":{"id":3}}']) {
      expect(storedUser(raw)).toBeNull();
    }
  });
});

describe('homeWhileChecking', () => {
  // The staging home page flashed the visitor page before the dashboard on every visit.
  it('waits for the dashboard when this phone has a saved sign-in', () => {
    expect(homeWhileChecking(JSON.stringify({ user: { id: 'u1' } }))).toBe('wait');
  });

  it('shows the visitor page at once when it has none', () => {
    expect(homeWhileChecking(null)).toBe('visitor');
    expect(homeWhileChecking('not json')).toBe('visitor');
  });
});

describe('displayName', () => {
  const user = (meta: Record<string, unknown>, email?: string) =>
    ({ id: 'u', user_metadata: meta, email }) as unknown as User;

  it('prefers the Google name, then the email name', () => {
    expect(displayName(user({ full_name: 'Vasantha Pai' }, 'v@x.com'))).toBe('Vasantha Pai');
    expect(displayName(user({}, 'scorer@x.com'))).toBe('scorer');
    expect(displayName(user({}))).toBe('Scorer');
  });
});
