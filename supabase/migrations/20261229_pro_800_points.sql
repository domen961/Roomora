-- Pro is 800 points a month (was 1000). Nothing else changes, and no shop's balance is touched now.
-- Run after 20261227_monthly_points.sql.
begin;

create or replace function public.admin_set_tier(p_shop uuid, p_tier text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  points   integer := case p_tier when 'free' then 25 when 'tier1' then 300 when 'tier2' then 800 end;
  new_tier public.merchants.subscription_tier%type;
begin
  if not public.is_current_superadmin() then raise exception 'Only for superadmins' using errcode = '42501'; end if;
  if points is null and p_tier is distinct from 'tier3' then raise exception 'Unknown plan'; end if;

  new_tier := p_tier;
  update public.merchants
    set subscription_tier = new_tier, gen_points_balance = coalesce(points, gen_points_balance),
        points_renewed_at = now() where id = p_shop;
  if not found then raise exception 'Unknown shop'; end if;
  if points is not null then
    insert into public.gen_point_transactions (merchant_id, amount, type, note)
      values (p_shop, points, 'subscription_credit', 'Tier changed to ' || p_tier);
  end if;
end $$;

create or replace function public.renew_points()
returns void language plpgsql set search_path = '' as $$
declare
  shop record;
begin
  for shop in
    select id, coalesce(gen_points_balance, 0) as balance,
           case subscription_tier::text when 'tier1' then 300 else 800 end as points
      from public.merchants
      where subscription_tier::text in ('tier1', 'tier2') and points_renewed_at <= now() - interval '1 month'
      for update
  loop
    update public.merchants
      set gen_points_balance = greatest(shop.balance, shop.points),
          points_renewed_at = points_renewed_at + interval '1 month'
      where id = shop.id;
    if shop.points > shop.balance then
      insert into public.gen_point_transactions (merchant_id, amount, type, note)
        values (shop.id, shop.points - shop.balance, 'subscription_credit', 'Monthly points');
    end if;
  end loop;
end $$;

commit;

-- The result to check: both should say true.
select pg_get_functiondef('public.admin_set_tier(uuid, text)'::regprocedure) like '%then 800 end%' as plan_change_ok,
       pg_get_functiondef('public.renew_points()'::regprocedure) like '%else 800 end%' as monthly_points_ok;
