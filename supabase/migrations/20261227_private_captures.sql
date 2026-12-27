-- Photos on their way from a customer's phone to their computer. The old table, room_captures,
-- could be listed by anyone. Here a photo can only be read with its token: a random ID that only
-- the QR code on that computer contains.
-- Safe to run before the new app version is online. Afterwards run 20261227_remove_old_captures.sql.
begin;

create table if not exists public.captures (
  token   text        primary key,
  photo   text,       -- for the computer to make the picture (only when the phone can't)
  result  text,       -- the finished picture
  changed timestamptz not null default clock_timestamp()
);
create index if not exists captures_changed_idx on public.captures (changed);
alter table public.captures enable row level security;
revoke all on public.captures from public, anon, authenticated;

create or replace function public.clear_captures()
returns void language sql security definer set search_path = '' as $$
  delete from public.captures where changed < now() - interval '15 minutes';
$$;

create or replace function public.put_capture(p_token text, p_photo text default null, p_result text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_token !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or p_token is null
     or coalesce(length(p_photo), 0) > 4000000 or coalesce(length(p_result), 0) > 2000000
     or coalesce(p_photo, p_result, '') !~ '^data:image/' then
    raise exception 'Not a picture';
  end if;
  perform public.clear_captures();
  -- Far more than shoppers need; keeps anyone from filling the database.
  if (select count(*) from public.captures) >= 500 then raise exception 'Too busy'; end if;
  insert into public.captures as c (token, photo, result, changed)
    values (p_token, p_photo, p_result, clock_timestamp())
    on conflict (token) do update set photo = excluded.photo, result = excluded.result, changed = excluded.changed;
end $$;

-- What is there for this token, if it changed after `p_since`.
create or replace function public.get_capture(p_token text, p_since timestamptz default null)
returns table (photo text, result text, changed timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.photo, c.result, c.changed from public.captures c
    where c.token = p_token and c.changed > coalesce(p_since, now() - interval '15 minutes')
      and c.changed > now() - interval '15 minutes';
$$;

create or replace function public.drop_capture(p_token text)
returns void language sql security definer set search_path = '' as $$
  delete from public.captures where token = p_token;
$$;

revoke execute on function public.clear_captures() from public, anon, authenticated;
grant  execute on function public.clear_captures() to service_role;
revoke execute on function public.put_capture(text, text, text), public.get_capture(text, timestamptz), public.drop_capture(text) from public;
grant  execute on function public.put_capture(text, text, text), public.get_capture(text, timestamptz), public.drop_capture(text) to anon, authenticated;

commit;
