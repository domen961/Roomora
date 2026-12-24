-- Products that Furora reads from the shop's own page the first time a visitor presses the button.
alter table public.products
  add column if not exists source_url      text,
  add column if not exists source_checks   jsonb,
  add column if not exists source_read_at  timestamptz,
  add column if not exists source_attempts integer not null default 0;

-- The only website allowed to add products to a shop automatically.
alter table public.merchants
  add column if not exists site_domain text;

create index if not exists products_auto_read_idx
  on public.products (merchant_id, source_read_at) where source_url is not null;
