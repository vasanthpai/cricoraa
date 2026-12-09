import { describe, expect, it } from 'vitest';
import { formatOf, resultOf, scrubUrl, telemetrySettings, wantsNoTracking } from './telemetry';

const keys = { sentryDsn: 'https://k@o1.ingest.sentry.io/1', posthogKey: 'phc_x' };

describe('telemetrySettings', () => {
  it('reports errors and usage from staging and production when the keys are set', () => {
    for (const appEnv of ['staging', 'production'] as const) {
      expect(telemetrySettings({ appEnv, ...keys, doNotTrack: false })).toEqual({
        errors: true,
        analytics: true,
      });
    }
  });

  it('sends nothing from local dev, previews or e2e builds', () => {
    for (const appEnv of ['local', 'preview'] as const) {
      expect(telemetrySettings({ appEnv, ...keys, doNotTrack: false })).toEqual({
        errors: false,
        analytics: false,
      });
    }
  });

  it('stays off for whichever key is missing', () => {
    expect(
      telemetrySettings({
        appEnv: 'production',
        sentryDsn: undefined,
        posthogKey: 'phc_x',
        doNotTrack: false,
      }),
    ).toEqual({ errors: false, analytics: true });
    expect(
      telemetrySettings({
        appEnv: 'production',
        sentryDsn: keys.sentryDsn,
        posthogKey: '',
        doNotTrack: false,
      }),
    ).toEqual({ errors: true, analytics: false });
  });

  it('respects Do Not Track: no usage analytics, but anonymous error reports still go', () => {
    expect(telemetrySettings({ appEnv: 'production', ...keys, doNotTrack: true })).toEqual({
      errors: true,
      analytics: false,
    });
  });
});

describe('wantsNoTracking', () => {
  it('reads Do Not Track and Global Privacy Control', () => {
    expect(wantsNoTracking({ doNotTrack: '1' })).toBe(true);
    expect(wantsNoTracking({ globalPrivacyControl: true })).toBe(true);
    expect(wantsNoTracking({ doNotTrack: '0' })).toBe(false);
    expect(wantsNoTracking({ doNotTrack: null })).toBe(false);
  });
});

describe('scrubUrl', () => {
  it('drops the query and fragment, where sign-in links carry tokens', () => {
    expect(scrubUrl('https://cricoraa.app/auth/callback#access_token=abc&refresh_token=d')).toBe(
      'https://cricoraa.app/auth/callback',
    );
    expect(scrubUrl('https://cricoraa.app/auth/callback?code=xyz')).toBe(
      'https://cricoraa.app/auth/callback',
    );
    expect(scrubUrl('/m/123?theme=clubhouse')).toBe('/m/123');
  });

  it('leaves plain paths and non-strings alone', () => {
    expect(scrubUrl('https://cricoraa.app/m/123')).toBe('https://cricoraa.app/m/123');
    expect(scrubUrl(undefined)).toBeUndefined();
  });
});

describe('event properties', () => {
  it('describe the format by its shape, never by a name someone typed', () => {
    expect(formatOf({ oversPerInnings: 5, playersPerSide: 6 })).toBe('5 overs, 6 a side');
    expect(formatOf({ oversPerInnings: null, playersPerSide: 11 })).toBe(
      'unlimited overs, 11 a side',
    );
  });

  it('name the kind of result only', () => {
    expect(resultOf({ kind: 'win', winner: 'home', margin: { type: 'runs', runs: 12 } })).toBe(
      'win by runs',
    );
    expect(resultOf({ kind: 'tie' })).toBe('tie');
    expect(resultOf({ kind: 'noResult' })).toBe('no result');
  });
});
