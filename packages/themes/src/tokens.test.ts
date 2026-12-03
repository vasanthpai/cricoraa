import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOKEN_NAMES } from './index';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

describe('design tokens', () => {
  it('the default theme defines every token', () => {
    for (const name of TOKEN_NAMES) {
      expect(css).toContain(`--cr-${name}:`);
    }
  });

  it('every theme block defines every colour token', () => {
    const blocks = css.split(/\[data-theme='/).slice(1);
    const fullThemes = blocks.filter((b) => !b.includes('data-mode'));
    for (const block of fullThemes) {
      const body = block.slice(block.indexOf('{'), block.indexOf('}'));
      for (const name of TOKEN_NAMES) {
        expect(body, `theme block missing --cr-${name}`).toContain(`--cr-${name}:`);
      }
    }
  });
});
