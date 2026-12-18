-- 2026-12-18 (owner request): deleting chats, like Messenger. The three channels (all staff, each branch) stay.
--  • clear_chat: a direct chat or group disappears from my list and its earlier messages are hidden for me only; it comes
--    back when someone writes again. Nothing is removed for the others.
--  • leave_group: I leave a group; the others see «… бүлгээс гарлаа». The last one out removes the group.
--  • delete_group: the group's creator or the general director removes the group with its messages for everyone.
alter table public.conversation_members add column if not exists cleared_at timestamptz;

create or replace function public.clear_chat(p_conversation uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversation_members m set cleared_at = now(), last_read_at = now()
    from public.conversations c
   where m.conversation_id = p_conversation and m.user_id = auth.uid()
     and c.id = m.conversation_id and c.kind in ('direct', 'group');
  if not found then raise exception 'Энэ чатыг устгах боломжгүй.'; end if;
end $$;

create or replace function public.leave_group(p_conversation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  if not exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group')
     or not private.is_member(p_conversation) then
    raise exception 'Энэ бүлгээс гарах боломжгүй.';
  end if;
  delete from public.conversation_members where conversation_id = p_conversation and user_id = auth.uid();
  if not exists (select 1 from public.conversation_members where conversation_id = p_conversation) then
    delete from public.conversations where id = p_conversation;
    return;
  end if;
  select btrim(regexp_replace(coalesce(display_name, 'Ажилтан'), '^Салбар\s*\d+\s*·\s*', '')) into who
    from public.profiles where id = auth.uid();
  insert into public.messages (conversation_id, sender_id, kind, body)
  values (p_conversation, null, 'system', coalesce(who, 'Ажилтан') || ' бүлгээс гарлаа');
end $$;

create or replace function public.delete_group(p_conversation uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group'
                    and (c.created_by = auth.uid() or private.is_gd()) and private.is_member(c.id)) then
    raise exception 'Бүлгийг зөвхөн үүсгэсэн хүн эсвэл ерөнхий захирал устгана.';
  end if;
  delete from public.conversations where id = p_conversation;
end $$;

revoke all on function public.clear_chat(uuid), public.leave_group(uuid), public.delete_group(uuid) from public, anon;
grant execute on function public.clear_chat(uuid), public.leave_group(uuid), public.delete_group(uuid) to authenticated;
