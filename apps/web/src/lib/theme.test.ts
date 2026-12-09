import { describe, expect, it } from 'vitest';
import { chooseTheme, readFlags } from './theme';

const flags = { defaultTheme: 'floodlight', picker: false } as const;

describe('chooseTheme', () => {
  it('uses the default theme from the flag', () => {
    expect(chooseTheme({ search: '', saved: null, flags })).toBe('floodlight');
    expect(
      chooseTheme({ search: '', saved: null, flags: { ...flags, defaultTheme: 'matchday' } }),
    ).toBe('matchday');
  });

  it('lets a ?theme= link preview any theme, even with the picker off', () => {
    expect(chooseTheme({ search: '?theme=clubhouse', saved: null, flags })).toBe('clubhouse');
  });

  it('uses the saved choice only while the picker is on', () => {
    expect(chooseTheme({ search: '', saved: 'matchday', flags })).toBe('floodlight');
    expect(chooseTheme({ search: '', saved: 'matchday', flags: { ...flags, picker: true } })).toBe(
      'matchday',
    );
  });

  it('ignores names that are not themes', () => {
    expect(
      chooseTheme({ search: '?theme=neon', saved: 'classic', flags: { ...flags, picker: true } }),
    ).toBe('floodlight');
  });
});

describe('readFlags', () => {
  it('defaults to Floodlight with the picker off', () => {
    expect(readFlags({})).toEqual({ defaultTheme: 'floodlight', picker: false });
  });

  it('reads the build variables', () => {
    expect(readFlags({ VITE_DEFAULT_THEME: 'clubhouse', VITE_THEME_PICKER: 'on' })).toEqual({
      defaultTheme: 'clubhouse',
      picker: true,
    });
    expect(readFlags({ VITE_DEFAULT_THEME: 'nope' }).defaultTheme).toBe('floodlight');
  });
});
