-- 2026-12-18 · monthly income bonus per branch (public.branches.bonus_threshold/bonus_amount, public.set_branch_bonus).
-- Owner rule (2026-12-18): a manager who brings in 11,000,000₮ of income in one month gets a 600,000₮ bonus. Senior
-- managers and leaders are not part of it (Салбар 1: П.Энхжин, Салбар 2: А.Ариунгэрэл), so only ordinary managers
-- (level 1) count. The Зорилго page shows each manager's progress (manager-bonus.js). Income is the same approved income
-- the page already counts. Run once in the Supabase SQL editor. Safe to run again. The same objects are in schema.sql.
alter table public.branches add column if not exists bonus_threshold numeric(12, 0) not null default 11000000 check (bonus_threshold > 0);
alter table public.branches add column if not exists bonus_amount numeric(12, 0) not null default 600000 check (bonus_amount >= 0);

-- Only the general director changes the rule.
create or replace function public.set_branch_bonus(p_branch smallint, p_threshold numeric, p_amount numeric) returns public.branches
language plpgsql security definer set search_path = '' as $$
declare r public.branches;
begin
  if not private.is_gd() then raise exception 'Урамшууллын дүрмийг зөвхөн ерөнхий захирал өөрчилнө.'; end if;
  if p_threshold is null or p_threshold <= 0 or p_amount is null or p_amount < 0 then raise exception 'Дүнгээ зөв оруулна уу.'; end if;
  update public.branches set bonus_threshold = round(p_threshold), bonus_amount = round(p_amount) where id = p_branch returning * into r;
  if not found then raise exception 'Салбар олдсонгүй.'; end if;
  return r;
end $$;
revoke execute on function public.set_branch_bonus(smallint, numeric, numeric) from public, anon;
grant execute on function public.set_branch_bonus(smallint, numeric, numeric) to authenticated;
