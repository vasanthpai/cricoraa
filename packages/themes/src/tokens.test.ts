import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  applyTheme,
  CONTRAST_PAIRS,
  LOOKS,
  STYLE_TOKEN_NAMES,
  sunlightLook,
  themeMode,
  THEME_INFO,
  THEMES,
  TOKEN_NAMES,
} from './index';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/** Each rule in the file: its selectors and the variables it sets. */
const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({
  selectors: m[1]!.split(',').map((selector) => selector.trim()),
  tokens: Object.fromEntries(
    [...m[2]!.matchAll(/--cr-([\w-]+):\s*([^;]+);/g)].map((t) => [t[1]!, t[2]!.trim()]),
  ),
}));

/** The variables a look gets: its theme's block, then its mode's block if the theme has one. */
function themeTokens(theme: string, mode: string): Record<string, string> {
  const own = rules.filter((rule) => rule.selectors.includes(`[data-theme='${theme}']`));
  const forMode = rules.filter((rule) =>
    rule.selectors.includes(`[data-theme='${theme}'][data-mode='${mode}']`),
  );
  expect(own.length + forMode.length, `no block for ${theme}`).toBeGreaterThan(0);
  return Object.assign(
    {},
    ...own.map((rule) => rule.tokens),
    ...forMode.map((rule) => rule.tokens),
  );
}

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('design tokens', () => {
  it.each(LOOKS)('$theme $mode defines every colour and style token', ({ theme, mode }) => {
    const tokens = themeTokens(theme, mode);
    for (const name of [...TOKEN_NAMES, ...STYLE_TOKEN_NAMES]) {
      expect(tokens, `${theme} is missing --cr-${name}`).toHaveProperty(name);
    }
  });

  it.each(LOOKS)(
    '$theme $mode colours are #rrggbb (or transparent for a tab)',
    ({ theme, mode }) => {
      const tokens = themeTokens(theme, mode);
      for (const name of TOKEN_NAMES) {
        const value = tokens[name]!;
        if (name === 'tab-on' || name === 'tab-on-line') {
          expect(value).toMatch(/^(#[0-9a-f]{6}|transparent)$/i);
        } else {
          expect(value, `--cr-${name}`).toMatch(/^#[0-9a-f]{6}$/i);
        }
      }
    },
  );

  it.each(LOOKS)('$theme $mode text stays readable (WCAG AA)', ({ theme, mode }) => {
    const tokens = themeTokens(theme, mode);
    for (const { text, on, min } of CONTRAST_PAIRS) {
      const background = tokens[on] === 'transparent' ? tokens.surface! : tokens[on]!;
      const ratio = contrast(tokens[text]!, background);
      expect(
        ratio,
        `${theme} ${mode}: ${text} on ${on} is ${ratio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(min);
    }
  });
});

describe('modes', () => {
  it('checks Broadcast in both modes and the other themes in their one mode', () => {
    expect(LOOKS).toContainEqual({ theme: 'broadcast', mode: 'light' });
    expect(LOOKS).toContainEqual({ theme: 'broadcast', mode: 'dark' });
    expect(LOOKS).toHaveLength(THEMES.length + 1);
  });

  it('gives a theme the wanted mode only if it has it', () => {
    expect(themeMode('broadcast', 'dark')).toBe('dark');
    expect(themeMode('broadcast')).toBe('light');
    expect(themeMode('floodlight', 'light')).toBe('dark');
    expect(themeMode('clubhouse', 'dark')).toBe('light');
  });

  it('sets the theme and the mode it shows', () => {
    const set: Record<string, string> = {};
    const root = { setAttribute: (name: string, value: string) => (set[name] = value) };
    applyTheme(root, 'broadcast', 'dark');
    expect(set).toEqual({ 'data-theme': 'broadcast', 'data-mode': 'dark' });
    applyTheme(root, 'floodlight', 'light');
    expect(set).toEqual({ 'data-theme': 'floodlight', 'data-mode': 'dark' });
  });

  it('keeps the look in sunlight when the theme has a light mode', () => {
    expect(sunlightLook('broadcast')).toEqual({ theme: 'broadcast', mode: 'light' });
    expect(sunlightLook('matchday')).toEqual({ theme: 'matchday', mode: 'light' });
    expect(sunlightLook('floodlight')).toEqual({ theme: 'clubhouse', mode: 'light' });
  });

  it('describes every theme with at least one mode', () => {
    for (const theme of THEMES) expect(THEME_INFO[theme].modes.length).toBeGreaterThan(0);
  });
});
