import { describe, expect, it } from 'vitest';
import { readSiteSettings } from './site-settings';

describe('readSiteSettings', () => {
  it('reads the row', () => {
    expect(
      readSiteSettings({
        theme: 'floodlight',
        home_layout: 'organizer',
        updated_at: '2026-12-24T10:00:00Z',
      }),
    ).toEqual({ theme: 'floodlight', homeLayout: 'organizer', updatedAt: '2026-12-24T10:00:00Z' });
  });

  it('keeps its own defaults when there is no row', () => {
    expect(readSiteSettings(null)).toEqual({ theme: null, homeLayout: 'tour', updatedAt: null });
  });

  it("ignores names this version of the app doesn't have", () => {
    const settings = readSiteSettings({ theme: 'neon', home_layout: 'magazine' });
    expect(settings.theme).toBeNull();
    expect(settings.homeLayout).toBe('tour');
  });
});
