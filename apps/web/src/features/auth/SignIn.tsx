import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from './auth-context';
import { GoNext } from './GoNext';
import { callbackUrl } from './redirect';

const input =
  'bg-surface border-line text-ink rounded-button w-full border px-4 py-3 text-base outline-none focus:border-brand';
const primary =
  'bg-brand text-brand-ink rounded-button cut font-display w-full px-4 py-3 text-center text-lg font-bold tracking-wide uppercase disabled:opacity-60';
const secondary =
  'bg-surface border-line text-ink rounded-button flex w-full items-center justify-center gap-3 border-2 px-4 py-3 text-center font-semibold disabled:opacity-60';

type Step = { kind: 'start' } | { kind: 'emailSent'; email: string };

export function SignIn() {
  const auth = useAuth();
  const [step, setStep] = useState<Step>({ kind: 'start' });
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (auth.status === 'signedIn') return <GoNext />;

  if (!supabase) {
    return (
      <Page>
        <p className="text-ink-muted">
          Sign-in is not set up in this build. You can still{' '}
          <Link to="/demo" className="text-brand underline">
            try the demo scorer
          </Link>
          .
        </p>
      </Page>
    );
  }
  const client = supabase;

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    try {
      setError(await action());
    } catch {
      setError('No connection. Check your signal and try again.');
    } finally {
      setBusy(false);
    }
  };

  const google = () =>
    run(async () => {
      const { error: e } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: callbackUrl(window.location.origin) },
      });
      return e ? e.message : null;
    });

  const sendLink = (ev: FormEvent) => {
    ev.preventDefault();
    const address = email.trim();
    void run(async () => {
      const { error: e } = await client.auth.signInWithOtp({
        email: address,
        options: { emailRedirectTo: callbackUrl(window.location.origin), shouldCreateUser: true },
      });
      if (e) return e.message;
      setStep({ kind: 'emailSent', email: address });
      return null;
    });
  };

  const verifyCode = (ev: FormEvent, address: string) => {
    ev.preventDefault();
    void run(async () => {
      const { error: e } = await client.auth.verifyOtp({
        email: address,
        token: code.trim(),
        type: 'email',
      });
      return e
        ? 'That code is wrong or has expired. Check the latest email or ask for a new one.'
        : null;
    });
  };

  return (
    <Page>
      {step.kind === 'start' ? (
        <>
          <h2 className="font-display text-2xl font-bold uppercase">Sign in</h2>
          <button type="button" className={secondary} onClick={() => void google()} disabled={busy}>
            <GoogleMark />
            Continue with Google
          </button>
          <div className="text-ink-muted flex items-center gap-3 text-sm">
            <span className="bg-line h-px flex-1" />
            or
            <span className="bg-line h-px flex-1" />
          </div>
          <form className="flex flex-col gap-3" onSubmit={sendLink}>
            <label
              className="text-ink-muted text-sm font-bold tracking-wide uppercase"
              htmlFor="email"
            >
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              className={input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button type="submit" className={primary} disabled={busy}>
              Email me a sign-in link
            </button>
          </form>
        </>
      ) : (
        <form className="flex flex-col gap-3" onSubmit={(ev) => verifyCode(ev, step.email)}>
          <h2 className="font-display text-2xl font-bold uppercase">Check your email</h2>
          <p className="text-ink-muted">
            We sent a link to <span className="text-ink font-medium">{step.email}</span>. Open it on
            this phone, or type the code from the email here.
          </p>
          <label
            className="text-ink-muted text-sm font-bold tracking-wide uppercase"
            htmlFor="code"
          >
            Code
          </label>
          <input
            id="code"
            className={`${input} font-score tracking-widest`}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6,8}"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button type="submit" className={primary} disabled={busy}>
            Sign in with code
          </button>
          <button
            type="button"
            className="text-brand text-sm underline"
            onClick={() => {
              setStep({ kind: 'start' });
              setCode('');
              setError(null);
            }}
          >
            Use a different email
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-wicket text-sm">
          {error}
        </p>
      )}
    </Page>
  );
}

const REASONS = [
  'Works with no signal at the ground',
  'Every format and local rule, set once',
  'A live link for WhatsApp, the points table and NRR',
];

/** A broadcast-style band with why to sign in, and the form on a card beside it. */
function Page({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col">
      <section className="bg-panel text-panel-ink relative overflow-hidden lg:flex lg:flex-1 lg:items-center">
        <span
          aria-hidden="true"
          className="bg-brand pointer-events-none absolute inset-y-0 -right-24 w-72 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
        />
        <div className="relative mx-auto grid w-full max-w-[85rem] gap-8 px-6 py-8 lg:grid-cols-[minmax(0,1fr)_28rem] lg:items-center lg:gap-16 lg:px-10 lg:py-16">
          <div className="flex flex-col gap-4">
            <Link to="/" className="font-display text-panel-ink text-xl font-bold">
              Cricoraa
            </Link>
            <span className="bg-accent text-accent-ink font-display self-start px-2.5 py-0.5 text-sm font-bold tracking-widest uppercase">
              Free for every scorer
            </span>
            <h1 className="font-display text-4xl leading-none font-extrabold tracking-wide uppercase lg:text-6xl">
              Score every ball.
              <br />
              Run the whole tournament.
            </h1>
            <ul className="flex flex-col gap-2">
              {REASONS.map((reason) => (
                <li key={reason} className="flex items-center gap-3">
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    className="text-panel-brand shrink-0"
                  >
                    <path d="M5 12l5 5L20 7" />
                  </svg>
                  {reason}
                </li>
              ))}
            </ul>
          </div>
          <div className="bg-surface text-ink border-line rounded-card flex flex-col gap-4 border p-6">
            {children}
          </div>
        </div>
      </section>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 p-6">
        <Link
          to="/demo"
          className="bg-surface border-line rounded-card flex items-center gap-3 border p-4"
        >
          <span
            aria-hidden="true"
            className="bg-brand text-brand-ink cut flex size-11 shrink-0 items-center justify-center"
          >
            ▶
          </span>
          <span className="flex flex-col">
            <span className="font-display text-lg font-bold uppercase">
              Try the demo scorer first
            </span>
            <span className="text-ink-muted text-sm">
              Tap through a match without signing in. Nothing is saved.
            </span>
          </span>
        </Link>
        <Link to="/privacy" className="text-ink-muted text-center text-sm underline">
          Privacy
        </Link>
      </div>
    </main>
  );
}

/** Google's "G" in its own colours, as Google's brand rules ask: a file, so no colours here. */
function GoogleMark() {
  return <img src="/google-g.svg" alt="" width="18" height="18" />;
}
