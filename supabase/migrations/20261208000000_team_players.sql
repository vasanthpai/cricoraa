-- Squads: which players belong to which team. A separate table because in local cricket the
-- same player often turns out for more than one team.
create table public.team_players (
  team_id uuid not null references public.teams (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (team_id, player_id)
);

create index team_players_player_idx on public.team_players (player_id);
create index teams_owner_idx on public.teams (owner_id);
create index players_owner_idx on public.players (owner_id);

alter table public.team_players enable row level security;

-- Squads are public like team and player names; only the team's owner changes them.
create policy "team_players: read" on public.team_players for select using (true);
create policy "team_players: team owner adds" on public.team_players
  for insert with check (
    exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
  );
create policy "team_players: team owner removes" on public.team_players
  for delete using (
    exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
  );

-- Nicknames had no limit; `not valid` leaves any existing rows alone but checks new ones.
alter table public.players
  add constraint players_nickname_length check (char_length(nickname) <= 40) not valid;
