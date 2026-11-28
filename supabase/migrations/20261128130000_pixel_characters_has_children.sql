-- Pixel characters can be used as profile icons and child icons.
alter table public.profiles drop constraint profiles_avatar_icon_check;
alter table public.profiles
  add constraint profiles_avatar_icon_check check (avatar_icon in (
    'gift', 'bell', 'candy-cane', 'snowflake', 'cookie', 'gem',
    'rocket', 'puzzle', 'candy', 'heart', 'star',
    'gingerbread-boy', 'gingerbread-girl', 'snowman', 'reindeer', 'elf',
    'penguin', 'bear', 'angel', 'nutcracker'
  ));

alter table public.family_children drop constraint family_children_avatar_icon_check;
alter table public.family_children
  add constraint family_children_avatar_icon_check check (avatar_icon in (
    'gingerbread-boy', 'gingerbread-girl', 'snowman', 'reindeer', 'elf',
    'penguin', 'bear', 'angel', 'nutcracker'
  ));

-- Answer to "Do you have children?"; null until the user answers.
alter table public.profiles add column has_children boolean;
grant update (has_children) on public.profiles to authenticated;
