-- 2026-12-24 · award stars for managers (public.bonus_stars, public.set_bonus_stars).
-- Owner request 2026-12-24: four stars (silver, gold, diamond, rainbow), each with its own bonus paid with the salary; at
-- the end of the year the stars count towards the KPI. A manager's star of a month is the highest one their approved income
-- of that month reaches (manager-stars.js counts them from the same payments Зорилго shows; nothing is stored per person).
-- The income and the bonus of each star are data, not code: only the general director sets them, on Манай баг. A rule holds
-- from its month on, so a later change never rewrites the stars of the months before it. The owner's first figures
-- (2026-12-24) are saved at the end and start in January 2027. In a month without a rule nobody has a star and the 2026-12-18
-- rule (branches.bonus_threshold/bonus_amount) stays on Зорилго; the stars take its place, so one month never shows two bonuses.
-- Run once in the Supabase SQL editor. Safe to run again. The same objects are in schema.sql.
create table if not exists public.bonus_stars (
  star text not null check (star in ('silver', 'gold', 'diamond', 'rainbow')),
  from_month date not null check (extract(day from from_month) = 1),
  threshold numeric(12, 0) check (threshold > 0),           -- income of one month; null = this star is not given
  amount numeric(12, 0) not null default 0 check (amount >= 0),
  set_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (from_month, star)
);
alter table public.bonus_stars enable row level security;
revoke all on public.bonus_stars from anon, authenticated;
grant select on public.bonus_stars to authenticated;
drop policy if exists bonus_stars_read on public.bonus_stars;
create policy bonus_stars_read on public.bonus_stars for select to authenticated using ((select private.me_level()) >= 1);
drop policy if exists two_step on public.bonus_stars;
create policy two_step on public.bonus_stars as restrictive for all to authenticated
  using ((select private.two_step_ok())) with check ((select private.two_step_ok()));

-- p_stars: {"silver": {"threshold": 1, "amount": 1}, ...}; a star left out is not given.
create or replace function public.set_bonus_stars(p_from date, p_stars jsonb) returns setof public.bonus_stars
language plpgsql security definer set search_path = '' as $$
declare
  k text; t numeric; a numeric; last numeric := 0;
  m date := date_trunc('month', p_from)::date;
  this_month date := date_trunc('month', now() at time zone 'Asia/Ulaanbaatar')::date;
begin
  if not private.is_gd() then raise exception 'Одны дүрмийг зөвхөн ерөнхий захирал өөрчилнө.'; end if;
  if m is null or p_stars is null or jsonb_typeof(p_stars) <> 'object' then raise exception 'Дүрмээ бүрэн оруулна уу.'; end if;
  -- The first rule may start in an earlier month of this year, so its stars count for the year; later ones start now or after.
  if m < this_month and (m < date_trunc('year', this_month)::date or exists (select 1 from public.bonus_stars where from_month < this_month)) then
    raise exception 'Өнгөрсөн сарын дүрмийг өөрчлөхгүй. Энэ сараас эхлүүлнэ үү.';
  end if;
  delete from public.bonus_stars where from_month >= m;
  foreach k in array array['silver', 'gold', 'diamond', 'rainbow'] loop
    t := round((p_stars -> k ->> 'threshold')::numeric); a := round(coalesce((p_stars -> k ->> 'amount')::numeric, 0));
    if t is not null then
      if t <= 0 or a < 0 then raise exception 'Дүнгээ зөв оруулна уу.'; end if;
      if t <= last then raise exception 'Дараагийн одны орлого өмнөхөөсөө их байх ёстой.'; end if;
      last := t;
    end if;
    return query insert into public.bonus_stars (star, from_month, threshold, amount, set_by) values (k, m, t, a, auth.uid()) returning *;
  end loop;
end $$;
revoke execute on function public.set_bonus_stars(date, jsonb) from public, anon;
grant execute on function public.set_bonus_stars(date, jsonb) to authenticated;

-- The owner's figures (2026-12-24): income of a month -> bonus. Only when no rule is saved yet, so running this file again
-- never undoes a change made on the page.
insert into public.bonus_stars (star, from_month, threshold, amount)
select * from (values ('silver', date '2027-01-01', 6000000, 300000), ('gold', date '2027-01-01', 10000000, 600000),
                      ('diamond', date '2027-01-01', 15000000, 1200000), ('rainbow', date '2027-01-01', 20000000, 2500000)) v
where not exists (select 1 from public.bonus_stars);
