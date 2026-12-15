-- Tournament awards: the organizer's confirmed winners (best batter, MVP, their own awards).
-- The app suggests winners from the stats, computed and never stored (ADR 0016); a pick stays
-- next to the suggestion, so a changed pick is visible.

create table public.tournament_awards (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  -- `bestBatter`, `mvp`, … for the app's awards; `custom-…` for the organizer's own.
  award text not null check (award ~ '^(bestBatter|bestBowler|bestFielder|bestStrikeRate|bestEconomy|mostSixes|mvp|custom-[a-z0-9-]{1,40})$'),
  title text not null check (char_length(title) between 1 and 60),
  player_id uuid references public.players (id) on delete set null,
  suggested_player_id uuid references public.players (id) on delete set null,
  note text check (char_length(note) <= 200),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (tournament_id, award)
);

create index tournament_awards_player_idx on public.tournament_awards (player_id);
create index tournament_awards_suggested_idx on public.tournament_awards (suggested_player_id);

alter table public.tournament_awards enable row level security;

-- Whether a player is in one of the tournament's squads.
create function public.in_tournament_squad(p_tournament_id uuid, p_player_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tournament_players tp
    where tp.tournament_id = p_tournament_id and tp.player_id = p_player_id
  );
$$;
revoke execute on function public.in_tournament_squad from public, anon;
grant execute on function public.in_tournament_squad to authenticated;

create policy "tournament_awards: read" on public.tournament_awards
  for select using (public.can_read_tournament(tournament_id));

-- Only the owner gives awards, and only to a player in one of the tournament's squads.
create policy "tournament_awards: owner manages" on public.tournament_awards
  for all using (public.owns_tournament(tournament_id))
  with check (
    public.owns_tournament(tournament_id)
    and (player_id is null or public.in_tournament_squad(tournament_id, player_id))
  );
