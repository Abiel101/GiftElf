create table public.about_you_profiles (
  list_id uuid primary key references public.wish_lists (id) on delete cascade,
  content text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.about_you_profiles (list_id, content)
select
  answer.list_id,
  pg_catalog.string_agg(
    case answer.prompt
      when 'interests' then 'What are you into right now?'
      when 'hobbies' then 'What hobbies do you enjoy?'
      when 'books' then 'What kinds of books or stories do you enjoy?'
      when 'gift_clues' then 'What could help someone choose a gift for you?'
      else 'Anything else you would like your family to know?'
    end
      || E'\n'
      || answer.text
      || case
        when answer.url is not null then E'\n' || answer.url
        else ''
      end,
    E'\n\n' order by answer.created_at
  )
from public.ideas as answer
group by answer.list_id;

alter table public.about_you_profiles enable row level security;
grant select, insert, update, delete on public.about_you_profiles to authenticated;

create policy "Family members can read About you profiles"
  on public.about_you_profiles for select to authenticated
  using (
    exists (
      select 1
      from public.wish_lists as list
      where list.id = about_you_profiles.list_id
        and public.is_family_member(list.family_id)
    )
  );

create policy "List managers can add About you profiles"
  on public.about_you_profiles for insert to authenticated
  with check (public.can_manage_list(list_id));

create policy "List managers can update About you profiles"
  on public.about_you_profiles for update to authenticated
  using (public.can_manage_list(list_id))
  with check (public.can_manage_list(list_id));

create policy "List managers can delete About you profiles"
  on public.about_you_profiles for delete to authenticated
  using (public.can_manage_list(list_id));

create trigger about_you_profiles_archive_guard
  before insert or update or delete on public.about_you_profiles
  for each row execute function public.guard_archived_wish_list_item();

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename = 'about_you_profiles'
    ) then
    alter publication supabase_realtime add table public.about_you_profiles;
  end if;
end;
$$;
