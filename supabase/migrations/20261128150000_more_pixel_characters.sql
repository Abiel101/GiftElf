-- More pixel characters, including male/female versions ("-f") of jobs.
alter table public.profiles drop constraint profiles_avatar_icon_check;
alter table public.profiles
  add constraint profiles_avatar_icon_check check (avatar_icon in (
    'gift', 'bell', 'candy-cane', 'snowflake', 'cookie', 'gem', 'rocket', 'puzzle', 'candy', 'heart', 'star',
    'gingerbread-boy', 'gingerbread-girl', 'snowman', 'reindeer',
    'elf', 'angel', 'nutcracker', 'grinch',
    'penguin', 'bear', 'dog', 'cat',
    'mouse', 'fox', 'owl', 'panda',
    'bunny', 'frog', 'student', 'college-student',
    'baker', 'engineer', 'computer-engineer', 'electrical-engineer',
    'mechanic', 'scientist', 'astronaut', 'firefighter',
    'student-f', 'college-student-f', 'baker-f', 'engineer-f',
    'computer-engineer-f', 'electrical-engineer-f', 'mechanic-f', 'scientist-f',
    'astronaut-f', 'firefighter-f'
  ));

alter table public.family_children drop constraint family_children_avatar_icon_check;
alter table public.family_children
  add constraint family_children_avatar_icon_check check (avatar_icon in (
    'gingerbread-boy', 'gingerbread-girl', 'snowman', 'reindeer',
    'elf', 'angel', 'nutcracker', 'grinch',
    'penguin', 'bear', 'dog', 'cat',
    'mouse', 'fox', 'owl', 'panda',
    'bunny', 'frog', 'student', 'college-student',
    'baker', 'engineer', 'computer-engineer', 'electrical-engineer',
    'mechanic', 'scientist', 'astronaut', 'firefighter',
    'student-f', 'college-student-f', 'baker-f', 'engineer-f',
    'computer-engineer-f', 'electrical-engineer-f', 'mechanic-f', 'scientist-f',
    'astronaut-f', 'firefighter-f'
  ));
