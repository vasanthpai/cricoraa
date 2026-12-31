import type { MatchResult } from '@cricoraa/engine';
import type { PlayingConditions } from '@cricoraa/schema';
import type { PostHog } from 'posthog-js';
import type * as SentryModule from '@sentry/react';
import { matchPath } from 'react-router';
import type { Metric } from 'web-vitals';
import { env, type AppEnv } from './env';

/**
 * Error reports (Sentry) and product analytics (PostHog). Both stay off unless the build is
 * staging or production and its key is set, so local dev and e2e never send anything. Neither
 * library is loaded until it is turned on. Nothing personal is sent: no names, emails or
 * user ids, and links lose their query and fragment, where sign-in tokens travel.
 * What is collected is listed on the privacy page; keep the two in step.
 */

/** Every product event, with the only properties it may carry. */
export type TelemetryEvents = {
  match_created: { format: string };
  /** Sent once per completed over, not per ball. */
  ball_scored: { format: string; over: number };
  match_completed: { format: string; result: string };
  sync_failed: { reason: string };
  /**
   * How fast the page was on a real phone (Core Web Vitals), once per measure and page load.
   * `page` is the route pattern, never the address: no ids, slugs or invite tokens.
   */
  web_vital: {
    metric: Metric['name'];
    value: number;
    rating: Metric['rating'];
    page: string;
    /** The browser's guess of the network: 'slow-2g', '2g', '3g' or '4g'. */
    network: string | null;
  };
  share_clicked: {
    what:
      | 'liveLink'
      | 'summaryCard'
      | 'tournamentLink'
      | 'tournamentCard'
      | 'playerCard'
      | 'inviteLink'
      | 'blogPost';
  };
};

export function telemetrySettings(input: {
  appEnv: AppEnv;
  sentryDsn: string | undefined;
  posthogKey: string | undefined;
  doNotTrack: boolean;
}): { errors: boolean; analytics: boolean } {
  const deployed = input.appEnv === 'staging' || input.appEnv === 'production';
  return {
    errors: deployed && !!input.sentryDsn,
    // Error reports carry nothing personal, so they still go; usage analytics don't.
    analytics: deployed && !!input.posthogKey && !input.doNotTrack,
  };
}

export function wantsNoTracking(nav: {
  doNotTrack?: string | null;
  globalPrivacyControl?: boolean;
}): boolean {
  return nav.doNotTrack === '1' || nav.globalPrivacyControl === true;
}

/** The format by its shape: a conditions name is free text an organizer may have typed. */
export function formatOf(c: Pick<PlayingConditions, 'oversPerInnings' | 'playersPerSide'>): string {
  const overs = c.oversPerInnings === null ? 'unlimited overs' : `${c.oversPerInnings} overs`;
  return `${overs}, ${c.playersPerSide} a side`;
}

export function resultOf(result: MatchResult): string {
  if (result.kind === 'win') return `win by ${result.margin.type}`;
  return result.kind === 'tie' ? 'tie' : 'no result';
}

/** The app's pages, as in App.tsx; a test keeps the two in step. */
export const PAGES = [
  '/',
  '/matches',
  '/matches/new',
  '/matches/:matchId',
  '/matches/:matchId/score',
  '/tournaments',
  '/tournaments/new',
  '/tournaments/:tournamentId',
  '/tournaments/:tournamentId/details',
  '/tournaments/:tournamentId/structure',
  '/tournaments/:tournamentId/fixtures/:matchId/start',
  '/sign-in',
  '/auth/callback',
  '/demo',
  '/privacy',
  '/account',
  '/account/delete',
  '/account-deleted',
  '/m/:matchId',
  '/overlay/:matchId',
  '/screen/:matchId',
  '/m/:matchId/card',
  '/t/:slug/poster',
  '/t/:slug',
  '/t/:slug/summary',
  '/p/:playerId',
  '/blog',
  '/blog/:slug',
  '/join/:token',
  '/teams',
  '/teams/:teamId',
  '/admin/:tab?',
  '/admin/:tab/:postId',
] as const;

/** Which page an address is, as its route pattern: "/m/abc" → "/m/:matchId". */
export function pageOf(pathname: string): string {
  return PAGES.find((pattern) => matchPath(pattern, pathname)) ?? 'other';
}

/** A measure as sent: milliseconds as whole numbers, layout shift to three places. */
export function vitalOf(
  metric: Pick<Metric, 'name' | 'value' | 'rating'>,
  page: string,
  network: string | null,
): TelemetryEvents['web_vital'] {
  const value =
    metric.name === 'CLS' ? Math.round(metric.value * 1000) / 1000 : Math.round(metric.value);
  return { metric: metric.name, value, rating: metric.rating, page, network };
}

