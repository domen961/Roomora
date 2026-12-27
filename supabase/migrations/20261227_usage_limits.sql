-- Protects the AI budget. Only the server (service role) can use anything in this file.
-- Run this BEFORE the app version that needs it goes online: without it no pictures are made.

-- How often something was used in a period. `key` never contains a readable IP address.
create table if not exists public.usage_counts (
  key    text        not null,
  starts timestamptz not null,
  uses   integer     not null,
  primary key (key, starts)
);

-- One Gen Point buys one ticket: a few pictures of the same photo (the first one, the free second
-- try, and repeats when something went wrong).
create table if not exists public.picture_tickets (
  id            uuid        primary key,
  merchant_id   text        not null,
  pictures_left integer     not null,
  created_at    timestamptz not null default now()
);

alter table public.usage_counts    enable row level security;
alter table public.picture_tickets enable row level security;
revoke all on public.usage_counts, public.picture_tickets from anon, authenticated;
grant  all on public.usage_counts, public.picture_tickets to service_role;

-- Counts one use against each limit: [{"key": "...", "max": 10, "seconds": 3600}, ...].
-- Returns the key of the first limit that is reached, or null when the use is allowed.
create or replace function public.count_use(p_limits jsonb)
returns text language plpgsql set search_path = '' as $$
declare
  l jsonb;
  s integer;
begin
  for l in select * from jsonb_array_elements(p_limits) loop
    s := (l->>'seconds')::integer;
    if (l->>'max')::integer < 1 then return l->>'key'; end if;   -- 0 switches it off
    insert into public.usage_counts as c (key, starts, uses)
      values (l->>'key', to_timestamp(floor(extract(epoch from now()) / s) * s), 1)
      on conflict (key, starts) do update set uses = c.uses + 1 where c.uses < (l->>'max')::integer;
    if not found then return l->>'key'; end if;
  end loop;
  return null;
end $$;

-- Takes one point and creates the ticket, both or neither. Asking again with the same ticket is
-- free, so a phone that lost the answer can repeat the question.
create or replace function public.buy_ticket(p_shop text, p_ticket uuid, p_pictures integer)
returns text language plpgsql set search_path = '' as $$
begin
  insert into public.picture_tickets (id, merchant_id, pictures_left)
    values (p_ticket, p_shop, p_pictures) on conflict (id) do nothing;
  if not found then
    perform 1 from public.picture_tickets where id = p_ticket and merchant_id = p_shop;
    return case when found then 'ok' else 'bad_ticket' end;
  end if;

  update public.merchants set gen_points_balance = gen_points_balance - 1
    where id::text = p_shop and gen_points_balance > 0;
  if not found then
    delete from public.picture_tickets where id = p_ticket;
    return 'no_points';
  end if;

  begin
    insert into public.gen_point_transactions (merchant_id, amount, type)
      select id, -1, 'room_placement' from public.merchants where id::text = p_shop;
  exception when others then
    raise warning 'point history: %', sqlerrm;   -- never a reason to refuse a picture
  end;
  return 'ok';
end $$;

-- Uses one picture of a ticket. False when it is unknown, used up or older than 3 hours.
create or replace function public.use_ticket(p_ticket uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.picture_tickets set pictures_left = pictures_left - 1
    where id = p_ticket and pictures_left > 0 and created_at > now() - interval '3 hours';
  return found;
end $$;

-- The AI refused to make the picture, which costs nothing.
create or replace function public.return_picture(p_ticket uuid)
returns void language sql set search_path = '' as $$
  update public.picture_tickets set pictures_left = pictures_left + 1 where id = p_ticket;
$$;

-- Runs every night.
create or replace function public.clear_usage()
returns void language sql set search_path = '' as $$
  delete from public.usage_counts    where starts     < now() - interval '2 days';
  delete from public.picture_tickets where created_at < now() - interval '2 days';
$$;

revoke execute on function public.count_use(jsonb), public.buy_ticket(text, uuid, integer),
  public.use_ticket(uuid), public.return_picture(uuid), public.clear_usage() from public, anon, authenticated;
grant execute on function public.count_use(jsonb), public.buy_ticket(text, uuid, integer),
  public.use_ticket(uuid), public.return_picture(uuid), public.clear_usage() to service_role;
