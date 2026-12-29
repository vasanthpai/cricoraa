-- A knockout must end with a team going through, so its own "if a match is tied" setting decides
-- a tie, never the scorer on the day (ADR 0030). League stages keep the format's choice.
-- As in 20261215000000_knockouts.sql, with tieDecidedBy.
create or replace function public.stage_conditions(p_stage_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(s.playing_conditions, t.playing_conditions)
    || case when s.kind = 'knockout' then jsonb_build_object(
         'superOverOnTie', coalesce(s.settings ->> 'ifTied', 'superOver') = 'superOver',
         'tieDecidedBy', 'rules')
       else '{}'::jsonb end
  from public.stages s join public.tournaments t on t.id = s.tournament_id
  where s.id = p_stage_id;
$$;
