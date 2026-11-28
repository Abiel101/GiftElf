-- Child appearance
alter table public.family_children
  add column avatar_color text not null default '#ffc94d'
    check (avatar_color ~* '^#[0-9a-f]{6}$'),
  add column avatar_icon text not null default 'gingerbread-boy'
    check (avatar_icon in (
      'gingerbread-boy', 'gingerbread-girl', 'snowman', 'reindeer', 'elf'
    ));

grant update (display_name, avatar_color, avatar_icon)
  on public.family_children to authenticated;

create policy "Members can update their own children"
  on public.family_children for update to authenticated
  using (parent_id = (select auth.uid()) and public.is_family_member(family_id))
  with check (parent_id = (select auth.uid()) and public.is_family_member(family_id));

-- Co-parent claims, approved by the profile creator
create table public.family_child_parents (
  child_id uuid not null references public.family_children (id) on delete cascade,
  family_id uuid not null,
  parent_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'approved')),
  requested_at timestamptz not null default now(),
  primary key (child_id, parent_id),
  foreign key (family_id, parent_id)
    references public.family_members (family_id, user_id) on delete cascade
);

create index family_child_parents_family_idx
  on public.family_child_parents (family_id);

alter table public.family_child_parents enable row level security;
grant select on public.family_child_parents to authenticated;

create policy "Family members can read child parent links"
  on public.family_child_parents for select to authenticated
  using (public.is_family_member(family_id));

create or replace function public.is_child_guardian(p_child_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.family_children as child
    where child.id = p_child_id
      and child.parent_id = (select auth.uid())
  ) or exists (
    select 1
    from public.family_child_parents as link
    where link.child_id = p_child_id
      and link.parent_id = (select auth.uid())
      and link.status = 'approved'
  );
$$;

create or replace function public.can_manage_list(p_list_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.wish_lists as list
    where list.id = p_list_id
      and (
        (list.child_id is null and list.owner_id = (select auth.uid()))
        or (list.child_id is not null and public.is_child_guardian(list.child_id))
      )
  );
$$;

create or replace function public.is_gift_recipient(p_gift_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.gifts as gift
    left join public.wish_lists as list on list.id = gift.list_id
    where gift.id = p_gift_id
      and (
        gift.owner_id = p_user_id
        or exists (
          select 1
          from public.family_child_parents as link
          where link.child_id = list.child_id
            and link.parent_id = p_user_id
            and link.status = 'approved'
        )
      )
  );
$$;

revoke all on function public.is_child_guardian(uuid) from public, anon;
revoke all on function public.can_manage_list(uuid) from public, anon;
revoke all on function public.is_gift_recipient(uuid, uuid) from public, anon;
grant execute on function public.is_child_guardian(uuid) to authenticated;
grant execute on function public.can_manage_list(uuid) to authenticated;
grant execute on function public.is_gift_recipient(uuid, uuid) to authenticated;

