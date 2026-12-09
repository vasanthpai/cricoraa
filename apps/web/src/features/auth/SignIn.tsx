import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from './auth-context';
import { GoNext } from './GoNext';
import { callbackUrl } from './redirect';

const input =
  'bg-surface border-line text-ink rounded-button w-full border px-4 py-3 text-base outline-none focus:border-brand';
const primary =
  'bg-brand text-brand-ink rounded-button w-full px-4 py-3 text-center font-semibold disabled:opacity-60';
const secondary =
  'bg-surface border-line text-ink rounded-button w-full border px-4 py-3 text-center font-semibold disabled:opacity-60';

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
          <button type="button" className={secondary} onClick={() => void google()} disabled={busy}>
            Continue with Google
          </button>
          <div className="text-ink-muted flex items-center gap-3 text-sm">
            <span className="bg-line h-px flex-1" />
            or
            <span className="bg-line h-px flex-1" />
          </div>
          <form className="flex flex-col gap-3" onSubmit={sendLink}>
            <label className="text-ink-muted text-sm" htmlFor="email">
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
          <h2 className="text-xl font-semibold">Check your email</h2>
          <p className="text-ink-muted">
            We sent a link to <span className="text-ink font-medium">{step.email}</span>. Open it on
            this phone, or type the code from the email here.
          </p>
          <label className="text-ink-muted text-sm" htmlFor="code">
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

function Page({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 p-6">
      <div>
        <h1 className="text-brand text-3xl font-bold">Cricoraa</h1>
        <p className="text-ink-muted mt-1">Sign in to score and save your matches.</p>
      </div>
      {children}
      <Link to="/privacy" className="text-ink-muted text-center text-sm underline">
        Privacy
      </Link>
    </main>
  );
}
