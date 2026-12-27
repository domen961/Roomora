-- Shops could change every field of their own record, also their points, plan and admin status.
-- All or nothing: if any line fails, nothing is changed.
begin;

-- What a signed-in shop may write. The row rule "merchants_self" (only its own record) stays.
-- No deleting: a new record would come with new free points.
revoke insert, update, delete, truncate on public.merchants from public, anon, authenticated;
grant insert (id, shop_name)          on public.merchants to authenticated;
grant update (shop_name, site_domain) on public.merchants to authenticated;

-- The points history is written by the server and the functions below.
revoke insert, update, delete, truncate on public.gen_point_transactions from public, anon, authenticated;

-- Is the signed-in user a superadmin? Runs as the owner, so the rules below can use it.
create or replace function public.is_current_superadmin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.merchants where id = auth.uid() and is_superadmin);
$$;

-- A superadmin sees every shop and its points history.
drop policy if exists merchants_superadmin_read on public.merchants;
create policy merchants_superadmin_read on public.merchants
  for select to authenticated using ((select public.is_current_superadmin()));
drop policy if exists transactions_superadmin_read on public.gen_point_transactions;
create policy transactions_superadmin_read on public.gen_point_transactions
  for select to authenticated using ((select public.is_current_superadmin()));

create or replace function public.admin_grant_points(p_shop uuid, p_amount integer, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_current_superadmin() then raise exception 'Only for superadmins' using errcode = '42501'; end if;
  if p_amount is null or p_amount < 1 then raise exception 'The amount must be at least 1'; end if;

  update public.merchants set gen_points_balance = coalesce(gen_points_balance, 0) + p_amount where id = p_shop;
  if not found then raise exception 'Unknown shop'; end if;
  insert into public.gen_point_transactions (merchant_id, amount, type, note)
    values (p_shop, p_amount, 'admin_grant', nullif(trim(p_note), ''));
end $$;

-- Free, Starter and Pro set the balance to the plan's monthly points. "Custom" (tier3) leaves it
-- alone: that amount is negotiated and granted separately.
create or replace function public.admin_set_tier(p_shop uuid, p_tier text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  points   integer := case p_tier when 'free' then 25 when 'tier1' then 300 when 'tier2' then 1000 end;
  new_tier public.merchants.subscription_tier%type;
begin
  if not public.is_current_superadmin() then raise exception 'Only for superadmins' using errcode = '42501'; end if;
  if points is null and p_tier is distinct from 'tier3' then raise exception 'Unknown plan'; end if;

  new_tier := p_tier;
  update public.merchants
    set subscription_tier = new_tier, gen_points_balance = coalesce(points, gen_points_balance) where id = p_shop;
  if not found then raise exception 'Unknown shop'; end if;
  if points is not null then
    insert into public.gen_point_transactions (merchant_id, amount, type, note)
      values (p_shop, points, 'subscription_credit', 'Tier changed to ' || p_tier);
  end if;
end $$;

revoke execute on function public.is_current_superadmin(), public.admin_grant_points(uuid, integer, text),
  public.admin_set_tier(uuid, text) from public, anon;
grant execute on function public.is_current_superadmin(), public.admin_grant_points(uuid, integer, text),
  public.admin_set_tier(uuid, text) to authenticated;

commit;

-- The result to check: what shops may write now, and who is a superadmin.
select 'shops may write' as kind, privilege_type::text || ' ' || column_name::text as name
from information_schema.column_privileges
where table_schema = 'public' and table_name = 'merchants'
  and grantee in ('PUBLIC', 'anon', 'authenticated') and privilege_type in ('INSERT', 'UPDATE')
union all
select 'superadmin', coalesce(shop_name, id::text) from public.merchants where is_superadmin
order by 1, 2;
