import { z } from 'zod';

/**
 * How many errors Sentry has open from the last day, for the System health tab. The token stays on
 * the server, and only the count comes back: error titles could hold something personal.
 */
export const ErrorsRequestSchema = z.object({
  action: z.literal('errors'),
  environment: z.enum(['local', 'preview', 'staging', 'production']),
});
export type ErrorsRequest = z.infer<typeof ErrorsRequestSchema>;

export type NewErrors =
  | { kind: 'notConnected' }
  /** Sentry didn't answer, or refused the token. */
  | { kind: 'unreachable'; status: number | null }
  /** `more`: Sentry lists 100 at most. */
  | { kind: 'counted'; count: number; more: boolean };

export type ErrorsResponse = { ok: true; errors: NewErrors } | { ok: false; message: string };

export type SentrySettings = {
  token?: string | undefined;
  org?: string | undefined;
  project?: string | undefined;
  /** Organizations stored in the EU answer on https://de.sentry.io. */
  url?: string | undefined;
};

const LIMIT = 100;
const TIMEOUT_MS = 8_000;

export async function handleErrors(
  body: unknown,
  isAdmin: boolean,
  { token, org, project, url }: SentrySettings,
  fetchFn: typeof fetch,
): Promise<{ status: number; body: ErrorsResponse }> {
  if (!isAdmin) {
    return { status: 403, body: { ok: false, message: 'Only a platform admin can do this.' } };
  }
  const parsed = ErrorsRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { ok: false, message: 'Bad request.' } };
  const answer = (errors: NewErrors) => ({ status: 200, body: { ok: true as const, errors } });
  if (!token || !org || !project) return answer({ kind: 'notConnected' });

  const query = new URLSearchParams({
    project,
    environment: parsed.data.environment,
    query: 'is:unresolved',
    statsPeriod: '24h',
    limit: String(LIMIT),
  });
  const base = (url || 'https://sentry.io').replace(/\/+$/, '');
  try {
    const response = await fetchFn(
      `${base}/api/0/organizations/${encodeURIComponent(org)}/issues/?${query}`,
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    if (!response.ok) return answer({ kind: 'unreachable', status: response.status });
    const issues: unknown = await response.json();
    if (!Array.isArray(issues)) return answer({ kind: 'unreachable', status: null });
    return answer({ kind: 'counted', count: issues.length, more: issues.length >= LIMIT });
  } catch {
    return answer({ kind: 'unreachable', status: null });
  }
}
