create table public.wish_list_categories (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null,
  family_id uuid not null,
  owner_id uuid not null,
  name text not null
    check (name = btrim(name) and char_length(name) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (id, list_id),
  foreign key (list_id, family_id, owner_id)
    references public.wish_lists (id, family_id, owner_id)
    on delete cascade
);

create unique index wish_list_categories_list_name_key
  on public.wish_list_categories (list_id, lower(name));

alter table public.gifts
  add column topic_category text check (
    topic_category is null
    or topic_category in (
      'technology',
      'books',
      'toys_games',
      'clothing',
      'home',
      'beauty',
      'sports_outdoors',
      'food_drink',
      'experiences',
      'gift_cards',
      'other'
    )
  ),
  add column custom_category_id uuid,
  add constraint gifts_custom_category_list_fkey
    foreign key (custom_category_id, list_id)
    references public.wish_list_categories (id, list_id)
    on delete set null (custom_category_id);

create index gifts_custom_category_id_idx
  on public.gifts (custom_category_id)
  where custom_category_id is not null;

alter table public.wish_list_categories enable row level security;
grant select, insert, update, delete
  on public.wish_list_categories to authenticated;

create policy "Family members can read wish list categories"
  on public.wish_list_categories for select to authenticated
  using (public.is_family_member(family_id));

create policy "List owners can add wish list categories"
  on public.wish_list_categories for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and public.is_family_member(family_id)
  );

create policy "List owners can update wish list categories"
  on public.wish_list_categories for update to authenticated
  using (
    owner_id = (select auth.uid())
    and public.is_family_member(family_id)
  )
  with check (
    owner_id = (select auth.uid())
    and public.is_family_member(family_id)
  );

create policy "List owners can delete wish list categories"
  on public.wish_list_categories for delete to authenticated
  using (
    owner_id = (select auth.uid())
    and public.is_family_member(family_id)
  );

do $$
begin
  if exists (
    select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime'
  )
    and not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'wish_list_categories'
    ) then
    alter publication supabase_realtime add table public.wish_list_categories;
  end if;
end;
$$;
