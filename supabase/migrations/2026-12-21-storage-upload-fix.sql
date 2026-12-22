-- 2026-12-21: photos and files could not be sent in chat (staff report). Every upload, in every bucket, ended with
-- «The database schema is invalid or incompatible»: the avatars_add policy counted rows of storage.objects inside a
-- policy of storage.objects, and Postgres refused it as «infinite recursion detected in policy for relation objects».
-- The count now runs inside a security definer function, like chat_file/staff_file/class_file already do.
-- Safe to run more than once.
-- 2026-12-21: the «at most 5 files» count lives in a function. Read straight inside the policy, storage.objects
-- looked at itself and Postgres stopped every upload of every bucket («infinite recursion detected in policy»).
create or replace function private.avatar_room() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from storage.objects o where o.bucket_id = 'avatars' and o.name like auth.uid()::text || '/%') < 5
$$;
revoke all on function private.avatar_room() from public, anon;
grant execute on function private.avatar_room() to authenticated;
drop policy if exists avatars_add on storage.objects;
create policy avatars_add on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and private.me_level() is not null and split_part(name, '/', 1) = auth.uid()::text
              and private.avatar_room());
