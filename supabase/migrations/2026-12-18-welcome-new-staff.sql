-- 2026-12-18 (owner request): a new staff member is greeted in «Бүх ажилтан» with a warm message naming them and their
-- role, the first time they sign in (not when the account is made). profiles.welcomed_at keeps it to once per person;
-- people who have signed in before this change count as welcomed. Hidden (QA) accounts are never greeted.
alter table public.profiles add column if not exists welcomed_at timestamptz;
update public.profiles p set welcomed_at = coalesce(u.last_sign_in_at, now())
  from auth.users u where u.id = p.id and u.last_sign_in_at is not null and p.welcomed_at is null;

create or replace function private.welcome_new_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
  cid uuid;
  who text;
  job text;
  lines text[] := array[
    '🎉 Манай гэр бүл томорлоо! Шинэ %1$s @%2$s, тавтай морил 🤗💛 Чамайг ирсэнд бид бүгд баяртай байна. Хамтдаа олон сайхан амжилт бүтээцгээе ✨',
    '🌟 Хүрээд ирлээ! Шинэ %1$s @%2$s манай багт нэгдлээ 🥳 Бид үргэлж дэргэд чинь байна, юу ч байсан чөлөөтэй асуугаарай 🤝💛',
    '💐 Сайн байна уу, @%2$s! Шинэ %1$s болж манайд ирсэнд чин сэтгэлээсээ баяр хүргэе 🎊 Хамтдаа өсөж хөгжицгөөе 🚀💛'];
begin
  if new.last_sign_in_at is null or old.last_sign_in_at is not null then return null; end if;
  update public.profiles set welcomed_at = now()
   where id = new.id and welcomed_at is null and active and not hidden
  returning * into p;
  if p.id is null then return null; end if;
  who := btrim(regexp_replace(coalesce(p.display_name, ''), '^Салбар\s*\d+\s*·\s*', ''));
  if who = '' then return null; end if;
  job := case p.role when 'general_director' then 'ерөнхий захирал' when 'branch_director' then 'салбарын захирал'
                     when 'senior_manager' then 'ахлах менежер' when 'teacher' then 'багш' else 'менежер' end;
  select id into cid from public.conversations where key = 'channel:all';
  if cid is null then return null; end if;
  insert into public.messages (conversation_id, sender_id, kind, body)
  values (cid, null, 'system', format(lines[1 + floor(random() * array_length(lines, 1))::int], job, who));
  return null;
end $$;

drop trigger if exists profiles_welcome on public.profiles;
drop trigger if exists users_first_sign_in_welcome on auth.users;
create trigger users_first_sign_in_welcome after update of last_sign_in_at on auth.users
  for each row execute function private.welcome_new_staff();
