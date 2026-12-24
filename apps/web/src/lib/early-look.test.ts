import { describe, expect, it } from 'vitest';
import { chooseLook, type LookInput } from './early-look';

const base: LookInput = {
  search: '',
  siteTheme: null,
  savedMode: null,
  prefersDark: false,
  defaultTheme: 'broadcast',
  modes: { broadcast: ['light', 'dark'], floodlight: ['dark'], clubhouse: ['light'] },
};

describe('chooseLook', () => {
  it("follows the phone's setting when nobody has chosen", () => {
    expect(chooseLook(base)).toEqual({ theme: 'broadcast', mode: 'light' });
    expect(chooseLook({ ...base, prefersDark: true })).toEqual({
      theme: 'broadcast',
      mode: 'dark',
    });
  });

  it("puts the person's choice above the phone's setting", () => {
    expect(chooseLook({ ...base, prefersDark: true, savedMode: 'light' }).mode).toBe('light');
    expect(chooseLook({ ...base, savedMode: 'dark' }).mode).toBe('dark');
    expect(chooseLook({ ...base, prefersDark: true, savedMode: 'system' }).mode).toBe('dark');
  });

  it('lets a link preview a mode', () => {
    expect(chooseLook({ ...base, search: '?mode=dark', savedMode: 'light' }).mode).toBe('dark');
    expect(chooseLook({ ...base, search: '?mode=dim' }).mode).toBe('light');
  });

  it('keeps a one-mode theme in its own mode', () => {
    expect(chooseLook({ ...base, defaultTheme: 'floodlight', savedMode: 'light' })).toEqual({
      theme: 'floodlight',
      mode: 'dark',
    });
    expect(chooseLook({ ...base, search: '?theme=clubhouse&mode=dark' })).toEqual({
      theme: 'clubhouse',
      mode: 'light',
    });
  });

  it("chooses the theme from a link, then the admin's choice, then the build's default", () => {
    expect(chooseLook({ ...base, search: '?theme=floodlight', siteTheme: 'clubhouse' }).theme).toBe(
      'floodlight',
    );
    expect(chooseLook({ ...base, siteTheme: 'clubhouse' }).theme).toBe('clubhouse');
    expect(chooseLook(base).theme).toBe('broadcast');
  });

  it("gives the admin's theme its own modes", () => {
    expect(chooseLook({ ...base, siteTheme: 'floodlight', savedMode: 'light' })).toEqual({
      theme: 'floodlight',
      mode: 'dark',
    });
  });

  it('ignores names that are not themes, even ones every object has', () => {
    expect(chooseLook({ ...base, search: '?theme=toString' }).theme).toBe('broadcast');
    // A theme the admin chose that this version of the app no longer has.
    expect(chooseLook({ ...base, siteTheme: 'neon' }).theme).toBe('broadcast');
  });

  it('runs on its own, as the script in index.html does', () => {
    // The page inlines the function's source; it must not depend on anything around it.
    const inlined = new Function(`return (${chooseLook.toString()})`)() as typeof chooseLook;
    expect(inlined({ ...base, prefersDark: true })).toEqual({ theme: 'broadcast', mode: 'dark' });
  });
});
