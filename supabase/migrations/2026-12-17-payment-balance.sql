-- 2026-12-17: the server refuses a tuition payment larger than what is still owed (the page already did; a second
-- device or a direct call could record more). Two payments recorded at the same moment are checked one after the other.
-- Re-runnable. The same text lives in schema.sql.
create or replace function public.record_student_payment(p_group uuid, p_student uuid, p_amount numeric, p_day date, p_method text,
  p_note text default null)
returns public.student_payments language plpgsql security definer set search_path = '' as $$
declare r public.student_payments; v_fee numeric; v_paid numeric;
begin
  if not private.can_manage_student(p_student) then raise exception 'Энэ сурагчийн төлбөрийг бүртгэх эрхгүй.'; end if;
  -- the member row is locked, so two people recording at the same moment cannot both pass the balance check below
  select m.fee into v_fee from public.class_members m where m.group_id = p_group and m.student_id = p_student for update;
  if not found then raise exception 'Анги олдсонгүй.'; end if;
  if p_day is null or p_day > private.ub_today() then raise exception 'Төлсөн огноогоо шалгана уу.'; end if;
  select coalesce(sum(p.amount), 0) into v_paid from public.student_payments p where p.group_id = p_group and p.student_id = p_student;
  if p_amount is null or p_amount <= 0 then raise exception 'Төлбөрийн дүнгээ шалгана уу.'; end if;
  if p_amount > v_fee - v_paid then
    raise exception '%', case when v_fee - v_paid <= 0 then 'Төлбөр бүрэн төлөгдсөн байна.'
                              else 'Үлдэгдэл ' || to_char(v_fee - v_paid, 'FM999G999G999') || '₮ байна. Дүнгээ шалгана уу.' end;
  end if;
  insert into public.student_payments (group_id, student_id, amount, paid_on, method, note, recorded_by)
  values (p_group, p_student, p_amount, p_day, p_method, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning * into r;
  return r;
end $$;
revoke execute on function public.record_student_payment(uuid, uuid, numeric, date, text, text) from public, anon;
grant execute on function public.record_student_payment(uuid, uuid, numeric, date, text, text) to authenticated;
