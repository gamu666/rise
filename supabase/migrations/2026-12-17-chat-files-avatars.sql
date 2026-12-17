-- 2026-12-17: staff profile photos and files/photos in chat (owner request).

-- ───────────────────────── profile photos: private bucket, any signed-in staff member may look, each writes only their own folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists avatars_read on storage.objects;
create policy avatars_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and private.me_level() is not null);
drop policy if exists avatars_add on storage.objects;
create policy avatars_add on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and private.me_level() is not null and split_part(name, '/', 1) = auth.uid()::text
              and (select count(*) from storage.objects o where o.bucket_id = 'avatars' and o.name like auth.uid()::text || '/%') < 5);
drop policy if exists avatars_remove on storage.objects;
create policy avatars_remove on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);

create or replace function public.set_my_avatar(p_path text) returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare r public.profiles;
begin
  if p_path is not null and (split_part(p_path, '/', 1) <> auth.uid()::text
     or not exists (select 1 from storage.objects o where o.bucket_id = 'avatars' and o.name = p_path)) then
    raise exception 'Зураг олдсонгүй.';
  end if;
  update public.profiles set avatar_url = p_path where id = auth.uid() and active returning * into r;
  if r.id is null then raise exception 'Нэвтрээгүй байна.'; end if;
  return r;
end $$;
revoke all on function public.set_my_avatar(text) from public, anon;
grant execute on function public.set_my_avatar(text) to authenticated;

-- ───────────────────────── chat attachments: files live in bucket chat-files under <conversation>/<sender>/…,
-- readable by the conversation's members. The whole bucket stops at 200 MB so lessons and the library keep their room.
alter table public.messages add column if not exists attachment jsonb
  check (attachment is null or (jsonb_typeof(attachment) = 'object' and attachment ? 'path' and attachment ? 'name'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-files', 'chat-files', false, 26214400, null)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = null;
create or replace function private.chat_file(p_name text, p_add boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare conv text := split_part(p_name, '/', 1);
begin
  if conv !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  if not private.is_member(conv::uuid) then return false; end if;
  if not p_add then return true; end if;
  return split_part(p_name, '/', 2) = auth.uid()::text
     and (select coalesce(sum((o.metadata->>'size')::bigint), 0) from storage.objects o where o.bucket_id = 'chat-files') < 209715200;
end $$;
grant execute on function private.chat_file(text, boolean) to authenticated;
drop policy if exists chat_files_read on storage.objects;
create policy chat_files_read on storage.objects for select to authenticated
  using (bucket_id = 'chat-files' and private.chat_file(name, false));
drop policy if exists chat_files_add on storage.objects;
create policy chat_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-files' and private.chat_file(name, true));

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and kind = 'text' and task_id is null
              and private.is_member(conversation_id)
              and (attachment is null or attachment->>'path' like conversation_id::text || '/' || (select auth.uid())::text || '/%'));
drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated
  using (sender_id = (select auth.uid()) and kind = 'text')
  with check (sender_id = (select auth.uid())
              and (attachment is null or attachment->>'path' like conversation_id::text || '/' || (select auth.uid())::text || '/%'));
