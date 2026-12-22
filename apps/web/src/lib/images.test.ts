import { describe, expect, it } from 'vitest';
import { publicImageUrl } from './image-url';
import { frameFor } from './images';

describe('frameFor', () => {
  it('shrinks a logo to 320 px without cutting anything off', () => {
    expect(frameFor('logo', 4000, 3000)).toEqual({
      source: { x: 0, y: 0, width: 4000, height: 3000 },
      width: 320,
      height: 240,
    });
  });

  it('never makes a small logo bigger', () => {
    expect(frameFor('logo', 64, 64)).toMatchObject({ width: 64, height: 64 });
  });

  it('cuts a banner to 3:1 around the middle', () => {
    expect(frameFor('banner', 3000, 2000)).toEqual({
      source: { x: 0, y: 500, width: 3000, height: 1000 },
      width: 1200,
      height: 400,
    });
    expect(frameFor('banner', 2000, 200)).toEqual({
      source: { x: 700, y: 0, width: 600, height: 200 },
      width: 600,
      height: 200,
    });
  });
  it('cuts covers to the link-preview size', () => {
    expect(frameFor('cover', 4000, 3000)).toEqual({
      source: { x: 0, y: (3000 - 2100) / 2, width: 4000, height: 2100 },
      width: 1200,
      height: 630,
    });
  });
});

it('publicImageUrl points at the public bucket', () => {
  expect(publicImageUrl('https://db.example', 'teams/t1/a.webp')).toBe(
    'https://db.example/storage/v1/object/public/images/teams/t1/a.webp',
  );
});
