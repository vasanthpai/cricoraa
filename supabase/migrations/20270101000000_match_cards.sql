-- Match cards in link previews (#62): when a public match ends, the scorer's phone uploads a
-- picture of the result to images/matches/<match id>.jpg, and the live link's preview shows it.
-- Fixed name, so a corrected result replaces it. Private matches never get one.

create or replace function public.owns_image(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_name ~ '^matches/[0-9a-f-]{36}\.jpg$' then exists (
      select 1 from public.matches m
      where m.id::text = substring(p_name from 9 for 36)
        and m.visibility = 'public'
        and (m.created_by = auth.uid() or m.assigned_scorer_id = auth.uid())
    )
    else p_name ~ '^(teams|tournaments)/[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg|webp)$'
      and case split_part(p_name, '/', 1)
        when 'teams' then public.is_team_manager(split_part(p_name, '/', 2)::uuid)
        else exists (
          select 1 from public.tournaments t
          where t.id::text = split_part(p_name, '/', 2) and t.owner_id = auth.uid()
        )
      end
  end;
$$;

-- Replacing a match card overwrites it (upsert); team and tournament pictures get new names.
create policy "images: scorer replaces a match card" on storage.objects
  for update to authenticated
  using (bucket_id = 'images' and name like 'matches/%' and public.owns_image(name))
  with check (bucket_id = 'images' and name like 'matches/%' and public.owns_image(name));

-- A match that is gone takes its card with it, at the next account deletion.
create or replace function public.orphan_images() returns setof text
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
   where o.bucket_id = 'images'
     and case split_part(o.name, '/', 1)
       when 'teams' then not exists (
         select 1 from public.teams t where t.id::text = split_part(o.name, '/', 2)
       )
       when 'tournaments' then not exists (
         select 1 from public.tournaments t where t.id::text = split_part(o.name, '/', 2)
       )
       when 'matches' then not exists (
         select 1 from public.matches m where m.id::text = substring(o.name from 9 for 36)
       )
       else false
     end
   order by o.name
   limit 1000;
$$;
