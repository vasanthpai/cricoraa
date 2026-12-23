import { describe, expect, it } from 'vitest';
import { chooseLook, type LookInput } from './early-look';

const base: LookInput = {
  search: '',
  savedTheme: null,
  savedMode: null,
  prefersDark: false,
  defaultTheme: 'broadcast',
  picker: false,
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

  it('chooses the theme from a link, then the picker, then the default', () => {
    expect(chooseLook({ ...base, search: '?theme=floodlight' }).theme).toBe('floodlight');
    expect(chooseLook({ ...base, savedTheme: 'clubhouse' }).theme).toBe('broadcast');
    expect(chooseLook({ ...base, savedTheme: 'clubhouse', picker: true }).theme).toBe('clubhouse');
  });

  it('ignores names that are not themes, even ones every object has', () => {
    expect(chooseLook({ ...base, search: '?theme=toString', picker: true }).theme).toBe(
      'broadcast',
    );
    expect(chooseLook({ ...base, savedTheme: 'neon', picker: true }).theme).toBe('broadcast');
  });

  it('runs on its own, as the script in index.html does', () => {
    // The page inlines the function's source; it must not depend on anything around it.
    const inlined = new Function(`return (${chooseLook.toString()})`)() as typeof chooseLook;
    expect(inlined({ ...base, prefersDark: true })).toEqual({ theme: 'broadcast', mode: 'dark' });
  });
});
