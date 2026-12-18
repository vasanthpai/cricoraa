import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { FORM_PAGE } from '../../components/page';
import { ImageField } from '../../components/ImageField';
import { imageUrl } from '../../lib/images';
import { useOnline } from '../../lib/use-online';
import { useAuth } from '../auth/auth-context';
import {
  FormError,
  OfflineNotice,
  PrimaryButton,
  SelectField,
  TextAreaField,
  TextField,
} from '../teams/fields';
import {
  tournamentErrorMessage,
  useSaveDetails,
  useSaveTournamentImage,
  useTournament,
  type TournamentDetails,
} from './api';
import { BALL_TYPES } from './labels';
import { detailsProblems } from './tournament-form';

/** The tournament's logo, banner and details. Everything here shows on the public page. */
export function EditDetails() {
  const { tournamentId = '' } = useParams();
  const auth = useAuth();
  const tournament = useTournament(tournamentId);

  if (tournament.isPending) {
    return <main className="text-ink-muted mx-auto max-w-md p-6">Loading details…</main>;
  }
  const t = tournament.data;
  const isOwner = t && auth.status === 'signedIn' && auth.user.id === t.owner_id;
  if (!isOwner || t.status === 'completed') {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <h1 className="text-2xl font-bold">Can’t edit the details</h1>
        <p className="text-ink-muted">
          {isOwner
            ? 'The tournament is finished. Reopen it to change it.'
            : 'Check your connection. Only the organizer can change it.'}
        </p>
        <Link to={`/tournaments/${tournamentId}`} className="text-brand font-semibold">
          Back to the tournament
        </Link>
      </main>
    );
  }
  return (
    <main className={FORM_PAGE}>
      <header className="flex flex-col gap-1">
        <p className="text-ink-muted text-sm">{t.name}</p>
        <h1 className="text-2xl font-bold">Details</h1>
      </header>
      <OfflineNotice />
      <Images tournament={t} />
      <DetailsForm tournament={t} />
    </main>
  );
}

function Images({ tournament: t }: { tournament: TournamentDetails }) {
  const saveLogo = useSaveTournamentImage(t, 'logo');
  const saveBanner = useSaveTournamentImage(t, 'banner');
  return (
    <>
      <ImageField
        label="Logo"
        hint="A square picture works best."
        hasImage={t.logo_path !== null}
        onSave={(file) => saveLogo.mutateAsync(file)}
      >
        {t.logo_path && (
          <img src={imageUrl(t.logo_path)} alt="Logo" className="size-20 object-contain" />
        )}
      </ImageField>
      <ImageField
        label="Banner"
        hint="A wide picture across the top of the tournament page. It is cut to fit: the middle stays."
        hasImage={t.banner_path !== null}
        onSave={(file) => saveBanner.mutateAsync(file)}
      >
        {t.banner_path && (
          <img src={imageUrl(t.banner_path)} alt="Banner" className="rounded-card w-full" />
        )}
      </ImageField>
    </>
  );
}

function DetailsForm({ tournament: t }: { tournament: TournamentDetails }) {
  const navigate = useNavigate();
  const online = useOnline();
  const save = useSaveDetails(t.id);
  const [form, setForm] = useState({
    name: t.name,
    organizer: t.organizer_name ?? '',
    startsOn: t.starts_on ?? '',
    endsOn: t.ends_on ?? '',
    ground: t.ground ?? '',
    ballType: t.ball_type ?? '',
    prizes: t.prizes ?? '',
    rulesNotes: t.rules_notes ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const back = `/tournaments/${t.id}`;
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: { target: { value: string } }) =>
      setForm({ ...form, [key]: event.target.value }),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const [problem] = Object.values(
      detailsProblems({ ...form, slug: t.slug, visibility: 'public' }),
    );
    if (problem) return setError(problem);
    setError(null);
    const text = (value: string) => value.trim() || null;
    save.mutate(
      {
        name: form.name.trim(),
        organizer_name: text(form.organizer),
        starts_on: form.startsOn || null,
        ends_on: form.endsOn || null,
        ground: text(form.ground),
        ball_type: form.ballType || null,
        prizes: text(form.prizes),
        rules_notes: text(form.rulesNotes),
      },
      {
        onSuccess: () => void navigate(back, { replace: true }),
        onError: (cause) => setError(tournamentErrorMessage(cause, 'save the details')),
      },
    );
  };

  return (
    <form onSubmit={submit} aria-label="Details" className="flex flex-col gap-4" noValidate>
      <TextField label="Tournament name" {...field('name')} autoComplete="off" />
      <TextField
        label="Organized by"
        {...field('organizer')}
        maxLength={80}
        placeholder="Your club, committee or name"
        autoComplete="off"
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Starts on" type="date" {...field('startsOn')} />
        <TextField label="Ends on" type="date" {...field('endsOn')} />
      </div>
      <TextField label="Ground" {...field('ground')} maxLength={120} autoComplete="off" />
      <SelectField label="Ball" empty="Not set" options={BALL_TYPES} {...field('ballType')} />
      <TextAreaField label="Prizes" {...field('prizes')} maxLength={500} rows={3} />
      <TextAreaField label="Rules and notes" {...field('rulesNotes')} maxLength={2000} rows={6} />
      <p className="text-ink-muted text-sm">
        {t.visibility === 'public'
          ? 'Anyone with the tournament link can see all of this. Don’t put phone numbers here.'
          : 'This tournament is private: only you can see its page.'}{' '}
        A changed ground applies to matches you add from now on.
      </p>
      <FormError message={error} />
      <div className="flex gap-3">
        <Link
          to={back}
          replace
          className="border-line rounded-button border px-4 py-3 font-semibold"
        >
          Cancel
        </Link>
        <div className="flex flex-1 flex-col">
          <PrimaryButton type="submit" disabled={!online || save.isPending}>
            {save.isPending ? 'Saving…' : 'Save details'}
          </PrimaryButton>
        </div>
      </div>
    </form>
  );
}
