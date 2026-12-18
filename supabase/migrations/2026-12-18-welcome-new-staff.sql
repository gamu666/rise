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
    '🎉 Манай гэр бүл томорлоо! Шинэ %1$s @%2$s, тавтай морил 🤗💛 Чамайг ирсэнд бид бүгд баяртай байна. Хамтдаа олон сайхан амжилт бүтээцгээе ✨',
    '🌟 Хүрээд ирлээ! Шинэ %1$s @%2$s манай багт нэгдлээ 🥳 Бид үргэлж дэргэд чинь байна, юу ч байсан чөлөөтэй асуугаарай 🤝💛',
    '💐 Сайн байна уу, @%2$s! Шинэ %1$s болж манайд ирсэнд чин сэтгэлээсээ баяр хүргэе 🎊 Хамтдаа өсөж хөгжицгөөе 🚀💛'];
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
