import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTRAST_PAIRS, STYLE_TOKEN_NAMES, THEMES, TOKEN_NAMES } from './index';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/** The variables a theme's block sets, by name. */
function themeTokens(theme: string): Record<string, string> {
  const start = css.indexOf(`[data-theme='${theme}']`);
  expect(start, `no block for ${theme}`).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries(
    [...body.matchAll(/--cr-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]),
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
  it.each(THEMES)('%s defines every colour and style token', (theme) => {
    const tokens = themeTokens(theme);
    for (const name of [...TOKEN_NAMES, ...STYLE_TOKEN_NAMES]) {
      expect(tokens, `${theme} is missing --cr-${name}`).toHaveProperty(name);
    }
  });

  it.each(THEMES)('%s colours are #rrggbb (or transparent for a tab)', (theme) => {
    const tokens = themeTokens(theme);
    for (const name of TOKEN_NAMES) {
      const value = tokens[name]!;
      if (name === 'tab-on' || name === 'tab-on-line') {
        expect(value).toMatch(/^(#[0-9a-f]{6}|transparent)$/i);
      } else {
        expect(value, `--cr-${name}`).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it.each(THEMES)('%s text stays readable on its background (WCAG AA)', (theme) => {
    const tokens = themeTokens(theme);
    for (const { text, on, min } of CONTRAST_PAIRS) {
      const background = tokens[on] === 'transparent' ? tokens.surface! : tokens[on]!;
      const ratio = contrast(tokens[text]!, background);
      expect(ratio, `${theme}: ${text} on ${on} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(
        min,
      );
    }
  });
});
