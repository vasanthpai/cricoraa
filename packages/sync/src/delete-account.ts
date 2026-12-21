import { z } from 'zod';

/** What the Account page asks the `delete-account` edge function (ADR 0023). */
export const DeleteAccountRequestSchema = z.object({
  /** The word the person typed, so that no stray request deletes anything. */
  confirm: z.literal('DELETE'),
  /** Keep their name in the scorecards, or show "Former player" there. */
  keepName: z.boolean(),
});
export type DeleteAccountRequest = z.infer<typeof DeleteAccountRequestSchema>;

export type DeleteAccountResponse =
  | { ok: true }
  | {
      ok: false;
      code: 'badRequest' | 'signedOut' | 'refused' | 'serverError';
      message: string;
    };

export interface AccountStore {
  /** erase_account: our own data, in one transaction. A message when the database refuses. */
  eraseData(keepName: boolean): Promise<{ refused: string } | null>;
  /** Removes the pictures of deleted teams and tournaments. */
  removeImages(): Promise<void>;
  /** Supabase's soft delete: email, name, Google link and every session. */
  eraseSignIn(): Promise<void>;
  /** clear_erased_sign_ins: the sign-in log, which has the email. */
  clearSignInLog(): Promise<void>;
}

const STATUS = { badRequest: 400, signedOut: 401, refused: 409, serverError: 500 };
const failure = (code: keyof typeof STATUS, message: string) => ({
  status: STATUS[code],
  body: { ok: false, code, message } satisfies DeleteAccountResponse,
});

/**
 * Deletes the signed-in account. Every step can run again, so while the person can still sign in a
 * failure asks them to try again. Pictures and the sign-in log never stop a deletion: what is left
 * of them is cleared by the next one, and `report` tells us.
 */
export async function handleDeleteAccount(
  body: unknown,
  signedIn: boolean,
  store: AccountStore,
  report: (step: string, error: unknown) => void,
): Promise<{ status: number; body: DeleteAccountResponse }> {
  if (!signedIn) return failure('signedOut', 'Sign in to delete your account.');
  const parsed = DeleteAccountRequestSchema.safeParse(body);
  if (!parsed.success) return failure('badRequest', 'Type DELETE to confirm.');

  try {
    const refusal = await store.eraseData(parsed.data.keepName);
    if (refusal) return failure('refused', refusal.refused);
  } catch (error) {
    report('data', error);
    return failure('serverError', 'Nothing was deleted. Try again.');
  }
  await store.removeImages().catch((error: unknown) => report('images', error));
  try {
    await store.eraseSignIn();
  } catch (error) {
    report('sign-in', error);
    return failure('serverError', 'Your sign-in isn’t deleted yet. Try again to finish.');
  }
  await store.clearSignInLog().catch((error: unknown) => report('sign-in log', error));
  return { status: 200, body: { ok: true } };
}
