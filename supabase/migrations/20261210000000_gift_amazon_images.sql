alter table public.gifts
  add column asin text check (asin is null or asin ~ '^[A-Z0-9]{10}$'),
  add column original_image_url text check (
    original_image_url is null or original_image_url ~* '^https://'
  );

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'gift-images',
  'gift-images',
  true,
  10485760,
  array['image/*']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Gift images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'gift-images');

create policy "Users upload their own gift images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'gift-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users update their own gift images"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'gift-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'gift-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users delete their own gift images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'gift-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
