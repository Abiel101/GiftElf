begin;

insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-000000000601', 'tree-owner-test@example.invalid', '{"display_name":"Owner"}'),
  ('00000000-0000-0000-0000-000000000602', 'tree-member-one-test@example.invalid', '{"display_name":"Member One"}'),
  ('00000000-0000-0000-0000-000000000603', 'tree-member-two-test@example.invalid', '{"display_name":"Member Two"}'),
  ('00000000-0000-0000-0000-000000000604', 'other-tree-owner-test@example.invalid', '{"display_name":"Other Owner"}')
on conflict (id) do nothing;

insert into public.families (id, name, year, created_by)
values
  (
    '00000000-0000-0000-0000-000000000611',
    'Invite delegate test',
    extract(year from current_date)::integer,
    '00000000-0000-0000-0000-000000000601'
  ),
  (
    '00000000-0000-0000-0000-000000000612',
    'Separate tree test',
    extract(year from current_date)::integer,
    '00000000-0000-0000-0000-000000000604'
  );

insert into public.family_members (family_id, user_id, role)
values
  ('00000000-0000-0000-0000-000000000611', '00000000-0000-0000-0000-000000000601', 'owner'),
  ('00000000-0000-0000-0000-000000000611', '00000000-0000-0000-0000-000000000602', 'member'),
  ('00000000-0000-0000-0000-000000000611', '00000000-0000-0000-0000-000000000603', 'member'),
  ('00000000-0000-0000-0000-000000000612', '00000000-0000-0000-0000-000000000604', 'owner');

insert into public.family_invite_secrets (
  family_id,
  invite_code,
  invite_code_expires_at
)
values
  (
    '00000000-0000-0000-0000-000000000611',
    'INVITEDELEGATETEST',
    now() + interval '30 days'
  ),
  (
    '00000000-0000-0000-0000-000000000612',
    'SEPARATETREETEST',
    now() + interval '30 days'
  );

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000601',
  true
);
select public.set_family_invite_delegate(
  '00000000-0000-0000-0000-000000000611'::uuid,
  '00000000-0000-0000-0000-000000000602'::uuid
);

do $$
begin
  if (
    select count(*)
    from public.family_members
    where family_id = '00000000-0000-0000-0000-000000000611'
      and can_invite
  ) <> 1 then
    raise exception 'A family must have at most one invite delegate.';
  end if;
  if not public.can_manage_family_invites(
    '00000000-0000-0000-0000-000000000611'::uuid
  ) then
    raise exception 'The assigned delegate cannot manage family invites.';
  end if;
end;
$$;

select set_config(
  'request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000602',
  true
);

do $$
declare
  v_error text;
begin
  if (select count(*) from public.family_invite_secrets) <> 1 then
    raise exception 'The invite delegate cannot read their family invite.';
  end if;

  begin
    perform public.set_family_invite_delegate(
      '00000000-0000-0000-0000-000000000611'::uuid,
      '00000000-0000-0000-0000-000000000603'::uuid
    );
  exception when others then
    get stacked diagnostics v_error = message_text;
  end;
  if v_error <> 'Only the family owner can assign an invite delegate.' then
    raise exception 'A non-owner was able to assign an invite delegate.';
  end if;
end;
$$;

select set_config(
  'request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000601',
  true
);
select public.set_family_invite_delegate(
  '00000000-0000-0000-0000-000000000611'::uuid,
  '00000000-0000-0000-0000-000000000603'::uuid
);

select set_config(
  'request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000602',
  true
);
do $$
begin
  if (select count(*) from public.family_invite_secrets) <> 0 then
    raise exception 'A former delegate can still read family invite secrets.';
  end if;
end;
$$;

select set_config(
  'request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000603',
  true
);
do $$
begin
  if (select count(*) from public.family_invite_secrets) <> 1 then
    raise exception 'The newly assigned delegate cannot read the family invite.';
  end if;
  if public.can_manage_family_invites(
    '00000000-0000-0000-0000-000000000612'::uuid
  ) then
    raise exception 'A delegate can manage invitations for an unrelated tree.';
  end if;
end;
$$;

rollback;
