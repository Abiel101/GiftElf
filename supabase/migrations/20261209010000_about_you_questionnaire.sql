alter table public.ideas
  add column prompt text not null default 'other'
    check (
      prompt in ('interests', 'hobbies', 'books', 'gift_clues', 'other')
    );
