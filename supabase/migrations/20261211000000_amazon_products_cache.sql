create table public.amazon_products (
  asin text primary key check (asin ~ '^[A-Z0-9]{10}$'),
  name text,
  price numeric check (price is null or price >= 0),
  currency text,
  image_url text,
  images text[] not null default array[]::text[],
  description text,
  method text not null check (method = 'canopy'),
  updated_at timestamptz not null default pg_catalog.now()
);

alter table public.amazon_products enable row level security;
revoke all on public.amazon_products from public, anon, authenticated;
grant select, insert, update on public.amazon_products to service_role;

create table public.amazon_product_rate_limits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0)
);

alter table public.amazon_product_rate_limits enable row level security;
revoke all on public.amazon_product_rate_limits from public, anon, authenticated;
grant select, insert, update on public.amazon_product_rate_limits to service_role;

create or replace function public.consume_amazon_product_rate_limit(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allowed boolean;
begin
  if p_user_id is null then
    return false;
  end if;

  insert into public.amazon_product_rate_limits as rate_limit (
    user_id,
    window_started_at,
    request_count
  )
  values (p_user_id, pg_catalog.clock_timestamp(), 1)
  on conflict (user_id) do update
  set
    window_started_at = case
      when rate_limit.window_started_at <= pg_catalog.clock_timestamp() - interval '1 minute'
        then pg_catalog.clock_timestamp()
      else rate_limit.window_started_at
    end,
    request_count = case
      when rate_limit.window_started_at <= pg_catalog.clock_timestamp() - interval '1 minute'
        then 1
      else rate_limit.request_count + 1
    end
  returning request_count <= 10 into v_allowed;

  return v_allowed;
end;
$$;

revoke all on function public.consume_amazon_product_rate_limit(uuid)
  from public, anon, authenticated;
grant execute on function public.consume_amazon_product_rate_limit(uuid)
  to service_role;
