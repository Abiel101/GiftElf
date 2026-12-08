begin;

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-000000000101', 'wishlist-owner-test@example.invalid', '{"display_name":"Owner"}'),
  ('00000000-0000-0000-0000-000000000102', 'wishlist-giver-test@example.invalid', '{"display_name":"Giver"}')
on conflict (id) do nothing;

insert into public.families (
  id, name, year, invite_code_expires_at, created_by
)
values (
  '00000000-0000-0000-0000-000000000201',
  'Wishlist privacy test',
  extract(year from current_date)::integer,
  current_date + interval '30 days',
  '00000000-0000-0000-0000-000000000101'
);

insert into public.family_members (family_id, user_id, role)
values
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000101', 'owner'),
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000102', 'member');

insert into public.wish_lists (
  id, family_id, owner_id, name, year, occasion
)
values (
  '00000000-0000-0000-0000-000000000301',
  '00000000-0000-0000-0000-000000000201',
  '00000000-0000-0000-0000-000000000101',
  'Owner test list',
  extract(year from current_date)::integer,
  'wishlist'
);

insert into public.gifts (
  id, list_id, family_id, owner_id, title, price
)
values
  (
    '00000000-0000-0000-0000-000000000401',
    '00000000-0000-0000-0000-000000000301',
    '00000000-0000-0000-0000-000000000201',
    '00000000-0000-0000-0000-000000000101',
    'Claimed test item',
    25
  ),
  (
    '00000000-0000-0000-0000-000000000402',
    '00000000-0000-0000-0000-000000000301',
    '00000000-0000-0000-0000-000000000201',
    '00000000-0000-0000-0000-000000000101',
    'Team-up test item',
    75
  );

insert into public.claims (
  item_id, family_id, claimer_id, state
)
values
  (
    '00000000-0000-0000-0000-000000000401',
    '00000000-0000-0000-0000-000000000201',
    '00000000-0000-0000-0000-000000000102',
    'claimed'
  ),
  (
    '00000000-0000-0000-0000-000000000402',
    '00000000-0000-0000-0000-000000000201',
    '00000000-0000-0000-0000-000000000102',
    'team_up'
  );

insert into public.team_ups (id, family_id, gift_id, created_by)
values (
  '00000000-0000-0000-0000-000000000501',
  '00000000-0000-0000-0000-000000000201',
  '00000000-0000-0000-0000-000000000402',
  '00000000-0000-0000-0000-000000000102'
);

insert into public.team_up_members (team_up_id, user_id, confirmed_at)
values (
  '00000000-0000-0000-0000-000000000501',
  '00000000-0000-0000-0000-000000000102',
  now()
);

insert into public.claim_events (
  item_id, family_id, recipient_id, actor_id, item_title, event_type
)
values (
  '00000000-0000-0000-0000-000000000401',
  '00000000-0000-0000-0000-000000000201',
  '00000000-0000-0000-0000-000000000101',
  '00000000-0000-0000-0000-000000000102',
  'Claimed test item',
  'claimed'
);

insert into public.claim_notifications (recipient_id, item_id, message)
values (
  '00000000-0000-0000-0000-000000000102',
  '00000000-0000-0000-0000-000000000401',
  'Owner changed Claimed test item'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);

do $$
begin
  if (select count(*) from public.claims) <> 0 then
    raise exception 'Wishlist owner received claim rows.';
  end if;
  if (select count(*) from public.team_ups) <> 0 then
    raise exception 'Wishlist owner received team-up rows.';
  end if;
  if (select count(*) from public.team_up_members) <> 0 then
    raise exception 'Wishlist owner received team-up participants.';
  end if;
  if (select count(*) from public.claim_events) <> 0 then
    raise exception 'Wishlist owner received claim history.';
  end if;
  if (select count(*) from public.claim_notifications) <> 0 then
    raise exception 'Wishlist owner received claim notifications.';
  end if;
  if has_table_privilege('authenticated', 'public.claims', 'UPDATE') then
    raise exception 'Authenticated users can directly modify claims.';
  end if;
  if exists (
    select 1
    from pg_catalog.pg_views
    where schemaname = 'public'
      and (
        definition ilike '%claims%'
        or definition ilike '%claim_events%'
        or definition ilike '%team_ups%'
      )
  ) then
    raise exception 'A public view exposes claim-related data.';
  end if;
  if exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename in ('claims', 'team_ups', 'team_up_members', 'claim_events')
  ) is false then
    raise exception 'Claim tables are missing from the realtime publication.';
  end if;
end;
$$;

do $$
declare
  v_owner_error text;
  v_claimed_error text;
begin
  begin
    perform public.claim_gift('00000000-0000-0000-0000-000000000401');
  exception when others then
    get stacked diagnostics v_owner_error = message_text;
  end;
  if v_owner_error <> 'This item is unavailable for that action.' then
    raise exception 'Owner claim rejection disclosed item state: %', v_owner_error;
  end if;

  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000102', true);
  begin
    perform public.claim_gift('00000000-0000-0000-0000-000000000401');
  exception when others then
    get stacked diagnostics v_claimed_error = message_text;
  end;
  if v_claimed_error <> v_owner_error then
    raise exception 'Claimed-item rejection differs from the owner rejection.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
update public.gifts
set title = 'Claimed test item updated'
where id = '00000000-0000-0000-0000-000000000401';

do $$
begin
  if (select count(*) from public.claim_notifications) <> 0 then
    raise exception 'Wishlist owner received the private edit notification.';
  end if;
end;
$$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000102', true);

do $$
begin
  if (select count(*) from public.claims) <> 2 then
    raise exception 'A family giver could not read claim state.';
  end if;
  if (
    select count(*)
    from public.claim_events
    where item_id = '00000000-0000-0000-0000-000000000401'
  ) <> 2 then
    raise exception 'A family giver could not read claim and edit history.';
  end if;
  if not exists (
    select 1
    from public.claim_notifications
    where recipient_id = auth.uid()
      and message = 'Owner changed Claimed test item'
  ) then
    raise exception 'The claimer did not receive a private item-change notification.';
  end if;

  perform public.set_gift_not_needed(
    '00000000-0000-0000-0000-000000000401',
    'Already covered'
  );

  if not exists (
    select 1
    from public.claims
    where item_id = '00000000-0000-0000-0000-000000000401'
      and state = 'not_needed'
      and note = 'Already covered'
  ) then
    raise exception 'A family giver could not change claim state.';
  end if;
end;
$$;

rollback;