/** A link without its query and fragment. */
export function scrubUrl<T>(url: T): T {
  return (typeof url === 'string' ? url.replace(/[?#].*$/, '') : url) as T;
}

let sentry: typeof SentryModule | null = null;
let posthog: PostHog | null = null;
// Calls made before the libraries have loaded, sent once they have.
let waiting: (() => void)[] | null = [];

const whenReady = (send: () => void) => (waiting ? waiting.push(send) : send());

/**
 * Starts telemetry once the page has shown and the phone is idle: the two libraries are bigger
 * than the app itself, so they mustn't compete with the first page. Calls made before then wait.
 */
export function startTelemetryWhenIdle(): void {
  const start = () => void startTelemetry();
  const idle = () =>
    'requestIdleCallback' in window
      ? window.requestIdleCallback(start, { timeout: 3000 })
      : setTimeout(start, 1000);
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
}

export async function startTelemetry(): Promise<void> {
  const settings = telemetrySettings({
    appEnv: env.appEnv,
    sentryDsn: import.meta.env.VITE_SENTRY_DSN as string | undefined,
    posthogKey: import.meta.env.VITE_POSTHOG_KEY as string | undefined,
    doNotTrack: wantsNoTracking(navigator as Navigator & { globalPrivacyControl?: boolean }),
  });
  try {
    await Promise.all([settings.errors && startSentry(), settings.analytics && startPostHog()]);
  } finally {
    const queued = waiting ?? [];
    waiting = null;
    queued.forEach((send) => send());
  }
  if (settings.analytics) void measureSpeed();
}

/**
 * Real-phone speed: the page the person landed on, measured by the browser. Loaded late is fine,
 * the browser keeps the timings; the slower measures arrive when the page is hidden.
 */
async function measureSpeed() {
  const vitals = await import('web-vitals');
  const page = pageOf(window.location.pathname);
  const connection = (navigator as Navigator & { connection?: { effectiveType?: string } })
    .connection;
  const send = (metric: Metric) =>
    track('web_vital', vitalOf(metric, page, connection?.effectiveType ?? null));
  vitals.onLCP(send);
  vitals.onINP(send);
  vitals.onCLS(send);
  vitals.onFCP(send);
  vitals.onTTFB(send);
}

async function startSentry() {
  const loaded = await import('@sentry/react');
  loaded.init({
    dsn: import.meta.env.VITE_SENTRY_DSN as string,
    environment: env.appEnv,
    release: __APP_RELEASE__,
    // Collect nothing about the person or their requests; the error and its stack are enough.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    beforeSend(event) {
      if (event.request) {
        event.request.url = scrubUrl(event.request.url);
        delete event.request.query_string;
        delete event.request.cookies;
      }
      return event;
    },
    beforeBreadcrumb(crumb) {
      if (crumb.data) {
        for (const key of ['url', 'from', 'to']) crumb.data[key] = scrubUrl(crumb.data[key]);
      }
      return crumb;
    },
  });
  sentry = loaded;
}

async function startPostHog() {
  const { posthog: loaded } = await import('posthog-js');
  loaded.init(import.meta.env.VITE_POSTHOG_KEY as string, {
    api_host:
      (import.meta.env.VITE_POSTHOG_HOST as string | undefined) || 'https://eu.i.posthog.com',
    // An anonymous random id in browser storage counts returning phones; no cookies.
    persistence: 'localStorage',
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    disable_session_recording: true,
    disable_surveys: true,
    respect_dnt: true,
    person_profiles: 'never',
    before_send(event) {
      if (event?.properties) {
        for (const key of [
          '$current_url',
          '$referrer',
          '$initial_current_url',
          '$initial_referrer',
        ]) {
          if (key in event.properties) event.properties[key] = scrubUrl(event.properties[key]);
        }
      }
      return event;
    },
  });
  loaded.register({ app_env: env.appEnv, release: __APP_RELEASE__ });
  posthog = loaded;
}

/** Reports an error with where it happened and the match, if any. */
export function reportError(error: unknown, context: { where: string; matchId?: string }): void {
  whenReady(() => {
    sentry?.withScope((scope) => {
      scope.setTag('where', context.where);
      if (context.matchId) scope.setTag('match_id', context.matchId);
      if (typeof error === 'string') sentry?.captureMessage(error, 'error');
      else sentry?.captureException(error);
    });
  });
}

export function track<E extends keyof TelemetryEvents>(event: E, props: TelemetryEvents[E]): void {
  whenReady(() => posthog?.capture(event, props));
}
