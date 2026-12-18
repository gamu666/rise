-- 2026-12-18 (owner request): when a new staff account is made, «Бүх ажилтан» greets the person with a friendly
-- message naming them and their role. Hidden (QA) accounts are not greeted.
create or replace function private.welcome_new_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cid uuid;
  who text := btrim(regexp_replace(coalesce(new.display_name, ''), '^Салбар\s*\d+\s*·\s*', ''));
  job text := case new.role when 'general_director' then 'Ерөнхий захирал' when 'branch_director' then 'Салбарын захирал'
                            when 'senior_manager' then 'Ахлах менежер' when 'teacher' then 'Багш' else 'Менежер' end;
  lines text[] := array[
    '🎉 Шинэ %s @%s манай багт нэгдлээ! Тавтай морил, баяр хүргэе 🥳',
    '🎉 Манай гэр бүлд шинэ %s @%s ирлээ! Тавтай морил 🤗 Амжилт хүсье 🚀',
    '🎉 Тавтай морил, шинэ %s @%s! Хамтдаа олон амжилт гаргацгаая 💪✨'];
begin
  if not new.active or new.hidden or who = '' then return null; end if;
  select id into cid from public.conversations where key = 'channel:all';
  if cid is null then return null; end if;
  insert into public.messages (conversation_id, sender_id, kind, body)
  values (cid, null, 'system', format(lines[1 + floor(random() * array_length(lines, 1))::int], lower(job), who));
  return null;
end $$;

drop trigger if exists profiles_welcome on public.profiles;
create trigger profiles_welcome after insert on public.profiles
  for each row execute function private.welcome_new_staff();
