import { describe, expect, it } from 'vitest';
import { readFlags } from './theme';

describe('readFlags', () => {
  it('defaults to Broadcast', () => {
    expect(readFlags({})).toEqual({ defaultTheme: 'broadcast' });
  });

  it('reads the build variable', () => {
    expect(readFlags({ VITE_DEFAULT_THEME: 'clubhouse' })).toEqual({ defaultTheme: 'clubhouse' });
    expect(readFlags({ VITE_DEFAULT_THEME: 'nope' }).defaultTheme).toBe('broadcast');
  });
});
