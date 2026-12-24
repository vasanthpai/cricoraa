-- Site settings (ADR 0026): choices the admin makes for everyone, without a new release. One
-- row. Everyone may read it, signed in or not; only a platform admin changes it, through
-- admin_set_site_settings, never by writing to the table.

create table public.site_settings (
  -- Always true: the primary key keeps the table to one row.
  id boolean primary key default true check (id),
  -- The app's theme. The app falls back to its built-in default for a name it doesn't know, so
  -- a theme can be removed from the app before it is removed from this list.
  theme text not null default 'broadcast'
    check (theme in ('broadcast', 'floodlight', 'clubhouse', 'matchday')),
  -- Which home page signed-out visitors see: 'tour' (score it, share it, settle it) or
  -- 'organizer' (run the whole tournament).
  home_layout text not null default 'tour' check (home_layout in ('tour', 'organizer')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table public.site_settings enable row level security;

insert into public.site_settings default values;

-- Readers see the choices, not which admin made them.
revoke all on public.site_settings from public, anon, authenticated;
grant select (theme, home_layout, updated_at) on public.site_settings to anon, authenticated;
create policy "site_settings: anyone reads" on public.site_settings for select using (true);

create function public.admin_set_site_settings(p_theme text, p_home_layout text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can do this' using errcode = '42501';
  end if;
  -- The table's checks reject unknown names.
  update public.site_settings
     set theme = p_theme, home_layout = p_home_layout, updated_at = now(), updated_by = auth.uid()
   where id;
end;
$$;
revoke execute on function public.admin_set_site_settings(text, text) from public, anon;
grant execute on function public.admin_set_site_settings(text, text) to authenticated;
