-- Profession pixel characters for profiles and children.
alter table public.profiles drop constraint profiles_avatar_icon_check;
alter table public.profiles
  add constraint profiles_avatar_icon_check check (avatar_icon in (
    'gift', 'bell', 'candy-cane', 'snowflake', 'cookie', 'gem',
    'rocket', 'puzzle', 'candy', 'heart', 'star',
    'gingerbread-boy', 'gingerbread-girl', 'snowman', 'reindeer', 'elf',
    'penguin', 'bear', 'angel', 'nutcracker',
    'baker', 'engineer', 'computer-engineer', 'electrical-engineer', 'mechanic', 'scientist', 'astronaut'
  ));

alter table public.family_children drop constraint family_children_avatar_icon_check;
alter table public.family_children
  add constraint family_children_avatar_icon_check check (avatar_icon in (
    'gingerbread-boy', 'gingerbread-girl', 'snowman', 'reindeer', 'elf',
    'penguin', 'bear', 'angel', 'nutcracker',
    'baker', 'engineer', 'computer-engineer', 'electrical-engineer', 'mechanic', 'scientist', 'astronaut'
  ));
