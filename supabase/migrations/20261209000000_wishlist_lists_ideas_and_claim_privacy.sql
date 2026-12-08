-- Keep items in one yearly list per person and occasion. Existing duplicate
-- lists are consolidated without dropping their gifts or custom categories.
alter table public.wish_lists
  add column year integer,
  add column occasion text not null default 'wishlist';

update public.wish_lists as list
set year = family.year,
    occasion = case
      when list.name ilike '%birthday%' then 'birthday'
      else 'wishlist'
    end
from public.families as family
where family.id = list.family_id;

with ranked_lists as (
  select
    list.id,
    first_value(list.id) over (
      partition by list.family_id, list.owner_id, list.child_id, list.year, list.occasion
      order by list.created_at, list.id
    ) as canonical_id,
    row_number() over (
      partition by list.family_id, list.owner_id, list.child_id, list.year, list.occasion
      order by list.created_at, list.id
    ) as position
  from public.wish_lists as list
),
duplicates as (
  select id, canonical_id
  from ranked_lists
  where position > 1
)
insert into public.wish_list_categories (list_id, family_id, owner_id, name)
select duplicate.canonical_id, category.family_id, category.owner_id, category.name
from duplicates as duplicate
join public.wish_list_categories as category on category.list_id = duplicate.id
on conflict do nothing;

with ranked_lists as (
  select
    list.id,
    first_value(list.id) over (
      partition by list.family_id, list.owner_id, list.child_id, list.year, list.occasion
      order by list.created_at, list.id
    ) as canonical_id,
    row_number() over (
      partition by list.family_id, list.owner_id, list.child_id, list.year, list.occasion
      order by list.created_at, list.id
    ) as position
  from public.wish_lists as list
),
duplicates as (
  select id, canonical_id
  from ranked_lists
  where position > 1
)
update public.gifts as gift
set list_id = duplicate.canonical_id,
    custom_category_id = (
      select target_category.id
      from public.wish_list_categories as old_category
      join public.wish_list_categories as target_category
        on target_category.list_id = duplicate.canonical_id
       and pg_catalog.lower(target_category.name) = pg_catalog.lower(old_category.name)
      where old_category.id = gift.custom_category_id
    )
from duplicates as duplicate
where gift.list_id = duplicate.id;

with ranked_lists as (
  select
    list.id,
    row_number() over (
      partition by list.family_id, list.owner_id, list.child_id, list.year, list.occasion
      order by list.created_at, list.id
    ) as position
  from public.wish_lists as list
)
delete from public.wish_lists as list
using ranked_lists as ranked
where list.id = ranked.id
  and ranked.position > 1;

alter table public.wish_lists
  alter column year set not null,
  add constraint wish_lists_year_check check (year between 1900 and 9999),
  add constraint wish_lists_occasion_check check (
    occasion = pg_catalog.btrim(occasion)
    and char_length(occasion) between 1 and 40
  );

create unique index wish_lists_personal_year_occasion_key
  on public.wish_lists (family_id, owner_id, year, occasion)
  where child_id is null;

create unique index wish_lists_child_year_occasion_key
  on public.wish_lists (family_id, owner_id, child_id, year, occasion)
  where child_id is not null;

create function public.set_wish_list_year()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.year is null then
    select family.year into new.year
    from public.families as family
    where family.id = new.family_id;
  end if;
  return new;
end;
$$;

create trigger wish_lists_set_year
  before insert on public.wish_lists
  for each row execute function public.set_wish_list_year();

create function public.guard_archived_wish_list()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_year integer;
begin
  if pg_catalog.pg_trigger_depth() > 1 then
    return old;
  end if;

  if tg_op = 'UPDATE' and new.year <> old.year then
    raise exception 'Create a new yearly list instead of changing its year.';
  end if;

  v_year := old.year;
  if v_year < pg_catalog.date_part('year', current_date)::integer then
    raise exception 'Past-year lists are read-only.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger wish_lists_archive_guard
  before update or delete on public.wish_lists
  for each row execute function public.guard_archived_wish_list();

