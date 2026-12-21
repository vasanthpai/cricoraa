// delete-account: erases the person who is signed in and keeps the cricket (ADR 0023).
//
// The logic is `handleDeleteAccount` in @cricoraa/sync (tested with Vitest) and the database
// functions in 20261231000000_delete_account.sql. Whose account it is comes from the session,
// never from the request. Nothing personal goes to the function's log.
//
// `pnpm build:functions` bundles the shared code into ../_shared/engine.js before serve/deploy.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleDeleteAccount } from '../_shared/engine.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST')
    return json({ ok: false, code: 'badRequest', message: 'POST only' }, 405);

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const { data } = await userClient.auth.getUser();
    const userId = data.user?.id;

    const store = {
      async eraseData(keepName: boolean) {
        const { error } = await service.rpc('erase_account', {
          p_user_id: userId,
          p_keep_name: keepName,
        });
        if (error?.code === '22023') return { refused: `${error.message}.` };
        if (error) throw error;
        return null;
      },
      async removeImages() {
        const { data: paths, error } = await service.rpc('orphan_images');
        if (error) throw error;
        if (paths.length === 0) return;
        const { error: removeError } = await service.storage.from('images').remove(paths);
        if (removeError) throw removeError;
      },
      async eraseSignIn() {
        // `true`: soft delete. The row stays with a random ID, because matches point to it.
        const { error } = await service.auth.admin.deleteUser(userId!, true);
        if (error) throw error;
      },
      async clearSignInLog() {
        const { error } = await service.rpc('clear_erased_sign_ins');
        if (error) throw error;
      },
    };

    const body = await req.json().catch(() => null);
    const reply = await handleDeleteAccount(
      body,
      userId !== undefined,
      store,
      (step: string, error: unknown) => console.error(`delete-account: ${step}`, error),
    );
    return json(reply.body, reply.status);
  } catch (error) {
    console.error(error);
    return json(
      { ok: false, code: 'serverError', message: 'Something went wrong. Try again.' },
      500,
    );
  }
});
