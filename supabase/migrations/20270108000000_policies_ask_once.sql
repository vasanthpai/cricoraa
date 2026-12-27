-- Policies ask who the user is once per query, not once per row (plans/lists-squads-and-speed.md,
-- PR 7; Supabase's database advisor `auth_rls_initplan`). `auth.uid()` written bare in a policy
-- runs for every row the query reads; `(select auth.uid())` runs once. Who may read or change
-- what is exactly the same.
--
-- Rewritten here, keeping each policy's name and command: invites (managers read the squad
-- link), match_players (creator manages), matches (create, creator removes unstarted fixture,
-- creator updates), players (insert own, team or the player updates), profiles (read own,
-- update own), support_requests (read), team_players (team owner updates, the player leaves),
-- teams (insert own), tournament_teams (owner adds own teams), tournaments (create own, owner
-- updates). The CI step "Database advisors" keeps new policies the same way.

do $$
declare
  p record;
  v_wrap constant text := '(select auth.uid())';
begin
  for p in
    select tablename, policyname, qual, with_check from pg_policies
    where schemaname = 'public'
      and (qual ~ 'auth\.uid\(\)' or with_check ~ 'auth\.uid\(\)')
  loop
    -- Only bare calls: one already inside a select is left as it is.
    if coalesce(p.qual, '') ~* 'select auth\.uid\(\)' or coalesce(p.with_check, '') ~* 'select auth\.uid\(\)' then
      continue;
    end if;
    if p.qual is not null then
      execute format('alter policy %I on public.%I using (%s)', p.policyname, p.tablename,
        regexp_replace(p.qual, 'auth\.uid\(\)', v_wrap, 'g'));
    end if;
    if p.with_check is not null then
      execute format('alter policy %I on public.%I with check (%s)', p.policyname, p.tablename,
        regexp_replace(p.with_check, 'auth\.uid\(\)', v_wrap, 'g'));
    end if;
  end loop;
end;
$$;
