-- 2026-12-18: emoji reactions and replies on staff chat messages (owner request). Reactions are like Messenger: each person puts at most one
-- emoji on a message, may change it or take it back, and every member of the conversation sees it live.
create table if not exists public.message_reactions (
  message_id bigint not null references public.messages (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,  -- copied from the message
  emoji text not null check (char_length(emoji) between 1 and 16 and emoji !~ '[A-Za-z<>&"''[:space:]]'),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists message_reactions_conversation_idx on public.message_reactions (conversation_id, message_id);

-- The conversation always comes from the message itself; system lines and deleted messages take no reactions.
create or replace function private.message_reactions_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m record;
begin
  select conversation_id, kind, deleted_at into m from public.messages where id = new.message_id;
  if m.conversation_id is null then raise exception 'Зурвас олдсонгүй.'; end if;
  if m.kind = 'system' or m.deleted_at is not null then raise exception 'Энэ зурваст reaction дарах боломжгүй.'; end if;
  if tg_op = 'UPDATE' and (new.message_id <> old.message_id or new.user_id <> old.user_id) then
    raise exception 'Зөвхөн emoji-г солино.';
  end if;
  new.conversation_id := m.conversation_id;
  if tg_op = 'UPDATE' then new.created_at := now(); end if;
  return new;
end $$;
drop trigger if exists message_reactions_before_write on public.message_reactions;
create trigger message_reactions_before_write before insert or update on public.message_reactions
  for each row execute function private.message_reactions_before_write();

alter table public.message_reactions enable row level security;
drop policy if exists message_reactions_read on public.message_reactions;
create policy message_reactions_read on public.message_reactions for select to authenticated
  using (private.is_member(conversation_id));
drop policy if exists message_reactions_insert on public.message_reactions;
create policy message_reactions_insert on public.message_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(conversation_id));
drop policy if exists message_reactions_update on public.message_reactions;
create policy message_reactions_update on public.message_reactions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.is_member(conversation_id));
drop policy if exists message_reactions_delete on public.message_reactions;
create policy message_reactions_delete on public.message_reactions for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.message_reactions to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.message_reactions;
exception when duplicate_object then null;
end $$;

-- 2026-12-18: replying to a message (owner request). reply_to points at a message of the same conversation and is set
-- only when the reply is written; the reply stays when the original is deleted (it then shows «Устгагдсан зурвас»).
alter table public.messages add column if not exists reply_to bigint references public.messages (id) on delete set null;
create or replace function private.messages_reply_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.reply_to is distinct from old.reply_to and new.reply_to is not null then raise exception 'Хариултыг өөрчлөхгүй.'; end if;
  elsif new.reply_to is not null
        and not exists (select 1 from public.messages where id = new.reply_to and conversation_id = new.conversation_id) then
    raise exception 'Хариулах зурвас олдсонгүй.';
  end if;
  return new;
end $$;
drop trigger if exists messages_reply_check on public.messages;
create trigger messages_reply_check before insert or update of reply_to on public.messages
  for each row execute function private.messages_reply_check();

-- 2026-12-18: a group's photo (owner request). Any member of the group may change it; the picture sits in the
-- conversation's own folder of «chat-files», so exactly the members can see it.
alter table public.conversations add column if not exists photo text;
create or replace function public.set_group_photo(p_conversation uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.conversations where id = p_conversation and kind = 'group') or not private.is_member(p_conversation) then
    raise exception 'Бүлэг олдсонгүй.';
  end if;
  if p_path is not null and (split_part(p_path, '/', 1) <> p_conversation::text or split_part(p_path, '/', 2) <> auth.uid()::text
     or not exists (select 1 from storage.objects o where o.bucket_id = 'chat-files' and o.name = p_path)) then
    raise exception 'Зураг олдсонгүй.';
  end if;
  update public.conversations set photo = p_path where id = p_conversation;
  insert into public.messages (conversation_id, sender_id, kind, body)
  values (p_conversation, auth.uid(), 'system',
          coalesce((select display_name from public.profiles where id = auth.uid()), 'Гишүүн') || case when p_path is null then ' бүлгийн зургийг авлаа' else ' бүлгийн зургийг солилоо' end);
end $$;
revoke all on function public.set_group_photo(uuid, text) from public, anon;
grant execute on function public.set_group_photo(uuid, text) to authenticated;