create function public.request_child_parent(p_child_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_family_id uuid;
  v_parent_id uuid;
begin
  select child.family_id, child.parent_id
  into v_family_id, v_parent_id
  from public.family_children as child
  where child.id = p_child_id;

  if not found or v_user_id is null or not public.is_family_member(v_family_id) then
    raise exception 'That child profile is unavailable.';
  end if;
  if v_parent_id = v_user_id then
    raise exception 'You already manage this child.';
  end if;

  insert into public.family_child_parents (child_id, family_id, parent_id)
  values (p_child_id, v_family_id, v_user_id)
  on conflict (child_id, parent_id) do nothing;

  if not found then
    raise exception 'You already have a request or link for this child.';
  end if;
end;
$$;

create function public.respond_child_parent_request(
  p_child_id uuid,
  p_parent_id uuid,
  p_approve boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.family_children as child
    where child.id = p_child_id and child.parent_id = (select auth.uid())
  ) then
    raise exception 'Only the person who created this child profile can respond.';
  end if;

  if p_approve then
    update public.family_child_parents
    set status = 'approved'
    where child_id = p_child_id and parent_id = p_parent_id and status = 'pending';
  else
    delete from public.family_child_parents
    where child_id = p_child_id and parent_id = p_parent_id and status = 'pending';
  end if;

  if not found then
    raise exception 'That request is no longer pending.';
  end if;
end;
$$;

-- Cancel a request, leave as a co-parent, or let the creator remove one.
create function public.remove_child_parent(p_child_id uuid, p_parent_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_parent_id <> (select auth.uid()) and not exists (
    select 1 from public.family_children as child
    where child.id = p_child_id and child.parent_id = (select auth.uid())
  ) then
    raise exception 'You cannot change this link.';
  end if;

  delete from public.family_child_parents
  where child_id = p_child_id and parent_id = p_parent_id;
end;
$$;

revoke all on function public.request_child_parent(uuid) from public, anon;
revoke all on function public.respond_child_parent_request(uuid, uuid, boolean) from public, anon;
revoke all on function public.remove_child_parent(uuid, uuid) from public, anon;
grant execute on function public.request_child_parent(uuid) to authenticated;
grant execute on function public.respond_child_parent_request(uuid, uuid, boolean) to authenticated;
grant execute on function public.remove_child_parent(uuid, uuid) to authenticated;

-- Approved co-parents manage a child's lists and gifts
drop policy "Members can create their own wish lists" on public.wish_lists;
drop policy "Members can update their own wish lists" on public.wish_lists;
drop policy "Members can delete their own wish lists" on public.wish_lists;

create policy "Members can create their own wish lists"
  on public.wish_lists for insert to authenticated
  with check (
    public.is_family_member(family_id)
    and (
      (child_id is null and owner_id = (select auth.uid()))
      or (child_id is not null and public.is_child_guardian(child_id))
    )
  );

create policy "Members can update their own wish lists"
  on public.wish_lists for update to authenticated
  using (public.is_family_member(family_id) and public.can_manage_list(id))
  with check (
    public.is_family_member(family_id)
    and (
      (child_id is null and owner_id = (select auth.uid()))
      or (child_id is not null and public.is_child_guardian(child_id))
    )
  );

create policy "Members can delete their own wish lists"
  on public.wish_lists for delete to authenticated
  using (public.is_family_member(family_id) and public.can_manage_list(id));

drop policy "Members can add gifts to their own lists" on public.gifts;
drop policy "Gift owners can update their gifts" on public.gifts;
drop policy "Gift owners can delete their gifts" on public.gifts;

create policy "Members can add gifts to their own lists"
  on public.gifts for insert to authenticated
  with check (public.is_family_member(family_id) and public.can_manage_list(list_id));

create policy "Gift owners can update their gifts"
  on public.gifts for update to authenticated
  using (public.is_family_member(family_id) and public.can_manage_list(list_id))
  with check (public.is_family_member(family_id) and public.can_manage_list(list_id));

create policy "Gift owners can delete their gifts"
  on public.gifts for delete to authenticated
  using (public.is_family_member(family_id) and public.can_manage_list(list_id));

-- Co-parents stay surprised: hide claims and team-ups like the creator
drop policy "Members can see claims for other members' gifts" on public.claims;
drop policy "Members can see team-ups for other members' gifts" on public.team_ups;
drop policy "Family members can see team-up members" on public.team_up_members;

create policy "Members can see claims for other members' gifts"
  on public.claims for select to authenticated
  using (
    public.is_family_member(family_id)
    and not public.is_gift_recipient(claims.gift_id, (select auth.uid()))
  );

create policy "Members can see team-ups for other members' gifts"
  on public.team_ups for select to authenticated
  using (
    public.is_family_member(family_id)
    and not public.is_gift_recipient(team_ups.gift_id, (select auth.uid()))
  );

create policy "Family members can see team-up members"
  on public.team_up_members for select to authenticated
  using (
    exists (
      select 1
      from public.team_ups as team_up
      join public.gifts as gift on gift.id = team_up.gift_id
      where team_up.id = team_up_members.team_up_id
        and public.is_family_member(team_up.family_id)
        and not public.is_gift_recipient(gift.id, (select auth.uid()))
    )
  );

create function public.block_child_co_parent_claims()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gift_id uuid;
  v_user_id uuid;
begin
  if tg_table_name = 'claims' then
    v_gift_id := new.gift_id;
    v_user_id := new.claimed_by;
  elsif tg_table_name = 'team_ups' then
    v_gift_id := new.gift_id;
    v_user_id := new.created_by;
  else
    select team_up.gift_id into v_gift_id
    from public.team_ups as team_up
    where team_up.id = new.team_up_id;
    v_user_id := new.user_id;
  end if;

  if public.is_gift_recipient(v_gift_id, v_user_id) then
    raise exception 'You cannot claim or join a team-up for your own child''s gift.';
  end if;
  return new;
end;
$$;

create trigger claims_block_co_parents
  before insert on public.claims
  for each row execute function public.block_child_co_parent_claims();
create trigger team_ups_block_co_parents
  before insert on public.team_ups
  for each row execute function public.block_child_co_parent_claims();
create trigger team_up_members_block_co_parents
  before insert on public.team_up_members
  for each row execute function public.block_child_co_parent_claims();

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename = 'family_child_parents'
    ) then
    alter publication supabase_realtime add table public.family_child_parents;
  end if;
end;
$$;