create function public.guard_archived_wish_list_item()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_list_id uuid;
  v_year integer;
begin
  if pg_catalog.pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' or tg_op = 'UPDATE' then
    v_list_id := (pg_catalog.to_jsonb(old) ->> 'list_id')::uuid;
  else
    v_list_id := (pg_catalog.to_jsonb(new) ->> 'list_id')::uuid;
  end if;

  select list.year into v_year
  from public.wish_lists as list
  where list.id = v_list_id;

  if v_year is null or v_year < pg_catalog.date_part('year', current_date)::integer then
    raise exception 'Past-year lists are read-only.';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger gifts_archive_guard
  before insert or update or delete on public.gifts
  for each row execute function public.guard_archived_wish_list_item();

create trigger wish_list_categories_archive_guard
  before insert or update or delete on public.wish_list_categories
  for each row execute function public.guard_archived_wish_list_item();

alter table public.gifts
  rename column category to gift_type;
alter table public.gifts
  rename column topic_category to category;

update public.gifts
set category = 'other'
where category is null;

alter table public.gifts
  alter column category set default 'other',
  alter column category set not null;

alter table public.gifts
  add column priority text not null default 'normal'
    check (priority in ('top_pick', 'normal')),
  add column tags text[] not null default '{}'
    check (pg_catalog.cardinality(tags) <= 20),
  add column price_may_be_outdated boolean not null default false;

create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.wish_lists (id) on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 240),
  url text check (url is null or url ~* '^https?://'),
  created_at timestamptz not null default now()
);

alter table public.ideas enable row level security;
grant select, insert, update, delete on public.ideas to authenticated;

create policy "Family members can read list ideas"
  on public.ideas for select to authenticated
  using (
    exists (
      select 1
      from public.wish_lists as list
      where list.id = ideas.list_id
        and public.is_family_member(list.family_id)
    )
  );

create policy "List managers can add ideas"
  on public.ideas for insert to authenticated
  with check (public.can_manage_list(list_id));

create policy "List managers can update ideas"
  on public.ideas for update to authenticated
  using (public.can_manage_list(list_id))
  with check (public.can_manage_list(list_id));

create policy "List managers can delete ideas"
  on public.ideas for delete to authenticated
  using (public.can_manage_list(list_id));

create trigger ideas_archive_guard
  before insert or update or delete on public.ideas
  for each row execute function public.guard_archived_wish_list_item();

-- A single claim row contains status and giver-only details. Owners and
-- approved child guardians are excluded by the RLS helper, not by the UI.
alter table public.claims
  rename column gift_id to item_id;
alter table public.claims
  rename column claimed_by to claimer_id;
alter table public.claims
  add column state text,
  add column note text,
  add column team_up_note text,
  add column target_amount numeric(10, 2);

alter table public.team_ups
  add column note text,
  add column target_amount numeric(10, 2),
  add constraint team_ups_note_check check (
    note is null or char_length(note) <= 500
  ),
  add constraint team_ups_target_amount_check check (
    target_amount is null or target_amount >= 0
  );

update public.claims as claim
set state = case
  when claim.purchased_at is not null then 'purchased'
  when exists (
    select 1 from public.team_ups as team_up
    where team_up.gift_id = claim.item_id and team_up.status = 'open'
  ) then 'team_up'
  else 'claimed'
end;

alter table public.claims
  alter column state set default 'claimed',
  alter column state set not null,
  add constraint claims_state_check check (
    state in ('claimed', 'purchased', 'team_up', 'not_needed')
  ),
  add constraint claims_target_amount_check check (
    target_amount is null or target_amount >= 0
  ),
  add constraint claims_note_check check (
    note is null or char_length(note) <= 500
  ),
  add constraint claims_team_up_note_check check (
    team_up_note is null or char_length(team_up_note) <= 500
  ),
  add constraint claims_purchase_state_check check (
    (state = 'purchased' and purchased_at is not null)
    or (state <> 'purchased' and purchased_at is null)
  ),
  add constraint claims_purchase_proof_state_check check (
    purchase_proof_url is null or state = 'purchased'
  );

