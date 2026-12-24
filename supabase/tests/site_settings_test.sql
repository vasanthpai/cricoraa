-- Site settings (ADR 0026). Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'organizer@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1');

select is((select count(*)::int from public.site_settings), 1, 'there is one row of settings');
select throws_ok($$ insert into public.site_settings (id) values (false) $$, '23514', null, 'and never a second');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select results_eq($$ select theme, home_layout from public.site_settings $$,
  $$ values ('broadcast'::text, 'tour'::text) $$, 'visitors read the settings, with the defaults');
select throws_ok($$ select updated_by from public.site_settings $$, '42501', null, 'but not who changed them');
select throws_ok($$ select public.admin_set_site_settings('floodlight', 'tour') $$, '42501', null, 'nor change them');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok($$ select public.admin_set_site_settings('floodlight', 'tour') $$, '42501', null, 'an organizer can''t change them');
select throws_ok($$ update public.site_settings set theme = 'floodlight' $$, '42501', null, 'not even by writing to the table');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ update public.site_settings set theme = 'floodlight' $$, '42501', null, 'an admin doesn''t write to the table either');
select lives_ok($$ select public.admin_set_site_settings('floodlight', 'organizer') $$, 'an admin changes them');
select results_eq($$ select theme, home_layout from public.site_settings $$,
  $$ values ('floodlight'::text, 'organizer'::text) $$, 'for everyone');
select throws_ok($$ select public.admin_set_site_settings('neon', 'tour') $$, '23514', null, 'only to a theme the app has');
select throws_ok($$ select public.admin_set_site_settings('broadcast', 'magazine') $$, '23514', null, 'and a home page it has');

select * from finish();
rollback;
