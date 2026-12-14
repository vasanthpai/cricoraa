-- Logos and details for tournaments, teams and players, with private team contacts.
-- Plan: docs/plans/v0.2-league.md ("Logos and details"); ADR 0018.

-- ─── Details ─────────────────────────────────────────────────────────────────
-- Images are stored as paths in the `images` bucket, never as links, so a page can only show
-- pictures uploaded here. The path starts with the row's own id. teams.logo_url was never used.
alter table public.teams
  add column logo_path text
    check (logo_path ~ '^teams/[^/]+/[^/]+$' and split_part(logo_path, '/', 2) = id::text),
  -- Data, not a design token: shown as a ring around the badge, never behind or as text.
  add column colour text check (colour ~ '^#[0-9a-f]{6}$'),
  add column home_ground text check (char_length(home_ground) <= 120);

alter table public.tournaments
  add column logo_path text
    check (logo_path ~ '^tournaments/[^/]+/[^/]+$' and split_part(logo_path, '/', 2) = id::text),
  add column banner_path text
    check (banner_path ~ '^tournaments/[^/]+/[^/]+$' and split_part(banner_path, '/', 2) = id::text),
  add column organizer_name text check (char_length(organizer_name) <= 80),
  add column ball_type text check (ball_type in ('tennis', 'heavyTennis', 'tape', 'leather', 'other')),
  add column prizes text check (char_length(prizes) <= 500),
  add column rules_notes text check (char_length(rules_notes) <= 2000);

alter table public.players
  add column role text check (role in ('batter', 'bowler', 'allRounder', 'keeper')),
  add column jersey_number int check (jersey_number between 0 and 999),
  -- `not valid`: the column is old and had no limit; new values are checked.
  add constraint players_bowling_style check (
    bowling_style in (
      'rightFast', 'rightMedium', 'offSpin', 'legSpin',
      'leftFast', 'leftMedium', 'leftOrthodox', 'leftWristSpin'
    )
  ) not valid;

-- The usual captain. On the squad row, so a captain is always in the squad and removing the
-- player also removes the captaincy. Each match still records its own captain.
alter table public.team_players add column is_captain boolean not null default false;
create unique index team_players_one_captain on public.team_players (team_id) where is_captain;

create policy "team_players: team owner updates" on public.team_players
  for update using (
    exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
  );

-- Makes one squad player the captain, or nobody (null), in one transaction.
create function public.set_captain(p_team_id uuid, p_player_id uuid default null) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.teams where id = p_team_id and owner_id = auth.uid()) then
    raise exception 'Only the team''s owner can choose the captain' using errcode = '42501';
  end if;
  update public.team_players set is_captain = false where team_id = p_team_id and is_captain;
  if p_player_id is not null then
    update public.team_players set is_captain = true
      where team_id = p_team_id and player_id = p_player_id;
    if not found then
      raise exception 'The captain must be in the squad' using errcode = '22023';
    end if;
  end if;
end;
$$;

-- ─── Private contacts ────────────────────────────────────────────────────────
-- A separate table because `teams` is readable by everyone.
create table public.team_contacts (
  team_id uuid primary key references public.teams (id) on delete cascade,
  name text check (char_length(name) <= 80),
  phone text check (phone ~ '^[0-9+() -]{5,20}$'),
  updated_at timestamptz not null default now()
);

alter table public.team_contacts enable row level security;

create policy "team_contacts: team owner only" on public.team_contacts
  for all to authenticated
  using (exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid()))
  with check (exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid()));

-- ─── Images ──────────────────────────────────────────────────────────────────
-- Public to read by exact link (names are random), so logos load without signing in. No SVG:
-- it can carry scripts.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('images', 'images', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- True for teams/<id>/<random>.<ext> and tournaments/<id>/<random>.<ext> of the caller's own.
create function public.owns_image(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_name ~ '^(teams|tournaments)/[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg|webp)$'
    and case split_part(p_name, '/', 1)
      when 'teams' then exists (
        select 1 from public.teams t
        where t.id::text = split_part(p_name, '/', 2) and t.owner_id = auth.uid()
      )
      else exists (
        select 1 from public.tournaments t
        where t.id::text = split_part(p_name, '/', 2) and t.owner_id = auth.uid()
      )
    end;
$$;

-- Replacing an image uploads a new file and deletes the old one, so there is no update policy.
-- Deleting through the API needs the select policy too; nobody can list other people's files.
create policy "images: owner uploads" on storage.objects
  for insert to authenticated with check (bucket_id = 'images' and public.owns_image(name));
create policy "images: owner lists" on storage.objects
  for select to authenticated using (bucket_id = 'images' and public.owns_image(name));
create policy "images: owner deletes" on storage.objects
  for delete to authenticated using (bucket_id = 'images' and public.owns_image(name));