drop policy "Members can see claims for other members' gifts" on public.claims;
drop policy if exists "Members can release their own claims" on public.claims;
revoke all on public.claims from anon, authenticated;
grant select on public.claims to authenticated;

create policy "Givers can see claims for items they do not own"
  on public.claims for select to authenticated
  using (
    public.is_family_member(family_id)
    and not public.is_gift_recipient(item_id, (select auth.uid()))
  );

drop policy if exists "Members can see team-ups for other members' gifts"
  on public.team_ups;
drop policy if exists "Invitees can see their team-ups" on public.team_ups;
drop policy if exists "Family members can see team-up members"
  on public.team_up_members;
drop policy if exists "Invitees can see who else is on their team-up"
  on public.team_up_members;

create policy "Givers can see team-ups for items they do not own"
  on public.team_ups for select to authenticated
  using (
    public.is_family_member(family_id)
    and not public.is_gift_recipient(gift_id, (select auth.uid()))
  );

create policy "Givers can see participants for items they do not own"
  on public.team_up_members for select to authenticated
  using (
    public.is_team_up_invitee(team_up_id)
    and exists (
      select 1
      from public.team_ups as team_up
      where team_up.id = team_up_members.team_up_id
        and public.is_family_member(team_up.family_id)
        and not public.is_gift_recipient(team_up.gift_id, (select auth.uid()))
    )
  );

