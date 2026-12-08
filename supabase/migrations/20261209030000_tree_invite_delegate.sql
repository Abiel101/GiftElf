alter table public.family_members
  add column can_invite boolean not null default false,
  add constraint family_members_invite_delegate_members_only
    check (not can_invite or role = 'member');

create unique index family_members_one_invite_delegate_per_family
  on public.family_members (family_id)
  where can_invite;

create or replace function public.can_manage_family_invites(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_family_owner(p_family_id)
    or exists (
      select 1
      from public.family_members as member
      where member.family_id = p_family_id
        and member.user_id = (select auth.uid())
        and member.can_invite
    );
$$;

create or replace function public.set_family_invite_delegate(
  p_family_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1
  from public.families as family
  where family.id = p_family_id
  for update;

  if not found or not public.is_family_owner(p_family_id) then
    raise exception 'Only the family owner can assign an invite delegate.';
  end if;

  if p_user_id is not null and not exists (
    select 1
    from public.family_members as member
    where member.family_id = p_family_id
      and member.user_id = p_user_id
      and member.role = 'member'
  ) then
    raise exception 'Choose a member of this family to invite others.';
  end if;

  update public.family_members
  set can_invite = false
  where family_id = p_family_id and can_invite;

  if p_user_id is not null then
    update public.family_members
    set can_invite = true
    where family_id = p_family_id and user_id = p_user_id;
  end if;
end;
$$;

drop policy "Family owners can read invite secrets"
  on public.family_invite_secrets;
create policy "Family owners and invite delegates can read invite secrets"
  on public.family_invite_secrets for select to authenticated
  using (public.can_manage_family_invites(family_id));

revoke all on function public.can_manage_family_invites(uuid) from public, anon;
revoke all on function public.set_family_invite_delegate(uuid, uuid) from public, anon;
grant execute on function public.can_manage_family_invites(uuid) to authenticated;
grant execute on function public.set_family_invite_delegate(uuid, uuid) to authenticated;