create table public.claim_events (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null,
  family_id uuid not null references public.families (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  child_id uuid references public.family_children (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  item_title text not null,
  event_type text not null check (
    event_type in (
      'claimed', 'purchased', 'released', 'team_up_created',
      'team_up_joined', 'not_needed', 'available', 'item_changed', 'item_removed'
    )
  ),
  note text,
  created_at timestamptz not null default now()
);

create index claim_events_item_created_idx
  on public.claim_events (item_id, created_at desc);

alter table public.claim_events enable row level security;
grant select on public.claim_events to authenticated;

create policy "Givers can read claim history for other people"
  on public.claim_events for select to authenticated
  using (
    public.is_family_member(family_id)
    and recipient_id <> (select auth.uid())
    and (child_id is null or not public.is_child_guardian(child_id))
  );

create table public.claim_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  item_id uuid not null,
  message text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index claim_notifications_recipient_idx
  on public.claim_notifications (recipient_id, created_at desc);

alter table public.claim_notifications enable row level security;
grant select, update on public.claim_notifications to authenticated;

create policy "Recipients can read claim notifications"
  on public.claim_notifications for select to authenticated
  using (recipient_id = (select auth.uid()));

create policy "Recipients can mark claim notifications read"
  on public.claim_notifications for update to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

create function public.record_claim_event(
  p_item_id uuid,
  p_event_type text,
  p_actor_id uuid,
  p_note text default null,
  p_item_title text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family_id uuid;
  v_owner_id uuid;
  v_child_id uuid;
  v_title text;
begin
  select gift.family_id, gift.owner_id, list.child_id, gift.title
  into v_family_id, v_owner_id, v_child_id, v_title
  from public.gifts as gift
  left join public.wish_lists as list on list.id = gift.list_id
  where gift.id = p_item_id;

  if not found and p_item_title is null then
    return;
  end if;

  insert into public.claim_events (
    item_id, family_id, recipient_id, child_id, actor_id,
    item_title, event_type, note
  )
  values (
    p_item_id, v_family_id, v_owner_id, v_child_id, p_actor_id,
    coalesce(p_item_title, v_title), p_event_type, p_note
  );
end;
$$;

create or replace function public.block_child_co_parent_claims()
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
    v_gift_id := new.item_id;
    v_user_id := new.claimer_id;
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
    raise exception 'This item is unavailable for that action.';
  end if;
  return new;
end;
$$;

create or replace function public.claim_gift(p_gift_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family_id uuid;
  v_user_id uuid := auth.uid();
begin
  select gift.family_id into v_family_id
  from public.gifts as gift
  where gift.id = p_gift_id
  for update;

  if not found or v_user_id is null
     or not public.is_family_member(v_family_id)
     or public.is_gift_recipient(p_gift_id, v_user_id) then
    raise exception 'This item is unavailable for that action.';
  end if;

  insert into public.claims (item_id, family_id, claimer_id, state)
  values (p_gift_id, v_family_id, v_user_id, 'claimed')
  on conflict (item_id) do nothing;

  if not found then
    raise exception 'This item is unavailable for that action.';
  end if;

  perform public.record_claim_event(p_gift_id, 'claimed', v_user_id);
end;
$$;

create or replace function public.release_gift_claim(p_gift_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim public.claims%rowtype;
  v_team_up_id uuid;
  v_user_id uuid := auth.uid();
begin
  select claim.* into v_claim
  from public.claims as claim
  where claim.item_id = p_gift_id
  for update;

  if not found or v_user_id is null
     or not public.is_family_member(v_claim.family_id)
     or v_claim.claimer_id <> v_user_id
     or v_claim.state not in ('claimed', 'team_up') then
    raise exception 'This item is unavailable for that action.';
  end if;

  select team_up.id into v_team_up_id
  from public.team_ups as team_up
  where team_up.gift_id = p_gift_id and team_up.status = 'open';

  if v_claim.state = 'team_up' and v_team_up_id is not null then
    delete from public.team_ups where id = v_team_up_id;
  end if;
  delete from public.claims where item_id = p_gift_id;
  perform public.record_claim_event(p_gift_id, 'released', v_user_id);
end;
$$;

create or replace function public.confirm_gift_purchase(
  p_gift_id uuid,
  p_purchase_proof_url text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proof text := pg_catalog.btrim(p_purchase_proof_url);
  v_user_id uuid := auth.uid();
begin
  if v_proof is null or pg_catalog.char_length(v_proof) > 2048
     or v_proof !~* '^https://[^/?#[:space:]]+[^[:space:]]*$' then
    raise exception 'Provide a valid HTTPS purchase-proof link.';
  end if;

  update public.claims as claim
  set state = 'purchased',
      purchased_at = pg_catalog.now(),
      purchase_proof_url = v_proof
  where claim.item_id = p_gift_id
    and claim.claimer_id = v_user_id
    and claim.state = 'claimed'
    and public.is_family_member(claim.family_id)
    and not public.is_gift_recipient(p_gift_id, v_user_id)
    and not exists (
      select 1 from public.team_ups as team_up
      where team_up.gift_id = claim.item_id
    );

  if not found then
    raise exception 'This item is unavailable for that action.';
  end if;

  perform public.record_claim_event(p_gift_id, 'purchased', v_user_id);
end;
$$;

drop function public.create_team_up(uuid);

create function public.create_team_up(
  p_gift_id uuid,
  p_note text default null,
  p_target_amount numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_family_id uuid;
  v_owner_id uuid;
  v_team_up_id uuid;
  v_note text := nullif(pg_catalog.btrim(p_note), '');
begin
  select gift.family_id, gift.owner_id
  into v_family_id, v_owner_id
  from public.gifts as gift
  where gift.id = p_gift_id
  for update;

  if not found or v_user_id is null
     or not public.is_family_member(v_family_id)
     or public.is_gift_recipient(p_gift_id, v_user_id)
     or (v_note is not null and pg_catalog.char_length(v_note) > 500)
     or (p_target_amount is not null and p_target_amount < 0) then
    raise exception 'This item is unavailable for that action.';
  end if;

  if not exists (
    select 1 from public.gifts as gift
    where gift.id = p_gift_id and gift.price >= 60
  ) then
    raise exception 'Team-ups are available for gifts priced at $60 or more.';
  end if;
  if exists (
    select 1 from public.claims as claim where claim.item_id = p_gift_id
  ) then
    raise exception 'This item is unavailable for that action.';
  end if;

  insert into public.team_ups (
    family_id, gift_id, created_by, note, target_amount
  )
  values (v_family_id, p_gift_id, v_user_id, v_note, p_target_amount)
  on conflict (gift_id) do nothing
  returning id into v_team_up_id;

  if v_team_up_id is null then
    raise exception 'This item is unavailable for that action.';
  end if;

  insert into public.team_up_members (team_up_id, user_id, confirmed_at)
  values (v_team_up_id, v_user_id, pg_catalog.now());

  insert into public.claims (
    item_id, family_id, claimer_id, state, team_up_note, target_amount
  )
  values (p_gift_id, v_family_id, v_user_id, 'team_up', v_note, p_target_amount);

  perform public.record_claim_event(p_gift_id, 'team_up_created', v_user_id);
  return v_team_up_id;
end;
$$;

create or replace function public.join_team_up(
  p_team_up_id uuid,
  p_pledge numeric default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gift_id uuid;
  v_family_id uuid;
  v_user_id uuid := auth.uid();
begin
  select team_up.gift_id, team_up.family_id
  into v_gift_id, v_family_id
  from public.team_ups as team_up
  where team_up.id = p_team_up_id
    and team_up.status = 'open'
  for update;

  if not found or v_user_id is null
     or not public.is_family_member(v_family_id)
     or public.is_gift_recipient(v_gift_id, v_user_id)
     or not exists (
       select 1 from public.claims as claim
       where claim.item_id = v_gift_id and claim.state = 'team_up'
     ) then
    raise exception 'This item is unavailable for that action.';
  end if;

  insert into public.team_up_members as existing_member (
    team_up_id, user_id, pledge, confirmed_at
  )
  values (p_team_up_id, v_user_id, p_pledge, pg_catalog.now())
  on conflict (team_up_id, user_id) do update
  set confirmed_at = coalesce(existing_member.confirmed_at, excluded.confirmed_at),
      pledge = excluded.pledge;

  perform public.record_claim_event(v_gift_id, 'team_up_joined', v_user_id);
end;
$$;

create or replace function public.invite_to_team_up(
  p_team_up_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gift_id uuid;
  v_family_id uuid;
begin
  select team_up.gift_id, team_up.family_id
  into v_gift_id, v_family_id
  from public.team_ups as team_up
  where team_up.id = p_team_up_id and team_up.status = 'open'
  for update;

  if not found
     or not public.is_team_up_participant(p_team_up_id)
     or public.is_gift_recipient(v_gift_id, p_user_id)
     or not exists (
       select 1 from public.family_members as member
       where member.family_id = v_family_id and member.user_id = p_user_id
     )
     or not exists (
       select 1 from public.claims as claim
       where claim.item_id = v_gift_id and claim.state = 'team_up'
     ) then
    raise exception 'This item is unavailable for that action.';
  end if;

  insert into public.team_up_members (team_up_id, user_id, confirmed_at)
  values (p_team_up_id, p_user_id, null)
  on conflict (team_up_id, user_id) do nothing;
end;
$$;

create or replace function public.confirm_team_up(p_team_up_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gift_id uuid;
begin
  select team_up.gift_id into v_gift_id
  from public.team_ups as team_up
  join public.team_up_members as member on member.team_up_id = team_up.id
  where team_up.id = p_team_up_id
    and team_up.status = 'open'
    and member.user_id = (select auth.uid())
    and member.confirmed_at is null
  for update of team_up;

  if not found then
    raise exception 'This team-up is unavailable for that action.';
  end if;

  update public.team_up_members
  set confirmed_at = pg_catalog.now()
  where team_up_id = p_team_up_id
    and user_id = (select auth.uid())
    and confirmed_at is null;

  if not found then
    raise exception 'This team-up is unavailable for that action.';
  end if;

  perform public.record_claim_event(
    v_gift_id,
    'team_up_joined',
    (select auth.uid())
  );
end;
$$;

create or replace function public.complete_team_up(
  p_team_up_id uuid,
  p_purchase_proof_url text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family_id uuid;
  v_gift_id uuid;
  v_user_id uuid := auth.uid();
  v_proof text := pg_catalog.btrim(p_purchase_proof_url);
  v_purchased_at timestamptz := pg_catalog.now();
begin
  if v_proof is null or pg_catalog.char_length(v_proof) > 2048
     or v_proof !~* '^https://[^/?#[:space:]]+[^[:space:]]*$' then
    raise exception 'Provide a valid HTTPS purchase-proof link.';
  end if;

  select team_up.family_id, team_up.gift_id
  into v_family_id, v_gift_id
  from public.team_ups as team_up
  where team_up.id = p_team_up_id and team_up.status = 'open'
  for update;

  if not found or v_user_id is null
     or not public.is_family_member(v_family_id)
     or not public.is_team_up_participant(p_team_up_id)
     or public.is_gift_recipient(v_gift_id, v_user_id) then
    raise exception 'This item is unavailable for that action.';
  end if;

  update public.team_ups
  set status = 'funded', purchase_proof_url = v_proof, funded_at = v_purchased_at
  where id = p_team_up_id;

  update public.claims
  set state = 'purchased',
      claimer_id = v_user_id,
      purchased_at = v_purchased_at,
      purchase_proof_url = v_proof
  where item_id = v_gift_id and state = 'team_up';

  if not found then
    raise exception 'This item is unavailable for that action.';
  end if;

  perform public.record_claim_event(v_gift_id, 'purchased', v_user_id);
end;
$$;

create function public.set_gift_not_needed(p_gift_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family_id uuid;
  v_user_id uuid := auth.uid();
  v_note text := nullif(pg_catalog.btrim(p_note), '');
begin
  select gift.family_id into v_family_id
  from public.gifts as gift
  where gift.id = p_gift_id
  for update;

  if not found or v_user_id is null
     or not public.is_family_member(v_family_id)
     or public.is_gift_recipient(p_gift_id, v_user_id)
     or (v_note is not null and pg_catalog.char_length(v_note) > 500) then
    raise exception 'This item is unavailable for that action.';
  end if;

  delete from public.team_ups where gift_id = p_gift_id;

  insert into public.claims (item_id, family_id, claimer_id, state, note)
  values (p_gift_id, v_family_id, v_user_id, 'not_needed', v_note)
  on conflict (item_id) do update
  set claimer_id = excluded.claimer_id,
      state = 'not_needed',
      note = excluded.note,
      team_up_note = null,
      target_amount = null,
      purchased_at = null,
      purchase_proof_url = null;

  perform public.record_claim_event(p_gift_id, 'not_needed', v_user_id, v_note);
end;
$$;

create function public.set_gift_available(p_gift_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_family_id uuid;
begin
  select gift.family_id into v_family_id
  from public.gifts as gift
  where gift.id = p_gift_id
  for update;

  if not found or v_user_id is null
     or not public.is_family_member(v_family_id)
     or public.is_gift_recipient(p_gift_id, v_user_id)
     or not exists (
       select 1 from public.claims as claim
       where claim.item_id = p_gift_id and claim.state = 'not_needed'
     ) then
    raise exception 'This item is unavailable for that action.';
  end if;

  delete from public.claims where item_id = p_gift_id;
  perform public.record_claim_event(p_gift_id, 'available', v_user_id);
end;
$$;

create function public.notify_givers_when_item_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gift_id uuid;
  v_family_id uuid;
  v_owner_id uuid;
  v_child_id uuid;
  v_title text;
  v_event text;
  v_owner_name text;
  v_recipient_id uuid;
begin
  v_gift_id := old.id;
  v_family_id := old.family_id;
  v_owner_id := old.owner_id;
  v_title := old.title;
  v_event := case when tg_op = 'DELETE' then 'item_removed' else 'item_changed' end;

  select list.child_id into v_child_id
  from public.wish_lists as list
  where list.id = old.list_id;

  if tg_op = 'UPDATE' and old is not distinct from new then
    return new;
  end if;

  select profile.display_name into v_owner_name
  from public.profiles as profile
  where profile.id = auth.uid();

  for v_recipient_id in
    select claim.claimer_id
    from public.claims as claim
    where claim.item_id = v_gift_id and claim.state <> 'not_needed'
    union
    select member.user_id
    from public.team_ups as team_up
    join public.team_up_members as member on member.team_up_id = team_up.id
    where team_up.gift_id = v_gift_id
  loop
    if v_recipient_id <> v_owner_id then
      insert into public.claim_notifications (recipient_id, item_id, message)
      values (
        v_recipient_id,
        v_gift_id,
        coalesce(v_owner_name, 'The list owner')
          || case when tg_op = 'DELETE' then ' removed ' else ' changed ' end
          || v_title
      );
    end if;
  end loop;

  if exists (select 1 from public.claims as claim where claim.item_id = v_gift_id) then
    insert into public.claim_events (
      item_id, family_id, recipient_id, child_id, actor_id,
      item_title, event_type
    )
    values (
      v_gift_id, v_family_id, v_owner_id, v_child_id, auth.uid(),
      v_title, v_event
    );
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger gifts_notify_claimers
  before update or delete on public.gifts
  for each row execute function public.notify_givers_when_item_changes();

revoke all on function public.set_wish_list_year() from public, anon;
revoke all on function public.guard_archived_wish_list() from public, anon;
revoke all on function public.guard_archived_wish_list_item() from public, anon;
revoke all on function public.record_claim_event(uuid, text, uuid, text, text) from public, anon;
revoke all on function public.block_child_co_parent_claims() from public, anon;
revoke all on function public.claim_gift(uuid) from public, anon;
revoke all on function public.release_gift_claim(uuid) from public, anon;
revoke all on function public.confirm_gift_purchase(uuid, text) from public, anon;
revoke all on function public.create_team_up(uuid, text, numeric) from public, anon;
revoke all on function public.join_team_up(uuid, numeric) from public, anon;
revoke all on function public.invite_to_team_up(uuid, uuid) from public, anon;
revoke all on function public.confirm_team_up(uuid) from public, anon;
revoke all on function public.complete_team_up(uuid, text) from public, anon;
revoke all on function public.set_gift_not_needed(uuid, text) from public, anon;
revoke all on function public.set_gift_available(uuid) from public, anon;
revoke all on function public.notify_givers_when_item_changes() from public, anon;

grant execute on function public.claim_gift(uuid) to authenticated;
grant execute on function public.release_gift_claim(uuid) to authenticated;
grant execute on function public.confirm_gift_purchase(uuid, text) to authenticated;
grant execute on function public.create_team_up(uuid, text, numeric) to authenticated;
grant execute on function public.join_team_up(uuid, numeric) to authenticated;
grant execute on function public.invite_to_team_up(uuid, uuid) to authenticated;
grant execute on function public.confirm_team_up(uuid) to authenticated;
grant execute on function public.complete_team_up(uuid, text) to authenticated;
grant execute on function public.set_gift_not_needed(uuid, text) to authenticated;
grant execute on function public.set_gift_available(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename = 'ideas'
    ) then
      alter publication supabase_realtime add table public.ideas;
    end if;
    if not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename = 'claim_events'
    ) then
      alter publication supabase_realtime add table public.claim_events;
    end if;
    if not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename = 'claim_notifications'
    ) then
      alter publication supabase_realtime add table public.claim_notifications;
    end if;
  end if;
end;
$$;
