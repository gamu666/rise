-- THE RISE · Supabase backend: accounts, tasks, unified chat, CRM leads, Facebook page statistics.
-- Run in the Supabase SQL editor (role postgres). Re-runnable: tables use IF NOT EXISTS, functions CREATE OR REPLACE,
-- policies and triggers are dropped and recreated.
--
-- Security model
--   * Browsers use the publishable key + the signed-in user's JWT. Every public table has Row Level Security.
--   * Helper and internal functions live in schema `private`, which the Data API does not expose.
--   * Accounts are created by the general director (admin_create_account), by a senior manager / branch director for
--     lower ranks of their own branch (leader_create_account), or by postgres (private.seed_accounts).
--     Initial passwords are random, returned once, and must be changed at first sign-in.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
grant usage on schema private to authenticated;

-- ───────────────────────────────────────── branches
create table if not exists public.branches (
  id smallint primary key,
  name text not null unique
);
insert into public.branches (id, name) values (1, 'Салбар 1'), (2, 'Салбар 2'), (3, 'Салбар 3')
on conflict (id) do nothing;
-- A closed branch keeps its history but is no longer offered anywhere (THE RISE works with two branches since 2026-12-13).
alter table public.branches add column if not exists active boolean not null default true;
update public.branches set active = false where id = 3;

-- ───────────────────────────────────────── profiles (one per auth user)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  login text not null unique check (login ~ '^[a-z0-9][a-z0-9._-]{1,31}$'),
  display_name text not null check (char_length(display_name) between 1 and 80),
  role text not null check (role in ('general_director', 'branch_director', 'senior_manager', 'manager', 'teacher')),
  level smallint generated always as (
    case role when 'general_director' then 4 when 'branch_director' then 3
              when 'senior_manager' then 2 when 'manager' then 1 else 0 end
  ) stored,
  branch_id smallint references public.branches (id),
  phone text check (phone is null or phone ~ '^[0-9+ ]{6,20}$'),
  avatar_url text,
  must_change_password boolean not null default true,
  active boolean not null default true,
  hidden boolean not null default false,          -- temporary QA accounts; never shown to staff
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_branch_required check (role = 'general_director' or branch_id is not null)
);
-- Own title instead of the role name: NULL shows the role name, '' shows none.
alter table public.profiles add column if not exists position_title text
  check (position_title is null or char_length(position_title) <= 60);
-- Left the job (2026-12-18, migrations/2026-12-18-staff-offboarding.sql): set with active = false by offboard_staff; the
-- account is kept, never deleted, so history still shows who handled a lead. Reopening the account clears it.
alter table public.profiles add column if not exists left_at timestamptz;

create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

-- ───────────────────────────────────────── helpers used by policies
create or replace function private.me_level() returns smallint
language sql stable security definer set search_path = '' as $$
  select level from public.profiles where id = auth.uid() and active
$$;

create or replace function private.me_branch() returns smallint
language sql stable security definer set search_path = '' as $$
  select branch_id from public.profiles where id = auth.uid() and active
$$;

create or replace function private.me_hidden() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select hidden from public.profiles where id = auth.uid()), false)
$$;

create or replace function private.is_gd() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active and level = 4)
$$;

-- May the signed-in person assign tasks to / oversee the work of `target`?
-- General director: everyone. Branch director and senior manager: lower ranks in their own branch.
create or replace function private.can_assign(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles me join public.profiles t on t.id = target
    where me.id = auth.uid() and me.active and t.active
      and me.level >= 2 and t.level < me.level
      and (me.level = 4 or t.branch_id = me.branch_id)
      and t.hidden = me.hidden
  )
$$;

-- May the signed-in person see branch-level data (leads, statistics) of branch b?
create or replace function private.can_see_branch(b smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select level = 4 or (level >= 2 and b is not null and branch_id = b)
    from public.profiles where id = auth.uid() and active
  ), false)
$$;

grant execute on function private.me_level(), private.me_branch(), private.me_hidden(), private.is_gd(),
  private.can_assign(uuid), private.can_see_branch(smallint) to authenticated;

alter table public.branches enable row level security;
drop policy if exists branches_read on public.branches;
create policy branches_read on public.branches for select to authenticated using (true);

alter table public.profiles enable row level security;
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using ((select private.me_level()) is not null
         and (not hidden or id = (select auth.uid()) or (select private.me_hidden())));
-- No direct insert/update/delete: profiles change only through the functions below.

-- ───────────────────────────────────────── account functions
create or replace function private.gen_password() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(12);
  result text := '';
begin
  for i in 0..11 loop
    result := result || substr(alphabet, get_byte(bytes, i) % length(alphabet) + 1, 1);
    if i in (3, 7) then result := result || '-'; end if;
  end loop;
  return result;
end $$;

create or replace function private.create_account(p_login text, p_name text, p_role text, p_branch smallint, p_hidden boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := gen_random_uuid();
  v_login text := lower(btrim(p_login));
  v_email text := lower(btrim(p_login)) || '@therise.invalid';
  v_pwd text := private.gen_password();
begin
  if v_login !~ '^[a-z0-9][a-z0-9._-]{1,31}$' then raise exception 'Нэвтрэх нэр зөвхөн латин жижиг үсэг, тоо, цэгээс бүрдэнэ.'; end if;
  if exists (select 1 from public.profiles where login = v_login) then raise exception 'Нэвтрэх нэр давхцаж байна: %', v_login; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
          extensions.crypt(v_pwd, extensions.gen_salt('bf', 10)), now(),
          '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('login', v_login),
          now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
  values (gen_random_uuid(), v_uid, v_uid::text,
          jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
          'email', now(), now());
  insert into public.profiles (id, login, display_name, role, branch_id, hidden)
  values (v_uid, v_login, btrim(p_name), p_role, case when p_role = 'general_director' then null else p_branch end, p_hidden);
  return v_pwd;
end $$;

create or replace function public.update_my_profile(p_display_name text, p_phone text default null)
returns public.profiles language plpgsql security definer set search_path = '' as $$
declare r public.profiles;
begin
  update public.profiles
     set display_name = btrim(p_display_name), phone = nullif(btrim(coalesce(p_phone, '')), '')
   where id = auth.uid() and active
  returning * into r;
  if r.id is null then raise exception 'Нэвтрээгүй байна.'; end if;
  return r;
end $$;

-- public.password_changed() serves staff and students alike; it is defined with the classes section below.

-- Verified e-mail of each account and the codes sent to it (2026-12-18; functions at the end of this file).
create table if not exists private.account_emails (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists private.email_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('verify', 'reset', 'phone')),
  email text not null,
  code_hash text not null,
  attempts smallint not null default 0,
  used_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists email_codes_user_idx on private.email_codes (user_id, purpose, created_at desc);

drop function if exists public.admin_accounts();  -- 2026-12-17/18: two_step, email and left_at columns added
create or replace function public.admin_accounts()
returns table (id uuid, login text, display_name text, role text, level smallint, branch_id smallint, active boolean,
               must_change_password boolean, last_sign_in_at timestamptz, created_at timestamptz, two_step boolean, email text,
               left_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.login, p.display_name, p.role, p.level, p.branch_id, p.active, p.must_change_password,
         u.last_sign_in_at, p.created_at,
         exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'),
         (select e.email from private.account_emails e where e.user_id = p.id and e.verified_at is not null),
         p.left_at
    from public.profiles p join auth.users u on u.id = p.id
   where private.is_gd() and not p.hidden
   order by p.level desc, p.branch_id nulls first, p.login
$$;
revoke all on function public.admin_accounts() from public, anon;
grant execute on function public.admin_accounts() to authenticated;

create or replace function public.admin_create_account(p_login text, p_name text, p_role text, p_branch smallint)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_gd() then raise exception 'Зөвхөн ерөнхий захирал данс үүсгэнэ.'; end if;
  return private.create_account(p_login, p_name, p_role, p_branch, false);
end $$;

create or replace function public.admin_reset_password(p_user uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_pwd text := private.gen_password();
begin
  if not private.is_gd() then raise exception 'Зөвхөн ерөнхий захирал нууц үг сэргээнэ.'; end if;
  if p_user = auth.uid() then raise exception 'Өөрийн нууц үгийг профайлаас солино уу.'; end if;
  update auth.users set encrypted_password = extensions.crypt(v_pwd, extensions.gen_salt('bf', 10)), updated_at = now()
   where id = p_user;
  if not found then raise exception 'Данс олдсонгүй.'; end if;
  delete from auth.sessions where user_id = p_user;
  update public.profiles set must_change_password = true where id = p_user;
  return v_pwd;
end $$;

create or replace function public.admin_update_account(p_user uuid, p_name text, p_role text, p_branch smallint, p_active boolean)
returns public.profiles language plpgsql security definer set search_path = '' as $$
declare r public.profiles;
begin
  if not private.is_gd() then raise exception 'Зөвхөн ерөнхий захирал дансыг өөрчилнө.'; end if;
  if p_user = auth.uid() and (p_role <> 'general_director' or not p_active) then
    raise exception 'Өөрийн эрхийг бууруулах, хаах боломжгүй.';
  end if;
  update public.profiles
     set display_name = btrim(p_name), role = p_role,
         branch_id = case when p_role = 'general_director' then null else p_branch end,
         active = p_active,
         left_at = case when p_active then null else left_at end  -- reopening someone who left takes them back
   where id = p_user
  returning * into r;
  if r.id is null then raise exception 'Данс олдсонгүй.'; end if;
  if not p_active then delete from auth.sessions where user_id = p_user; end if;
  return r;
end $$;

-- A senior manager or branch director adds a new colleague of a LOWER rank to their OWN branch, choosing the login
-- and the first password. The new person must set their own password at first sign-in.
create or replace function public.leader_create_account(p_login text, p_name text, p_role text, p_password text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  lvl smallint := private.me_level();
  br smallint := private.me_branch();
  v_login text := lower(btrim(coalesce(p_login, '')));
  v_rank smallint := case p_role when 'teacher' then 0 when 'manager' then 1 when 'senior_manager' then 2 end;
  v_uid uuid;
begin
  if lvl is null or lvl not in (2, 3) then raise exception 'Зөвхөн ахлах менежер, салбарын захирал ажилтан нэмнэ.'; end if;
  if br is null then raise exception 'Таны салбар тодорхойгүй байна.'; end if;
  if v_rank is null or v_rank >= lvl then raise exception 'Энэ албан тушаалаар данс нээх эрхгүй.'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 60 then raise exception 'Овог нэрээ бичнэ үү.'; end if;
  if p_password is null or char_length(p_password) < 8 or char_length(p_password) > 64
     or p_password !~ '[A-Za-zА-Яа-яӨөҮүЁё]' or p_password !~ '[0-9]' then
    raise exception 'Нууц үг 8-64 тэмдэгт, үсэг болон тоо хоёулаа орно.';
  end if;
  perform private.create_account(v_login, p_name, p_role, br, private.me_hidden());
  select id into v_uid from public.profiles where login = v_login;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), updated_at = now()
   where id = v_uid;
  update public.profiles set must_change_password = true where id = v_uid;
  return v_login;
end $$;
revoke all on function public.leader_create_account(text, text, text, text) from public, anon;
grant execute on function public.leader_create_account(text, text, text, text) to authenticated;

-- ───────────────────────────────────────── unified chat
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'group', 'branch', 'all')),
  title text check (title is null or char_length(title) <= 80),
  branch_id smallint references public.branches (id),
  key text unique,                                 -- 'dm:<a>:<b>' or 'channel:...'
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  last_message_preview text
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default '-infinity',   -- a new member has read nothing yet
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user_idx on public.conversation_members (user_id);

-- ───────────────────────────────────────── tasks
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 4000),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  assignee uuid not null references public.profiles (id) on delete cascade,
  branch_id smallint references public.branches (id),
  status text not null default 'todo' check (status in ('todo', 'done', 'cancelled')),
  priority smallint not null default 0 check (priority in (0, 1)),
  due_date date,
  due_time time,
  seen_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_assignee_idx on public.tasks (assignee, status);
create index if not exists tasks_creator_idx on public.tasks (created_by, status);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid default auth.uid() references public.profiles (id) on delete set null,
  kind text not null default 'text' check (kind in ('text', 'task', 'system')),
  body text not null check (char_length(body) between 1 and 4000),
  task_id uuid references public.tasks (id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
create index if not exists messages_conversation_idx on public.messages (conversation_id, id desc);

create or replace function private.is_member(conv uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.conversation_members where conversation_id = conv and user_id = auth.uid())
$$;
grant execute on function private.is_member(uuid) to authenticated;

create or replace function private.direct_conversation(a uuid, b uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  k text := 'dm:' || least(a::text, b::text) || ':' || greatest(a::text, b::text);
  cid uuid;
begin
  select id into cid from public.conversations where key = k;
  if cid is null then
    insert into public.conversations (kind, key, created_by) values ('direct', k, a)
    on conflict (key) do nothing returning id into cid;
    if cid is null then select id into cid from public.conversations where key = k; end if;
  end if;
  insert into public.conversation_members (conversation_id, user_id) values (cid, a), (cid, b)
  on conflict do nothing;
  return cid;
end $$;

-- Channels: one for all staff, one per branch (branch staff + general director). QA accounts are never members.
create or replace function private.sync_channels() returns void
language plpgsql security definer set search_path = '' as $$
declare b record; cid uuid;
begin
  insert into public.conversations (kind, title, key) values ('all', 'Бүх ажилтан', 'channel:all')
  on conflict (key) do nothing;
  select id into cid from public.conversations where key = 'channel:all';
  insert into public.conversation_members (conversation_id, user_id)
    select cid, p.id from public.profiles p where p.active and not p.hidden
  on conflict do nothing;
  delete from public.conversation_members m using public.profiles p
   where m.conversation_id = cid and p.id = m.user_id and (not p.active or p.hidden);

  delete from public.conversation_members m using public.conversations c, public.branches x
   where c.id = m.conversation_id and c.kind = 'branch' and x.id = c.branch_id and not x.active;
  for b in select id, name from public.branches where active loop
    insert into public.conversations (kind, title, branch_id, key) values ('branch', b.name, b.id, 'channel:branch:' || b.id)
    on conflict (key) do nothing;
    select id into cid from public.conversations where key = 'channel:branch:' || b.id;
    insert into public.conversation_members (conversation_id, user_id)
      select cid, p.id from public.profiles p
       where p.active and not p.hidden and (p.branch_id = b.id or p.level = 4)
    on conflict do nothing;
    delete from public.conversation_members m using public.profiles p
     where m.conversation_id = cid and p.id = m.user_id
       and (not p.active or p.hidden or (p.branch_id is distinct from b.id and p.level <> 4));
  end loop;
end $$;

create or replace function private.profiles_after_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin perform private.sync_channels(); return null; end $$;

drop trigger if exists profiles_channels on public.profiles;
create trigger profiles_channels after insert or update of branch_id, active, hidden, role or delete on public.profiles
  for each statement execute function private.profiles_after_change();

create or replace function private.messages_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.conversation_id <> old.conversation_id or new.sender_id is distinct from old.sender_id
       or new.kind <> old.kind or new.task_id is distinct from old.task_id or new.created_at <> old.created_at then
      raise exception 'Зөвхөн зурвасын текстийг засна.';
    end if;
    if new.deleted_at is not null and old.deleted_at is null then
      -- 2026-12-21 unsend: the text and any photo/file link go for everyone; the list shows «Устгасан зурвас»
      new.body := 'Устгасан зурвас';
      new.attachment := null;
      update public.conversations set last_message_preview = 'Устгасан зурвас'
       where id = old.conversation_id and last_message_at = old.created_at;
    elsif new.body <> old.body then
      new.edited_at := now();
    end if;
  end if;
  return new;
end $$;

drop trigger if exists messages_before_write on public.messages;
create trigger messages_before_write before update on public.messages
  for each row execute function private.messages_before_write();

create or replace function private.messages_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations
     set last_message_at = new.created_at, last_message_preview = left(new.body, 140)
   where id = new.conversation_id;
  if new.sender_id is not null then
    update public.conversation_members set last_read_at = new.created_at
     where conversation_id = new.conversation_id and user_id = new.sender_id;
  end if;
  return null;
end $$;

drop trigger if exists messages_after_insert on public.messages;
create trigger messages_after_insert after insert on public.messages
  for each row execute function private.messages_after_insert();

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

drop policy if exists conversations_read on public.conversations;
create policy conversations_read on public.conversations for select to authenticated
  using (private.is_member(id));

drop policy if exists members_read on public.conversation_members;
create policy members_read on public.conversation_members for select to authenticated
  using (private.is_member(conversation_id));

drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select to authenticated
  using (private.is_member(conversation_id));

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and kind = 'text' and task_id is null
              and private.is_member(conversation_id));

drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated
  using (sender_id = (select auth.uid()) and kind = 'text')
  with check (sender_id = (select auth.uid()));

create or replace function public.start_direct(p_other uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if private.me_level() is null then raise exception 'Нэвтрээгүй байна.'; end if;
  if p_other = me or not exists (
       select 1 from public.profiles where id = p_other and active and hidden = private.me_hidden()) then
    raise exception 'Харилцагч олдсонгүй.';
  end if;
  return private.direct_conversation(me, p_other);
end $$;

create or replace function public.create_group(p_title text, p_members uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if private.me_level() is null then raise exception 'Нэвтрээгүй байна.'; end if;
  if char_length(btrim(coalesce(p_title, ''))) = 0 then raise exception 'Бүлгийн нэр оруулна уу.'; end if;
  insert into public.conversations (kind, title, created_by) values ('group', left(btrim(p_title), 80), auth.uid())
  returning id into cid;
  insert into public.conversation_members (conversation_id, user_id)
    select cid, p.id from public.profiles p
     where p.active and (p.id = auth.uid() or (p.id = any (p_members) and p.hidden = private.me_hidden()))
  on conflict do nothing;
  insert into public.messages (conversation_id, sender_id, kind, body) values (cid, auth.uid(), 'system', 'Бүлэг үүслээ');
  return cid;
end $$;

create or replace function public.mark_read(p_conversation uuid) returns void
language sql security definer set search_path = '' as $$
  update public.conversation_members set last_read_at = now()
   where conversation_id = p_conversation and user_id = auth.uid();
$$;

create or replace function public.my_conversations()
returns table (id uuid, kind text, title text, branch_id smallint, last_message_at timestamptz,
               last_message_preview text, unread integer, other_id uuid, members integer)
language sql stable security definer set search_path = '' as $$
  select c.id, c.kind, c.title, c.branch_id, c.last_message_at, c.last_message_preview,
         (select count(*)::int from public.messages m
           where m.conversation_id = c.id and m.created_at > cm.last_read_at
             and m.sender_id is distinct from auth.uid() and m.deleted_at is null),
         case when c.kind = 'direct' then
           (select x.user_id from public.conversation_members x where x.conversation_id = c.id and x.user_id <> auth.uid() limit 1)
         end,
         (select count(*)::int from public.conversation_members x where x.conversation_id = c.id)
    from public.conversation_members cm
    join public.conversations c on c.id = cm.conversation_id
   where cm.user_id = auth.uid()
   order by c.last_message_at desc
$$;

-- ───────────────────────────────────────── task rules
create or replace function private.tasks_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if uid is not null then new.created_by := uid; end if;
    new.title := btrim(new.title);
    new.branch_id := (select branch_id from public.profiles where id = new.assignee);
    new.seen_at := case when new.created_by = new.assignee then now() end;
    new.completed_at := case when new.status = 'done' then now() end;
    return new;
  end if;
  if new.id <> old.id or new.created_by <> old.created_by or new.created_at <> old.created_at then
    raise exception 'Энэ талбарыг өөрчлөх боломжгүй.';
  end if;
  if uid is not null and uid <> old.created_by then
    if new.title is distinct from old.title or new.description is distinct from old.description
       or new.due_date is distinct from old.due_date or new.due_time is distinct from old.due_time
       or new.priority is distinct from old.priority or new.assignee is distinct from old.assignee then
      raise exception 'Даалгаврыг зөвхөн өгсөн хүн засна.';
    end if;
    if new.status = 'cancelled' and old.status <> 'cancelled' then
      raise exception 'Даалгаврыг зөвхөн өгсөн хүн цуцална.';
    end if;
  end if;
  if new.assignee <> old.assignee then
    if not (new.assignee = old.created_by or private.can_assign(new.assignee)) then
      raise exception 'Энэ ажилтанд даалгавар өгөх эрхгүй.';
    end if;
    new.branch_id := (select branch_id from public.profiles where id = new.assignee);
    new.seen_at := null;
  end if;
  if new.status = 'done' and old.status <> 'done' then new.completed_at := now();
  elsif new.status <> 'done' then new.completed_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists tasks_before_write on public.tasks;
create trigger tasks_before_write before insert or update on public.tasks
  for each row execute function private.tasks_before_write();

-- Assigned tasks and their outcome appear in the direct chat between giver and receiver.
create or replace function private.tasks_after_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cid uuid; who uuid := coalesce(auth.uid(), new.created_by);
begin
  if new.created_by = new.assignee then return null; end if;
  if tg_op = 'INSERT' or new.assignee <> old.assignee then
    cid := private.direct_conversation(new.created_by, new.assignee);
    insert into public.messages (conversation_id, sender_id, kind, body, task_id)
    values (cid, new.created_by, 'task', new.title, new.id);
  elsif new.status is distinct from old.status then
    cid := private.direct_conversation(new.created_by, new.assignee);
    insert into public.messages (conversation_id, sender_id, kind, body, task_id)
    values (cid, who, 'system',
            case new.status when 'done' then 'Дуусгасан: ' when 'cancelled' then 'Цуцалсан: ' else 'Дахин нээсэн: ' end || new.title,
            new.id);
  end if;
  return null;
end $$;

drop trigger if exists tasks_after_write on public.tasks;
create trigger tasks_after_write after insert or update on public.tasks
  for each row execute function private.tasks_after_write();

alter table public.tasks enable row level security;

drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (created_by = (select auth.uid()) or assignee = (select auth.uid()) or private.can_assign(assignee));

drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated
  with check ((select private.me_level()) is not null and created_by = (select auth.uid())
              and (assignee = (select auth.uid()) or private.can_assign(assignee)));

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated
  using (created_by = (select auth.uid()) or assignee = (select auth.uid()))
  with check (created_by = (select auth.uid()) or assignee = (select auth.uid()) or private.can_assign(assignee));

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated
  using (created_by = (select auth.uid()));

-- ───────────────────────────────────────── CRM: leads and enrolments
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  phone text check (phone is null or phone ~ '^[0-9+ ]{6,20}$'),
  course text check (course is null or char_length(course) <= 400), -- several courses are joined with ' + '
  source text not null default 'other'
    check (source in ('web', 'facebook', 'messenger', 'instagram', 'phone', 'walk_in', 'referral', 'other')),
  branch_id smallint references public.branches (id),
  owner_id uuid references public.profiles (id) on delete set null,
  status text not null default 'new' check (status in ('new', 'contacted', 'interested', 'paying', 'enrolled', 'lost')),
  note text check (note is null or char_length(note) <= 2000),
  amount numeric(12, 0) check (amount is null or amount >= 0),
  preferred_time text,
  created_by uuid references public.profiles (id) on delete set null,
  contacted_at timestamptz,
  enrolled_at timestamptz
);
-- 'paying' (Төлбөр хүлээгдэж буй) since 2026-12-24, migrations/2026-12-24-ads-content-paying.sql
alter table public.leads drop constraint if exists leads_status_check;
alter table public.leads add constraint leads_status_check check (status in ('new', 'contacted', 'interested', 'paying', 'enrolled', 'lost'));
create index if not exists leads_branch_idx on public.leads (branch_id, created_at desc);
create index if not exists leads_owner_idx on public.leads (owner_id, status);
-- The weekly schedule a visitor built on the website: [{"d": 0–6 (Monday = 0), "from": "HH:MM", "to": "HH:MM"}, …];
-- preferred_time holds its readable form for the CRM.
alter table public.leads add column if not exists schedule jsonb;
alter table public.leads drop constraint if exists leads_schedule_array;
alter table public.leads add constraint leads_schedule_array check (schedule is null or jsonb_typeof(schedule) = 'array');
-- Enrolment amount approval (2026-12-17, migrations/2026-12-17-payment-approval.sql): existing rows start approved.
alter table public.leads add column if not exists pay_approval text not null default 'approved';
alter table public.leads alter column pay_approval set default 'pending';
alter table public.leads drop constraint if exists leads_pay_approval;
alter table public.leads add constraint leads_pay_approval check (pay_approval in ('pending', 'approved', 'rejected'));
alter table public.leads add column if not exists pay_approved_by uuid references public.profiles (id) on delete set null;
alter table public.leads add column if not exists pay_approved_at timestamptz;
alter table public.leads add column if not exists pay_reject_reason text check (pay_reject_reason is null or char_length(pay_reject_reason) <= 200);
create index if not exists leads_pay_pending_idx on public.leads (branch_id) where status = 'enrolled' and pay_approval <> 'approved';

create or replace function private.leads_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  lvl smallint := private.me_level();
  my_b smallint := private.me_branch();
begin
  new.name := btrim(new.name);
  if tg_op = 'INSERT' then
    new.created_by := uid;
    if uid is not null then
      if new.branch_id is null and lvl < 4 then new.branch_id := my_b; end if;
      if new.owner_id is null and lvl <= 1 then new.owner_id := uid; end if;
    end if;
  else
    new.created_at := old.created_at; new.created_by := old.created_by;
  end if;
  if uid is not null and lvl is not null and lvl < 4 then
    -- staff below the general director keep leads inside their own branch
    if new.branch_id is distinct from my_b and not (tg_op = 'UPDATE' and new.branch_id is not distinct from old.branch_id) then
      raise exception 'Зөвхөн өөрийн салбарын харилцагчийг хариуцна.';
    end if;
    if new.owner_id is not null and new.owner_id <> uid
       and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
       and not private.can_assign(new.owner_id) then
      raise exception 'Энэ ажилтанд харилцагч хуваарилах эрхгүй.';
    end if;
  end if;
  if new.status <> 'new' and new.contacted_at is null then new.contacted_at := now(); end if;
  -- the day the money was paid: what the form sends, otherwise the day already kept, otherwise today
  if new.status = 'enrolled' then
    new.enrolled_at := coalesce(new.enrolled_at, case when tg_op = 'UPDATE' then old.enrolled_at end, now());
    if (new.enrolled_at at time zone 'Asia/Ulaanbaatar')::date > private.ub_today() then raise exception 'Төлсөн огноогоо шалгана уу.'; end if;
  else new.enrolled_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists leads_before_write on public.leads;
create trigger leads_before_write before insert or update on public.leads
  for each row execute function private.leads_before_write();

-- Whose income an enrolment amount is when that is not the lead's current owner: set only by offboard_staff (someone left
-- the job and their leads went to others, 2026-12-18). Staff can neither set nor change it.
alter table public.leads add column if not exists credited_to uuid references public.profiles (id) on delete set null;
-- Prepayment and balance (owner request 2026-12-22, migrations/2026-12-22-lead-balance.sql): amount is what was paid at
-- enrolment, balance what is still owed, balance_due the promised day. balance_paid (approved lead_payments) is kept by
-- the server only.
alter table public.leads add column if not exists balance numeric(12, 0) check (balance is null or balance >= 0);
alter table public.leads add column if not exists balance_due date;
alter table public.leads add column if not exists balance_paid numeric(12, 0) not null default 0;
create or replace function private.leads_credit_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and coalesce(current_setting('rise.offboard', true), '') <> 'on' then
    new.credited_to := case when tg_op = 'UPDATE' then old.credited_to end;
  end if;
  if auth.uid() is not null and coalesce(current_setting('rise.balance', true), '') <> 'on' then
    new.balance_paid := case when tg_op = 'UPDATE' then old.balance_paid else 0 end;
    -- in a class the fee and the balance live there (class_members, student_payments)
    if tg_op = 'UPDATE' and new.balance > 0 and new.balance is distinct from old.balance
       and exists (select 1 from public.students s where s.lead_id = new.id) then
      raise exception 'Энэ хүн ангид бүртгэгдсэн. Үлдэгдлийг Анги хэсэгт бүртгэнэ үү.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists leads_credit_guard on public.leads;
create trigger leads_credit_guard before insert or update on public.leads
  for each row execute function private.leads_credit_guard();

-- The day to call a person back (owner request 2026-12-24, migrations/2026-12-24-call-back-seats.sql). It goes away by itself
-- when the person enrols or refuses; every change is kept in lead_events (kind 'call').
alter table public.leads add column if not exists call_on date;
create index if not exists leads_call_idx on public.leads (owner_id, call_on) where call_on is not null;

create or replace function private.leads_call_day() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('enrolled', 'lost') then new.call_on := null; end if;
  return new;
end $$;
drop trigger if exists leads_call_day on public.leads;
create trigger leads_call_day before insert or update on public.leads
  for each row execute function private.leads_call_day();

alter table public.leads enable row level security;

drop policy if exists leads_read on public.leads;
create policy leads_read on public.leads for select to authenticated
  using (owner_id = (select auth.uid()) or created_by = (select auth.uid()) or private.can_see_branch(branch_id)
         or (owner_id is null and (select private.me_level()) >= 1
             and (branch_id is null or branch_id = (select private.me_branch()))));

drop policy if exists leads_insert on public.leads;
create policy leads_insert on public.leads for insert to authenticated
  with check ((select private.me_level()) >= 1);

drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads for update to authenticated
  using (owner_id = (select auth.uid()) or private.can_see_branch(branch_id)
         or (owner_id is null and (select private.me_level()) >= 1
             and (branch_id is null or branch_id = (select private.me_branch()))))
  with check ((select private.me_level()) >= 1);

drop policy if exists leads_delete on public.leads;
create policy leads_delete on public.leads for delete to authenticated
  using ((select private.me_level()) >= 2 and private.can_see_branch(branch_id));

-- ───────────────────────────────────────── lead history: staff notes plus automatic status / owner changes
-- Notes are append-only (nobody edits or deletes them), so a new note never overwrites an earlier one; leads.note
-- mirrors the latest note for list search. Status and owner changes are written by a trigger, never by the browser.
create table if not exists public.lead_events (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  created_at timestamptz not null default now(),
  author_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('note', 'status', 'owner', 'call')),
  body text check (body is null or char_length(btrim(body)) between 1 and 2000),
  from_value text,
  to_value text
);
alter table public.lead_events drop constraint if exists lead_events_kind_check;
alter table public.lead_events add constraint lead_events_kind_check check (kind in ('note', 'status', 'owner', 'call'));

create index if not exists lead_events_lead_idx on public.lead_events (lead_id, created_at desc);

-- A signed-in request always gets its own id as the author and the server time; a migration run without a
-- session (SQL editor) keeps the values it gives.
create or replace function private.lead_events_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.created_at := now();
    if new.kind = 'note' then new.author_id := auth.uid(); end if;
  end if;
  if new.kind = 'note' then new.body := btrim(new.body); new.from_value := null; new.to_value := null; end if;
  return new;
end $$;

create or replace function private.lead_events_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'note' then
    update public.leads set note = new.body where id = new.lead_id and note is distinct from new.body;
  end if;
  return null;
end $$;

drop trigger if exists lead_events_before_insert on public.lead_events;
create trigger lead_events_before_insert before insert on public.lead_events
  for each row execute function private.lead_events_before_insert();
drop trigger if exists lead_events_after_insert on public.lead_events;
create trigger lead_events_after_insert after insert on public.lead_events
  for each row execute function private.lead_events_after_insert();

create or replace function private.leads_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    insert into public.lead_events (lead_id, author_id, kind, from_value, to_value)
    values (new.id, auth.uid(), 'status', old.status, new.status);
  end if;
  if new.owner_id is distinct from old.owner_id then
    insert into public.lead_events (lead_id, author_id, kind, from_value, to_value)
    values (new.id, auth.uid(), 'owner', old.owner_id::text, new.owner_id::text);
  end if;
  -- the day goes away by itself with Элссэн / Татгалзсан; the status line already says that
  if new.call_on is distinct from old.call_on and new.status not in ('enrolled', 'lost') then
    insert into public.lead_events (lead_id, author_id, kind, from_value, to_value)
    values (new.id, auth.uid(), 'call', old.call_on::text, new.call_on::text);
  end if;
  return null;
end $$;

drop trigger if exists leads_after_update on public.leads;
create trigger leads_after_update after update on public.leads
  for each row execute function private.leads_after_update();

alter table public.lead_events enable row level security;

-- Whoever can see the lead sees its history; staff add notes only to leads they can see.
drop policy if exists lead_events_read on public.lead_events;
create policy lead_events_read on public.lead_events for select to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_events.lead_id));

drop policy if exists lead_events_insert on public.lead_events;
create policy lead_events_insert on public.lead_events for insert to authenticated
  with check (kind = 'note' and (select private.me_level()) >= 1
              and exists (select 1 from public.leads l where l.id = lead_events.lead_id));

revoke all on public.lead_events from anon;
revoke update, delete, truncate on public.lead_events from authenticated;

-- Limits on the public registration form (2026-12-17, migrations/2026-12-17-web-signup-limits.sql): per internet address
-- 3 in 10 minutes and 10 a day, the whole site 100 an hour. Only address and time are kept, for two days.
create table if not exists private.web_signups (
  net cidr,
  at timestamptz not null default now()
);
create index if not exists web_signups_net_idx on private.web_signups (net, at);
create index if not exists web_signups_at_idx on private.web_signups (at);
revoke all on private.web_signups from public, anon, authenticated;

create or replace function private.web_signup_gate() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_net cidr := private.client_net();
begin
  -- one caller at a time, so parallel requests cannot all slip under the limit together
  perform pg_advisory_xact_lock(hashtext('rise.web_signup_gate'));
  if v_net is not null and (
       (select count(*) from private.web_signups w where w.net = v_net and w.at > now() - interval '10 minutes') >= 3
    or (select count(*) from private.web_signups w where w.net = v_net and w.at > now() - interval '1 day') >= 10) then
    raise exception 'Энэ интернэтээс хэт олон бүртгэл илгээгдлээ. Түр хүлээгээд дахин оролдох эсвэл утсаар холбогдоно уу.';
  end if;
  if (select count(*) from private.web_signups w where w.at > now() - interval '1 hour') >= 100 then
    raise exception 'Бүртгэл түр ачаалалтай байна. Хэсэг хүлээгээд дахин оролдох эсвэл утсаар холбогдоно уу.';
  end if;
  insert into private.web_signups (net) values (v_net);
  delete from private.web_signups w where w.at < now() - interval '2 days';
end $$;
revoke execute on function private.web_signup_gate() from public, anon, authenticated;

-- Public website registration form (no sign-in). Validates, then the limits above, then per phone number.
create or replace function public.submit_web_lead(p_name text, p_phone text, p_course text, p_time text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if char_length(btrim(coalesce(p_name, ''))) < 2 or v_phone !~ '^[0-9]{8}$' then
    raise exception 'Нэр, 8 оронтой утасны дугаараа шалгана уу.';
  end if;
  perform private.web_signup_gate();
  if (select count(*) from public.leads where phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    return true;  -- already received; do not create duplicates
  end if;
  insert into public.leads (name, phone, course, source, preferred_time)
  values (left(btrim(p_name), 120), v_phone, left(nullif(btrim(coalesce(p_course, '')), ''), 400), 'web', left(p_time, 40));
  return true;
end $$;

-- Website registration without a request step (owner request 2026-11-21, migrations/2026-11-21-web-registration.sql).
-- "Таныг хариуцсан менежер байгаа юу?": yes → the visitor picks that manager and the lead lands already assigned to
-- them; no → they pick a branch and the lead waits, unassigned, for that branch's managers. They choose the course and
-- build their own weekly schedule. e-Mongolia verification and the online contract are not connected yet, so the
-- visitor gives a name and phone number. submit_web_lead above stays for pages cached before this change.
-- What the form may show without sign-in: branches, and active managers / senior managers with display name, position
-- and branch only (no login, phone or photo). Accounts still named with the seeded placeholder ("Салбар 1 · Менежер 3")
-- are left out until the person sets a real name in Профайл or the general director renames them in Данс.
create or replace function public.web_registration_options()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.id)
                            from public.branches b where b.active), '[]'::jsonb),
    'managers', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'role', p.role, 'branch', p.branch_id)
                                           order by p.branch_id, p.level desc, p.display_name)
                            from public.profiles p
                           where p.active and not p.hidden and p.role in ('manager', 'senior_manager')
                             and p.branch_id is not null and p.display_name !~ '^Салбар [0-9]+ · '), '[]'::jsonb)
  )
$$;

create or replace function public.register_web(p_name text, p_phone text, p_course text, p_manager uuid,
                                                p_branch smallint, p_schedule jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_course text := left(nullif(btrim(coalesce(p_course, '')), ''), 400);
  v_owner uuid;
  v_branch smallint;
  v_days constant text[] := array['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня'];
  v_seen int[] := '{}';
  v_plan jsonb := '[]'::jsonb;
  v_text text[] := '{}';
  e jsonb; d int; f text; t text;
begin
  if char_length(btrim(coalesce(p_name, ''))) < 2 or v_phone !~ '^[0-9]{8}$' then
    raise exception 'Нэр, 8 оронтой утасны дугаараа шалгана уу.';
  end if;
  if v_course is null then raise exception 'Сургалтаа сонгоно уу.'; end if;
  if p_manager is not null then
    select p.id, p.branch_id into v_owner, v_branch from public.profiles p
     where p.id = p_manager and p.active and not p.hidden and p.role in ('manager', 'senior_manager');
    if v_owner is null then raise exception 'Сонгосон менежер олдсонгүй. Жагсаалтаас дахин сонгоно уу.'; end if;
  else
    select b.id into v_branch from public.branches b where b.id = p_branch and b.active;
    if v_branch is null then raise exception 'Суралцах салбараа сонгоно уу.'; end if;
  end if;
  if p_schedule is null or jsonb_typeof(p_schedule) <> 'array' or jsonb_array_length(p_schedule) not between 1 and 7 then
    raise exception 'Суралцах өдрөө сонгоно уу.';
  end if;
  for e in select value from jsonb_array_elements(p_schedule) order by value->>'d' loop
    d := case when e->>'d' ~ '^[0-6]$' then (e->>'d')::int end;
    f := e->>'from'; t := e->>'to';
    if d is null or d = any (v_seen)
       or coalesce(f, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(t, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or t <= f then
      raise exception 'Хуваарийн өдөр, цагаа шалгана уу.';
    end if;
    v_seen := v_seen || d;
    v_plan := v_plan || jsonb_build_array(jsonb_build_object('d', d, 'from', f, 'to', t));
    v_text := v_text || (v_days[d + 1] || ' ' || f || '–' || t);
  end loop;
  perform private.web_signup_gate();
  if (select count(*) from public.leads where phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    return true;  -- already received today; do not create duplicates
  end if;
  insert into public.leads (name, phone, course, source, branch_id, owner_id, preferred_time, schedule)
  values (left(btrim(p_name), 120), v_phone, v_course, 'web', v_branch, v_owner, array_to_string(v_text, ', '), v_plan);
  return true;
end $$;

-- ───────────────────────────────────────── attendance (Цаг бүртгэл)
-- One row per person per Ulaanbaatar day. Times come from the server clock through punch(); nobody writes the
-- table directly. Everyone reads their own rows, leaders their branch, the general director everyone; the general
-- director does not punch (owner request 2026-11-21: they only watch the others).
create table if not exists public.attendance (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  branch_id smallint references public.branches (id),
  check_in timestamptz,
  check_out timestamptz,
  primary key (user_id, day)
);
create index if not exists attendance_branch_day_idx on public.attendance (branch_id, day);
alter table public.attendance enable row level security;
drop policy if exists attendance_read on public.attendance;
create policy attendance_read on public.attendance for select to authenticated
  using (user_id = (select auth.uid()) or private.can_see_branch(branch_id));
revoke all on public.attendance from anon;
revoke insert, update, delete, truncate on public.attendance from authenticated;

-- ───────────────────────────────────────── office internet (owner request 2026-12-14)
-- Arrival and departure count only from the office's internet. A leader standing in the office registers the connection
-- they are on; until a branch has one, its people punch from anywhere. The address is the one Cloudflare saw
-- (cf-connecting-ip), which a visitor cannot set. IPv6 devices share their /64.
create table if not exists public.office_networks (
  id uuid primary key default gen_random_uuid(),
  branch_id smallint not null references public.branches (id) on delete cascade,
  net cidr not null,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (branch_id, net)
);
alter table public.office_networks enable row level security;
drop policy if exists office_networks_read on public.office_networks;
create policy office_networks_read on public.office_networks for select to authenticated using (private.can_see_branch(branch_id));
revoke all on public.office_networks from anon, authenticated;
grant select on public.office_networks to authenticated;

create or replace function private.client_net() returns cidr language plpgsql stable set search_path = '' as $$
declare ip inet;
begin
  ip := nullif(btrim(nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip'), '')::inet;
  if ip is null then return null; end if;
  return network(set_masklen(ip, case when family(ip) = 4 then 32 else 64 end));
exception when others then return null;
end $$;
-- Teachers work in both branches, so they are bound only when every open branch has registered its internet.
create or replace function private.office_required() returns boolean language sql stable security definer set search_path = '' as $$
  select case when private.me_level() = 0 or private.me_branch() is null
    then exists (select 1 from public.office_networks)
      and not exists (select 1 from public.branches b where b.active and not exists (select 1 from public.office_networks o where o.branch_id = b.id))
    else exists (select 1 from public.office_networks o where o.branch_id = private.me_branch()) end
$$;
create or replace function private.at_office() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.office_networks o where o.net = private.client_net())
$$;

-- Apple's published relay exits (mask-api.icloud.com/egress-ip-ranges.csv, December 2026) all fall in these blocks,
-- which belong to the relay partners (Akamai, Cloudflare, Fastly). An office line never comes from them.
create or replace function private.relay_net(p cidr) returns boolean language sql immutable set search_path = '' as $$
  select p is not null and p <<= any ('{104.28.0.0/16,140.248.0.0/16,146.75.0.0/16,172.224.0.0/15,172.226.0.0/16,2606:54c0::/32,2606:54c3::/32,2a02:26f7::/32,2a04:4e41::/32,2a09:bac2::/31}'::cidr[])
$$;
revoke execute on function private.relay_net(cidr) from public, anon, authenticated;

create or replace function public.office_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.me_level() is null then return null; end if;
  return jsonb_build_object('required', private.office_required(), 'here', private.at_office(), 'known', private.client_net() is not null,
    'relay', private.relay_net(private.client_net()));
end $$;

create or replace function public.save_office_network(p_branch smallint) returns public.office_networks
language plpgsql security definer set search_path = '' as $$
declare v cidr := private.client_net(); r public.office_networks;
begin
  if coalesce(private.me_level(), 0) < 2 or not private.can_see_branch(p_branch) then raise exception 'Зөвхөн салбарын удирдлага ажлын интернэтийг бүртгэнэ.'; end if;
  if v is null then raise exception 'Интернэтийн хаягийг тодорхойлж чадсангүй. Дахин оролдоно уу.'; end if;
  if private.relay_net(v) then
    raise exception 'Энэ төхөөрөмж iCloud Private Relay (эсвэл VPN)-ээр орж байгаа тул ажлын интернэтийн жинхэнэ хаяг харагдахгүй байна. Settings → Wi-Fi → ажлын сүлжээний (i) → «Limit IP Address Tracking»-ийг унтраагаад дахин бүртгэнэ үү, эсвэл компьютерээс бүртгэнэ үү.';
  end if;
  insert into public.office_networks (branch_id, net, added_by) values (p_branch, v, auth.uid())
    on conflict (branch_id, net) do update set added_by = excluded.added_by, created_at = now() returning * into r;
  return r;
end $$;
create or replace function public.delete_office_network(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.office_networks where id = p_id and coalesce(private.me_level(), 0) >= 2 and private.can_see_branch(branch_id);
  if not found then raise exception 'Ажлын интернэт олдсонгүй.'; end if;
end $$;

-- ───────────────────────────────────────── branch work hours (Ажлын цаг)
-- When a branch's working day starts and ends, so the attendance report can count late arrivals and early departures
-- (owner request 2026-12-18: leaders see each person's days, times and lateness for the monthly salary).
-- Branch directors set their own branch, the general director every branch; everyone reads them.
alter table public.branches add column if not exists work_start time not null default '09:00';
alter table public.branches add column if not exists work_end time not null default '18:00';

create or replace function public.set_branch_hours(p_branch smallint, p_start time, p_end time) returns public.branches
language plpgsql security definer set search_path = '' as $$
declare r public.branches;
begin
  if coalesce(private.me_level(), 0) < 3 or not private.can_see_branch(p_branch) then
    raise exception 'Ажлын цагийг зөвхөн салбарын захирал эсвэл ерөнхий захирал өөрчилнө.';
  end if;
  if p_start is null or p_end is null or p_end <= p_start then raise exception 'Тарах цаг эхлэх цагаас хойш байх ёстой.'; end if;
  update public.branches set work_start = p_start, work_end = p_end where id = p_branch returning * into r;
  if not found then raise exception 'Салбар олдсонгүй.'; end if;
  return r;
end $$;
revoke execute on function public.set_branch_hours(smallint, time, time) from public, anon;
grant execute on function public.set_branch_hours(smallint, time, time) to authenticated;

-- Monthly income bonus per branch (2026-12-18, migrations/2026-12-18-monthly-bonus.sql): 11,000,000₮ in a month -> 600,000₮,
-- ordinary managers (level 1) only. manager-bonus.js shows the progress on Зорилго.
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

create or replace function public.punch(p_kind text) returns public.attendance
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  lvl smallint := private.me_level();
  d date := (now() at time zone 'Asia/Ulaanbaatar')::date;
  r public.attendance;
begin
  if me is null or lvl is null then raise exception 'Нэвтрээгүй байна.'; end if;
  if lvl >= 4 then raise exception 'Ерөнхий захирал цаг бүртгүүлэхгүй, бусдын ирцийг хянана.'; end if;
  if private.office_required() and not private.at_office() then
    if private.relay_net(private.client_net()) then
      raise exception 'Утас тань iCloud Private Relay (эсвэл VPN)-ээр орж байна. Settings → Wi-Fi → ажлын сүлжээний (i) → «Limit IP Address Tracking»-ийг унтраагаад дахин дарна уу.';
    end if;
    raise exception 'Ажлын интернэтэд холбогдоогүй байна. Ажлын Wi-Fi-д холбогдоод дахин дарна уу.';
  end if;
  if p_kind = 'in' then
    -- the first arrival of the day counts; pressing again keeps it
    insert into public.attendance (user_id, day, branch_id, check_in) values (me, d, private.me_branch(), now())
    on conflict (user_id, day) do nothing;
  elsif p_kind = 'out' then
    -- the last departure counts
    update public.attendance set check_out = now() where user_id = me and day = d and check_in is not null;
    if not found then raise exception 'Эхлээд "Би ирлээ" дарна уу.'; end if;
  else
    raise exception 'Буруу үйлдэл.';
  end if;
  select * into r from public.attendance where user_id = me and day = d;
  return r;
end $$;

-- ───────────────────────────────────────── leave requests (Чөлөөний хүсэлт)
-- Staff ask through request_leave() and leaders answer through decide_leave(); nobody writes the table directly.
-- Everyone reads their own requests. A branch director decides the lower ranks of their own branch, the general
-- director everyone below them; the general director does not ask for leave. A rejection needs a reason.
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  start_day date not null,
  end_day date not null,
  reason text not null check (char_length(reason) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text check (note is null or char_length(note) <= 500),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint leave_requests_days check (end_day >= start_day and end_day - start_day <= 365)
);
create index if not exists leave_requests_user_idx on public.leave_requests (user_id, start_day);

-- May the signed-in person decide the leave requests of `target`? Never their own.
create or replace function private.can_review_leave(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles me join public.profiles t on t.id = target
    where me.id = auth.uid() and me.active and t.id <> me.id
      and me.level >= 3 and t.level < me.level
      and (me.level = 4 or t.branch_id = me.branch_id)
      and t.hidden = me.hidden
  )
$$;

alter table public.leave_requests enable row level security;
drop policy if exists leave_requests_read on public.leave_requests;
create policy leave_requests_read on public.leave_requests for select to authenticated
  using (user_id = (select auth.uid()) or private.can_review_leave(user_id));
revoke all on public.leave_requests from anon;
revoke insert, update, delete, truncate on public.leave_requests from authenticated;

create or replace function public.request_leave(p_start date, p_end date, p_reason text) returns public.leave_requests
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  lvl smallint := private.me_level();
  d date := (now() at time zone 'Asia/Ulaanbaatar')::date;
  v_reason text := regexp_replace(coalesce(p_reason, ''), '^\s+|\s+$', '', 'g');
  r public.leave_requests;
begin
  if me is null or lvl is null then raise exception 'Нэвтрээгүй байна.'; end if;
  if lvl >= 4 then raise exception 'Ерөнхий захирал чөлөөний хүсэлт илгээхгүй.'; end if;
  if p_start is null or p_end is null or p_end < p_start then raise exception 'Огноогоо шалгана уу.'; end if;
  if p_start < d then raise exception 'Өнгөрсөн өдрийн чөлөө хүсэх боломжгүй.'; end if;
  if p_end - p_start > 365 then raise exception 'Чөлөөний хугацаа нэг жилээс урт байж болохгүй.'; end if;
  if v_reason = '' or char_length(v_reason) > 500 then raise exception 'Шалтгаанаа 500 тэмдэгт хүртэл бичнэ үү.'; end if;
  -- one request at a time per person, so a double click cannot slip two overlapping requests past the check below
  perform pg_advisory_xact_lock(hashtext('leave:' || me::text));
  if exists (select 1 from public.leave_requests x
              where x.user_id = me and x.status in ('pending', 'approved') and x.start_day <= p_end and x.end_day >= p_start) then
    raise exception 'Энэ хугацаатай давхцах хүсэлт байна.';
  end if;
  insert into public.leave_requests (user_id, start_day, end_day, reason) values (me, p_start, p_end, v_reason)
  returning * into r;
  return r;
end $$;

create or replace function public.decide_leave(p_id uuid, p_status text, p_note text default null) returns public.leave_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_note text := nullif(regexp_replace(coalesce(p_note, ''), '^\s+|\s+$', '', 'g'), '');
  r public.leave_requests;
begin
  if auth.uid() is null or private.me_level() is null then raise exception 'Нэвтрээгүй байна.'; end if;
  if p_status is null or p_status not in ('approved', 'rejected') then raise exception 'Шийдвэр буруу байна.'; end if;
  if p_status = 'rejected' and v_note is null then raise exception 'Татгалзсан шалтгаанаа бичнэ үү.'; end if;
  if char_length(v_note) > 500 then raise exception 'Тайлбар 500 тэмдэгтээс хэтрэхгүй.'; end if;
  select * into r from public.leave_requests where id = p_id for update;
  if not found or not private.can_review_leave(r.user_id) then raise exception 'Энэ хүсэлтийг шийдвэрлэх эрхгүй.'; end if;
  if r.status <> 'pending' then raise exception 'Энэ хүсэлт аль хэдийн шийдвэрлэгдсэн.'; end if;
  update public.leave_requests set status = p_status, note = v_note, decided_by = auth.uid(), decided_at = now()
   where id = p_id
  returning * into r;
  return r;
end $$;

-- ───────────────────────────────────────── website interest counters (public site → CRM statistics)
-- Anonymous daily totals per page (home or a course slug) and event. No visitor id, IP address or cookie is stored:
-- each call only adds 1 to "this page, this event, today".
create table if not exists public.web_daily (
  day date not null,
  page text not null check (page ~ '^[a-z0-9-]{1,40}$'),
  event text not null check (event in ('view', 'register', 'call', 'messenger')),
  n integer not null default 0 check (n >= 0),
  primary key (day, page, event)
);
alter table public.web_daily enable row level security;  -- no policies: only track_web and crm_stats use it
revoke all on public.web_daily from anon, authenticated;

-- Where page views came from (migrations/2026-11-27-web-sources.sql): one category per view — facebook, instagram,
-- google, search, site or direct — per day and page. Nothing about the visitor or the referring address is stored.
create table if not exists public.web_source_daily (
  day date not null,
  page text not null check (page ~ '^[a-z0-9-]{1,40}$'),
  src text not null check (src in ('facebook', 'instagram', 'google', 'search', 'site', 'direct')),
  n integer not null default 0 check (n >= 0),
  primary key (day, page, src)
);
alter table public.web_source_daily enable row level security;  -- no policies: only track_web and web_source_stats use it
revoke all on public.web_source_daily from anon, authenticated;

drop function if exists public.track_web(text, text);  -- replaced by the version with the optional source
create or replace function public.track_web(p_event text, p_page text, p_src text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare d date := (now() at time zone 'Asia/Ulaanbaatar')::date;
begin
  if p_event is null or p_event not in ('view', 'register', 'call', 'messenger')
     or p_page is null or p_page !~ '^[a-z0-9-]{1,40}$' then
    return;  -- junk is ignored quietly
  end if;
  -- at most 40 different pages a day, so made-up page names cannot grow the tables without limit
  if not exists (select 1 from public.web_daily w where w.day = d and w.page = p_page)
     and (select count(distinct w.page) from public.web_daily w where w.day = d) >= 40 then
    return;
  end if;
  insert into public.web_daily as w (day, page, event, n) values (d, p_page, p_event, 1)
  on conflict (day, page, event) do update set n = w.n + 1;
  -- where the visit came from: page views only, and only one of the known categories
  if p_event = 'view' and p_src in ('facebook', 'instagram', 'google', 'search', 'site', 'direct') then
    insert into public.web_source_daily as s (day, page, src, n) values (d, p_page, p_src, 1)
    on conflict (day, page, src) do update set n = s.n + 1;
  end if;
end $$;

-- ───────────────────────────────────────── Facebook page statistics (filled by the fb-sync Edge Function)
create table if not exists public.fb_page_daily (
  day date primary key,
  followers integer,
  new_follows integer,
  reach integer,
  impressions integer,
  engagements integer,
  page_views integer,
  fetched_at timestamptz not null default now()
);

create table if not exists public.fb_posts (
  id text primary key,
  created_at timestamptz,
  message text,
  permalink text,
  reactions integer not null default 0,
  comments integer not null default 0,
  shares integer not null default 0,
  fetched_at timestamptz not null default now()
);
-- each post's reach, impressions, clicks and media type for the CRM content research (migrations/2026-11-22-content-stats.sql)
alter table public.fb_posts add column if not exists reach integer;
alter table public.fb_posts add column if not exists impressions integer;
alter table public.fb_posts add column if not exists clicks integer;
alter table public.fb_posts add column if not exists media_type text;

create table if not exists public.integration_status (
  key text primary key,
  ok boolean not null default false,
  message text,
  updated_at timestamptz not null default now()
);

alter table public.fb_page_daily enable row level security;
alter table public.fb_posts enable row level security;
alter table public.integration_status enable row level security;

drop policy if exists fb_daily_read on public.fb_page_daily;
create policy fb_daily_read on public.fb_page_daily for select to authenticated using ((select private.me_level()) >= 2);
drop policy if exists fb_posts_read on public.fb_posts;
create policy fb_posts_read on public.fb_posts for select to authenticated using ((select private.me_level()) >= 2);
drop policy if exists integration_read on public.integration_status;
create policy integration_read on public.integration_status for select to authenticated using ((select private.me_level()) >= 2);

-- ───────────────────────────────────────── statistics for leaders
create or replace function public.crm_stats(p_from date, p_to date, p_branch smallint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  lvl smallint := private.me_level();
  b smallint;
  t0 timestamptz := p_from::timestamp at time zone 'Asia/Ulaanbaatar';
  t1 timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Ulaanbaatar';
  result jsonb;
begin
  if lvl is null or lvl < 2 then raise exception 'Статистикийг зөвхөн удирдлага харна.'; end if;
  if p_to < p_from or p_to - p_from > 400 then raise exception 'Хугацааны мужаа шалгана уу.'; end if;
  b := case when lvl = 4 then p_branch else private.me_branch() end;

  with scoped as (
         select l.* from public.leads l where b is null or l.branch_id = b),
       created as (select * from scoped where created_at >= t0 and created_at < t1),
       enrolled as (select * from scoped where status = 'enrolled' and enrolled_at >= t0 and enrolled_at < t1),
       people as (
         select p.id, p.display_name, p.role, p.branch_id from public.profiles p
          where p.active and not p.hidden and p.level between 1 and 2 and (b is null or p.branch_id = b))
  select jsonb_build_object(
    'branch', b,
    'from', p_from,
    'to', p_to,
    'totals', jsonb_build_object(
      'leads', (select count(*) from created),
      'enrolled', (select count(*) from enrolled),
      'revenue', (select coalesce(sum(amount) filter (where pay_approval = 'approved'), 0) from enrolled),
      'lost', (select count(*) from created where status = 'lost'),
      'open', (select count(*) from created where status in ('new', 'contacted', 'interested', 'paying')),
      'uncontacted', (select count(*) from scoped where status = 'new'),
      'avg_contact_hours', (select round((avg(extract(epoch from contacted_at - created_at)) / 3600)::numeric, 1)
                              from created where contacted_at is not null)),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (
        select status, count(*) n from created group by status) s), '{}'::jsonb),
    'by_source', coalesce((select jsonb_agg(jsonb_build_object('source', source, 'leads', leads, 'enrolled', enr) order by leads desc)
        from (select source, count(*) leads, count(*) filter (where status = 'enrolled') enr from created group by source) s), '[]'::jsonb),
    'by_course', coalesce((select jsonb_agg(jsonb_build_object('course', course, 'leads', leads, 'enrolled', enr, 'revenue', rev) order by leads desc)
        from (select coalesce(course, '—') course, count(*) leads,
                     count(*) filter (where status = 'enrolled') enr,
                     coalesce(sum(amount) filter (where status = 'enrolled' and pay_approval = 'approved'), 0) rev
                from created group by 1) s), '[]'::jsonb),
    'by_day', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'leads', lc, 'enrolled', ec) order by d)
        from (select g::date d,
                     (select count(*) from created c where (c.created_at at time zone 'Asia/Ulaanbaatar')::date = g::date) lc,
                     (select count(*) from enrolled e where (e.enrolled_at at time zone 'Asia/Ulaanbaatar')::date = g::date) ec
                from generate_series(p_from, p_to, interval '1 day') g) s), '[]'::jsonb),
    'by_person', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', display_name, 'role', role, 'branch', branch_id,
                                                              'leads', leads, 'enrolled', enr, 'revenue', rev)
                                            order by rev desc, enr desc, display_name)
        from (select p.id, p.display_name, p.role, p.branch_id,
                     (select count(*) from created c where c.owner_id = p.id) leads,
                     (select count(*) from enrolled e where coalesce(e.credited_to, e.owner_id) = p.id) enr,
                     (select coalesce(sum(amount) filter (where pay_approval = 'approved'), 0) from enrolled e
                       where coalesce(e.credited_to, e.owner_id) = p.id) rev
                from people p) s), '[]'::jsonb),
    'by_branch', case when b is null then coalesce((select jsonb_agg(jsonb_build_object('branch', id, 'name', name,
                                                              'leads', leads, 'enrolled', enr, 'revenue', rev) order by id)
        from (select br.id, br.name,
                     (select count(*) from created c where c.branch_id = br.id) leads,
                     (select count(*) from enrolled e where e.branch_id = br.id) enr,
                     (select coalesce(sum(amount) filter (where pay_approval = 'approved'), 0) from enrolled e where e.branch_id = br.id) rev
                from public.branches br where br.active) s), '[]'::jsonb) end,
    'facebook', jsonb_build_object(
      'connected', exists (select 1 from public.integration_status where key = 'facebook' and ok),
      'status', (select jsonb_build_object('ok', ok, 'message', message, 'updated_at', updated_at)
                   from public.integration_status where key = 'facebook'),
      'followers', (select followers from public.fb_page_daily where followers is not null order by day desc limit 1),
      'new_follows', (select coalesce(sum(new_follows), 0) from public.fb_page_daily where day between p_from and p_to),
      'reach', (select coalesce(sum(reach), 0) from public.fb_page_daily where day between p_from and p_to),
      'engagements', (select coalesce(sum(engagements), 0) from public.fb_page_daily where day between p_from and p_to),
      'page_views', (select coalesce(sum(page_views), 0) from public.fb_page_daily where day between p_from and p_to),
      'days', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'reach', reach, 'engagements', engagements, 'new_follows', new_follows) order by day)
                          from public.fb_page_daily where day between p_from and p_to), '[]'::jsonb),
      'top_posts', coalesce((select jsonb_agg(row_to_json(t)::jsonb) from (
                     select id, created_at, left(message, 160) message, permalink, reactions, comments, shares
                       from public.fb_posts where created_at >= t0 and created_at < t1
                      order by reactions + comments * 2 + shares * 3 desc limit 5) t), '[]'::jsonb)),
    -- website: one site serves every branch, so these totals are company-wide (counts only, no records)
    'web', jsonb_build_object(
      'pages', coalesce((select jsonb_agg(jsonb_build_object('page', page, 'view', v, 'register', r, 'call', c, 'messenger', m)
                                          order by v desc, page)
          from (select w.page,
                       coalesce(sum(w.n) filter (where w.event = 'view'), 0) v,
                       coalesce(sum(w.n) filter (where w.event = 'register'), 0) r,
                       coalesce(sum(w.n) filter (where w.event = 'call'), 0) c,
                       coalesce(sum(w.n) filter (where w.event = 'messenger'), 0) m
                  from public.web_daily w where w.day between p_from and p_to group by w.page) s), '[]'::jsonb),
      'leads', coalesce((select jsonb_agg(jsonb_build_object('course', course, 'leads', leads, 'enrolled', enr) order by leads desc)
          from (select coalesce(l.course, '—') course, count(*) leads, count(*) filter (where l.status = 'enrolled') enr
                  from public.leads l where l.source = 'web' and l.created_at >= t0 and l.created_at < t1 group by 1) s), '[]'::jsonb))
  ) into result;
  return result;
end $$;

-- Багийн амжилт: names, enrolment income and finished tasks of the managers one may compare with — the own branch, the
-- general director every branch. Only totals leave the function; other people's leads stay unreadable.
create or replace function public.team_ranking(p_from date, p_to date)
returns table (id uuid, name text, level smallint, branch text, me boolean, tasks int, target int, revenue numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  lvl smallint := private.me_level();
  my_branch smallint := private.me_branch();
  my_hidden boolean := private.me_hidden();
begin
  if lvl is null or lvl < 1 then raise exception 'Багийн амжилтыг менежер, удирдлага харна.'; end if;
  if p_to < p_from or p_to - p_from > 400 then raise exception 'Хугацааны мужаа шалгана уу.'; end if;
  return query
    select p.id, p.display_name, p.level, b.name, p.id = auth.uid(),
           (select count(*)::int from public.tasks t where t.assignee = p.id and t.status = 'done'
               and coalesce(t.due_date, (t.created_at at time zone 'Asia/Ulaanbaatar')::date) between p_from and p_to),
           (select count(*)::int from public.tasks t where t.assignee = p.id and t.status <> 'cancelled'
               and coalesce(t.due_date, (t.created_at at time zone 'Asia/Ulaanbaatar')::date) between p_from and p_to),
           (select coalesce(sum(i.amount), 0)::numeric from private.income i where i.owner_id = p.id and i.day between p_from and p_to)
      from public.profiles p join public.branches b on b.id = p.branch_id
     where p.active and p.hidden = my_hidden and p.level between 1 and 3 and (lvl = 4 or p.branch_id = my_branch)
     order by 8 desc, p.display_name;
end $$;

-- Daily website counters for leaders: trends, weekday patterns and the previous period in the CRM content research
-- (migrations/2026-11-22-content-stats.sql). Counts only; web_daily itself stays closed.
create or replace function public.web_daily_stats(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(private.me_level(), 0) < 2 then raise exception 'Статистикийг зөвхөн удирдлага харна.'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then raise exception 'Хугацааны мужаа шалгана уу.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('day', day, 'page', page, 'view', v, 'register', r, 'call', c, 'messenger', m) order by day, page)
      from (select w.day, w.page,
                   coalesce(sum(w.n) filter (where w.event = 'view'), 0) v,
                   coalesce(sum(w.n) filter (where w.event = 'register'), 0) r,
                   coalesce(sum(w.n) filter (where w.event = 'call'), 0) c,
                   coalesce(sum(w.n) filter (where w.event = 'messenger'), 0) m
              from public.web_daily w
             where w.day between p_from and p_to
             group by w.day, w.page) s), '[]'::jsonb);
end $$;

-- Where website views came from, per day, page and source, for the CRM Маркетинг view (migrations/2026-11-27-web-sources.sql).
create or replace function public.web_source_stats(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(private.me_level(), 0) < 2 then raise exception 'Статистикийг зөвхөн удирдлага харна.'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then raise exception 'Хугацааны мужаа шалгана уу.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('day', s.day, 'page', s.page, 'src', s.src, 'n', s.n) order by s.day, s.page, s.src)
      from public.web_source_daily s
     where s.day between p_from and p_to), '[]'::jsonb);
end $$;

-- ═════════════════════════════════════════ classes (migrations/2026-12-13-classes.sql)
-- Classes: groups, students with their own sign-in, lessons, timetable, class attendance, homework, practice hours,
-- exam results, payments, student leave and class notices (owner request 2026-12-13: teachers and students must work in
-- a real system). Re-runnable. The same text lives in schema.sql.
--
-- Access
--   * A student is NOT a profiles row: private.me_level() stays null for them, so every staff table and function refuses
--     them. Students have no table policies at all; they read through student_home() and write through student_*().
--   * Teacher: own groups. Manager: the groups of the branch and the students they are responsible for. Senior manager and
--     branch director: their branch. General director: everything.

-- ───────────────────────────────────────── tables
create table if not exists public.class_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  course text not null check (char_length(btrim(course)) between 1 and 400), -- several courses are joined with ' + '
  branch_id smallint not null references public.branches (id),
  teacher_id uuid references public.profiles (id) on delete set null,
  starts date,
  ends date,
  practice_hours smallint check (practice_hours is null or practice_hours between 1 and 500),  -- required practice, if any
  active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (starts is null or ends is null or ends >= starts)
);
-- how many people the class takes; empty = not set (owner request 2026-12-24)
alter table public.class_groups add column if not exists seats smallint;
alter table public.class_groups drop constraint if exists class_groups_seats;
alter table public.class_groups add constraint class_groups_seats check (seats is null or seats between 1 and 500);
-- Several teachers and the weekly timetable (owner request 2026-12-24, migrations/2026-12-24-class-timetable.sql).
-- teacher_id is the first teacher, co_teachers the others; all of them have the same rights in the class.
-- week_days: 0 = Sunday … 6 = Saturday, the same numbers as extract(dow).
alter table public.class_groups add column if not exists co_teachers uuid[] not null default '{}';
alter table public.class_groups add column if not exists week_days smallint[] not null default '{}';
alter table public.class_groups add column if not exists start_time time;
alter table public.class_groups add column if not exists end_time time;
alter table public.class_groups add column if not exists room text;
-- A class without an end (owner request 2026-12-25, migrations/2026-12-25-class-visits.sql): visits = how many times each
-- student comes, counted from their own attendance. Its lessons are written ahead week by week; lessons_to = the last day done.
alter table public.class_groups add column if not exists visits smallint;
alter table public.class_groups add column if not exists lessons_to date;
alter table public.class_groups drop constraint if exists class_groups_visits;
alter table public.class_groups add constraint class_groups_visits check (visits is null or (visits between 1 and 200 and ends is null));
alter table public.class_groups drop constraint if exists class_groups_timetable;
alter table public.class_groups add constraint class_groups_timetable check (
  week_days <@ '{0,1,2,3,4,5,6}'::smallint[] and (room is null or char_length(room) <= 100)
  and (week_days = '{}' or (start_time is not null and end_time > start_time and (visits is not null or (starts is not null and ends is not null)))));
create index if not exists class_groups_co_teachers_idx on public.class_groups using gin (co_teachers);

create index if not exists class_groups_teacher_idx on public.class_groups (teacher_id);
create index if not exists class_groups_branch_idx on public.class_groups (branch_id);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  login text not null unique,
  lead_id uuid unique references public.leads (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  phone text check (phone is null or phone ~ '^[0-9+ ]{6,20}$'),
  branch_id smallint not null references public.branches (id),
  manager_id uuid references public.profiles (id) on delete set null,
  must_change_password boolean not null default true,
  active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists students_branch_idx on public.students (branch_id);
create index if not exists students_manager_idx on public.students (manager_id);

create table if not exists public.class_members (
  group_id uuid not null references public.class_groups (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'finished', 'left')),
  fee numeric(12, 0) not null default 0 check (fee >= 0),
  due_date date,
  joined_at timestamptz not null default now(),
  primary key (group_id, student_id)
);
create index if not exists class_members_student_idx on public.class_members (student_id);

create table if not exists public.student_payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  student_id uuid not null,
  amount numeric(12, 0) not null check (amount > 0),
  paid_on date not null,
  method text not null check (method in ('transfer', 'cash', 'card', 'qpay', 'loan', 'other')),
  note text check (note is null or char_length(note) <= 200),
  recorded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (group_id, student_id) references public.class_members (group_id, student_id) on delete cascade
);
create index if not exists student_payments_member_idx on public.student_payments (student_id, group_id);
-- Approval (2026-12-17): a manager's payment waits for the branch director / general director; existing rows start approved.
alter table public.student_payments add column if not exists approval text not null default 'approved';
alter table public.student_payments alter column approval set default 'pending';
alter table public.student_payments drop constraint if exists student_payments_approval;
alter table public.student_payments add constraint student_payments_approval check (approval in ('pending', 'approved', 'rejected'));
alter table public.student_payments add column if not exists approved_by uuid references public.profiles (id) on delete set null;
alter table public.student_payments add column if not exists approved_at timestamptz;
alter table public.student_payments add column if not exists reject_reason text check (reject_reason is null or char_length(reject_reason) <= 200);
create index if not exists student_payments_pending_idx on public.student_payments (approval) where approval <> 'approved';
-- Whose income a payment is when that is not the student's current manager: set only by offboard_staff (2026-12-18).
-- Payments change only through functions, so staff cannot set it.
alter table public.student_payments add column if not exists credited_to uuid references public.profiles (id) on delete set null;

-- ───────────── balance payments of an enrolled person who is in no class yet (owner request 2026-12-22): the prepayment is
-- leads.amount on its own day; each later part is a row here with its own day and approval. add_student moves the rows into
-- student_payments, so the same money is never counted twice. Written only by the functions below.
create table if not exists public.lead_payments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  amount numeric(12, 0) not null check (amount > 0),
  paid_on date not null,
  method text not null check (method in ('transfer', 'cash', 'card', 'qpay', 'loan', 'other')),
  recorded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  approval text not null default 'pending' check (approval in ('pending', 'approved', 'rejected')),
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  reject_reason text check (reject_reason is null or char_length(reject_reason) <= 200),
  credited_to uuid references public.profiles (id) on delete set null
);
create index if not exists lead_payments_lead_idx on public.lead_payments (lead_id);
alter table public.lead_payments enable row level security;
-- whoever sees the lead sees its payments (the leads policies apply inside this check)
drop policy if exists lead_payments_read on public.lead_payments;
create policy lead_payments_read on public.lead_payments for select to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_id));
revoke insert, update, delete, truncate on public.lead_payments from authenticated;
revoke all on public.lead_payments from anon;

-- Income, one row per approved payment. A person in a class counts with the payments recorded there, everyone else with the amount
-- typed when the lead was marked Элссэн, so the same money is never counted twice. Only functions read this view.
-- Money taken by someone who later left the job stays theirs (credited_to, 2026-12-18).
create or replace view private.income as
  select coalesce(l.credited_to, l.owner_id) as owner_id, l.branch_id, l.amount, (l.enrolled_at at time zone 'Asia/Ulaanbaatar')::date as day
    from public.leads l
   where l.status = 'enrolled' and l.amount > 0 and l.pay_approval = 'approved'
     and not exists (select 1 from public.students s where s.lead_id = l.id)
  union all
  select coalesce(p.credited_to, l.owner_id), l.branch_id, p.amount, p.paid_on
    from public.lead_payments p join public.leads l on l.id = p.lead_id
   where l.status = 'enrolled' and p.approval = 'approved'
  union all
  select coalesce(p.credited_to, s.manager_id), s.branch_id, p.amount, p.paid_on
    from public.student_payments p join public.students s on s.id = p.student_id
   where p.approval = 'approved';
revoke all on private.income from public, anon, authenticated;

-- A lead handed to another manager takes its student along, so the income and the student stay with the same person.
create or replace function private.student_follows_lead() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.students set manager_id = new.owner_id where lead_id = new.id;
  return null;
end $$;
drop trigger if exists student_follows_lead on public.leads;
create trigger student_follows_lead after update of owner_id on public.leads for each row
  when (new.owner_id is not null and new.owner_id is distinct from old.owner_id) execute function private.student_follows_lead();

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.class_groups (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  section text check (section is null or char_length(section) <= 80),
  description text check (description is null or char_length(description) <= 2000),
  type text not null check (type in ('video', 'file')),
  url text check (url is null or (url ~ '^https://' and char_length(url) <= 600)),
  file_path text,
  file_name text check (file_name is null or char_length(file_name) <= 200),
  mime text check (mime is null or char_length(mime) <= 120),
  status text not null default 'draft' check (status in ('draft', 'ready')),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((url is null) <> (file_path is null)),
  check (file_path is null or file_path like group_id::text || '/lessons/%')
);
create index if not exists lessons_group_idx on public.lessons (group_id, created_at);
create index if not exists lessons_file_idx on public.lessons (file_path);

create table if not exists public.lesson_progress (
  student_id uuid not null references public.students (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (student_id, lesson_id)
);

create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.class_groups (id) on delete cascade,
  day date not null,
  start_time time not null,
  kind text not null default 'theory' check (kind in ('theory', 'practice', 'exam')),
  title text check (title is null or char_length(title) <= 100),
  location text check (location is null or char_length(location) <= 100),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (group_id, day, start_time)
);
-- auto = made from the weekly timetable of the class (private.fill_class_sessions); the rest was entered by a teacher
alter table public.class_sessions add column if not exists end_time time;
alter table public.class_sessions add column if not exists auto boolean not null default false;
alter table public.class_sessions drop constraint if exists class_sessions_end;
alter table public.class_sessions add constraint class_sessions_end check (end_time is null or end_time > start_time);

create table if not exists public.class_attendance (
  group_id uuid not null,
  student_id uuid not null,
  day date not null,
  present boolean not null,
  marked_by uuid default auth.uid() references public.profiles (id) on delete set null,
  marked_at timestamptz not null default now(),
  primary key (group_id, student_id, day),
  foreign key (group_id, student_id) references public.class_members (group_id, student_id) on delete cascade
);

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.class_groups (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text not null check (char_length(btrim(description)) between 1 and 3000),
  due date not null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists assignments_group_idx on public.assignments (group_id, due);

create table if not exists public.submissions (
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  body text check (body is null or char_length(body) <= 5000),
  file_path text,
  file_name text check (file_name is null or char_length(file_name) <= 200),
  submitted_at timestamptz not null default now(),
  score smallint check (score is null or score between 0 and 100),
  feedback text check (feedback is null or char_length(feedback) <= 2000),
  graded_by uuid references public.profiles (id) on delete set null,
  graded_at timestamptz,
  primary key (assignment_id, student_id)
);

create table if not exists public.practice_log (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  student_id uuid not null,
  day date not null,
  hours numeric(4, 1) not null check (hours > 0 and hours <= 24),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (group_id, student_id) references public.class_members (group_id, student_id) on delete cascade
);
create index if not exists practice_log_member_idx on public.practice_log (student_id, group_id);

create table if not exists public.exam_results (
  group_id uuid not null,
  student_id uuid not null,
  exam text not null check (exam in ('safety', 'final')),
  score smallint not null check (score between 0 and 100),
  day date not null,
  recorded_by uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (group_id, student_id, exam),
  foreign key (group_id, student_id) references public.class_members (group_id, student_id) on delete cascade
);

create table if not exists public.student_leave (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  student_id uuid not null,
  start_date date not null,
  end_date date not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text check (note is null or char_length(note) <= 500),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (end_date >= start_date),
  foreign key (group_id, student_id) references public.class_members (group_id, student_id) on delete cascade
);
create index if not exists student_leave_group_idx on public.student_leave (group_id, status);

create table if not exists public.class_notices (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.class_groups (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists class_notices_group_idx on public.class_notices (group_id, created_at desc);

create sequence if not exists private.student_login_no start 1001;

-- ───────────────────────────────────────── who may do what
create or replace function private.me_student() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.students where user_id = auth.uid() and active
$$;

create or replace function private.student_in(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_members m
                  where m.group_id = g and m.student_id = private.me_student() and m.status <> 'left')
$$;

-- Runs the group's classes: its teachers, or a leader of the branch (level 2+), or the general director.
create or replace function private.can_teach_group(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_groups c join public.profiles me on me.id = auth.uid() and me.active
                  where c.id = g and (c.teacher_id = me.id or me.id = any (c.co_teachers) or me.level = 4 or (me.level >= 2 and me.branch_id = c.branch_id)))
$$;

-- Sees the group, its lessons, timetable and homework: the above plus the managers of the branch.
create or replace function private.can_read_group(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_groups c join public.profiles me on me.id = auth.uid() and me.active
                  where c.id = g and (c.teacher_id = me.id or me.id = any (c.co_teachers) or me.level = 4 or (me.level >= 1 and me.branch_id = c.branch_id)))
$$;

-- Responsible for the student's registration and payments: their manager, a leader of the branch, the general director.
create or replace function private.can_manage_student(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.students x join public.profiles me on me.id = auth.uid() and me.active
                  where x.id = s and (me.level = 4 or (me.level >= 2 and me.branch_id = x.branch_id)
                                      or (me.level >= 1 and x.manager_id = me.id)))
$$;

create or replace function private.teaches_student(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_members m join public.class_groups c on c.id = m.group_id
                   join public.profiles me on me.id = auth.uid() and me.active
                  where m.student_id = s and (c.teacher_id = me.id or me.id = any (c.co_teachers)))
$$;

create or replace function private.ub_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Ulaanbaatar')::date $$;

-- ───────────────────────────────────────── row level security (staff only; students have no policies)
alter table public.class_groups enable row level security;
alter table public.students enable row level security;
alter table public.class_members enable row level security;
alter table public.student_payments enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.class_sessions enable row level security;
alter table public.class_attendance enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.practice_log enable row level security;
alter table public.exam_results enable row level security;
alter table public.student_leave enable row level security;
alter table public.class_notices enable row level security;

drop policy if exists class_groups_read on public.class_groups;
create policy class_groups_read on public.class_groups for select to authenticated using (private.can_read_group(id));
drop policy if exists students_read on public.students;
create policy students_read on public.students for select to authenticated
  using (private.can_manage_student(id) or private.teaches_student(id));
-- A teacher sees the members of their own groups only, never the same student's other groups.
drop policy if exists class_members_read on public.class_members;
create policy class_members_read on public.class_members for select to authenticated
  using (private.can_manage_student(student_id) or private.can_teach_group(group_id));
-- Payments are for the managing side; a teacher does not see them.
drop policy if exists student_payments_read on public.student_payments;
create policy student_payments_read on public.student_payments for select to authenticated
  using (private.can_manage_student(student_id));

drop policy if exists lessons_read on public.lessons;
create policy lessons_read on public.lessons for select to authenticated using (private.can_read_group(group_id));
drop policy if exists lessons_write on public.lessons;
create policy lessons_write on public.lessons for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id));
drop policy if exists lesson_progress_read on public.lesson_progress;
create policy lesson_progress_read on public.lesson_progress for select to authenticated
  using (exists (select 1 from public.lessons l where l.id = lesson_id and private.can_teach_group(l.group_id))
         or private.can_manage_student(student_id));

drop policy if exists class_sessions_read on public.class_sessions;
create policy class_sessions_read on public.class_sessions for select to authenticated using (private.can_read_group(group_id));
drop policy if exists class_sessions_write on public.class_sessions;
create policy class_sessions_write on public.class_sessions for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id));

drop policy if exists class_attendance_read on public.class_attendance;
create policy class_attendance_read on public.class_attendance for select to authenticated
  using (private.can_teach_group(group_id) or private.can_manage_student(student_id));
drop policy if exists class_attendance_write on public.class_attendance;
create policy class_attendance_write on public.class_attendance for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id) and day <= private.ub_today());

drop policy if exists assignments_read on public.assignments;
create policy assignments_read on public.assignments for select to authenticated using (private.can_read_group(group_id));
drop policy if exists assignments_write on public.assignments;
create policy assignments_write on public.assignments for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id));
drop policy if exists submissions_read on public.submissions;
create policy submissions_read on public.submissions for select to authenticated
  using (exists (select 1 from public.assignments a where a.id = assignment_id and private.can_teach_group(a.group_id))
         or private.can_manage_student(student_id));

drop policy if exists practice_log_read on public.practice_log;
create policy practice_log_read on public.practice_log for select to authenticated
  using (private.can_teach_group(group_id) or private.can_manage_student(student_id));
drop policy if exists practice_log_write on public.practice_log;
create policy practice_log_write on public.practice_log for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id) and day <= private.ub_today());

drop policy if exists exam_results_read on public.exam_results;
create policy exam_results_read on public.exam_results for select to authenticated
  using (private.can_teach_group(group_id) or private.can_manage_student(student_id));
drop policy if exists exam_results_write on public.exam_results;
create policy exam_results_write on public.exam_results for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id) and day <= private.ub_today());

drop policy if exists student_leave_read on public.student_leave;
create policy student_leave_read on public.student_leave for select to authenticated
  using (private.can_teach_group(group_id) or private.can_manage_student(student_id));

drop policy if exists class_notices_read on public.class_notices;
create policy class_notices_read on public.class_notices for select to authenticated using (private.can_read_group(group_id));
drop policy if exists class_notices_write on public.class_notices;
create policy class_notices_write on public.class_notices for all to authenticated
  using (private.can_teach_group(group_id)) with check (private.can_teach_group(group_id));

-- ───────────────────────────────────────── staff functions
-- Teachers are not tied to a branch (owner, 2026-12-13): any active teacher can take a group of either branch.
-- p_seats: left out = unchanged, 0 = clear it. p_co_teachers: the teachers besides p_teacher; left out = unchanged, '{}' = none.
-- p_week_days: left out = the timetable (days, hours, room) stays as it is, '{}' = no timetable.
-- p_visits: the class has no end and every student comes this many times; left out = unchanged unless an end is given, 0 = clear.
drop function if exists public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean);
drop function if exists public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean, smallint);
drop function if exists public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean, smallint, uuid[], smallint[], time, time, text);

-- A class without an end keeps ten weeks of lessons ahead. Runs when the class is saved and every night (rise-class-lessons);
-- p_off: days that stay without a lesson. Only days after lessons_to are written, so a lesson taken off never comes back.
create or replace function private.extend_class_sessions(p_group uuid default null, p_off date[] default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare v_today date := private.ub_today(); v_to date := v_today + 70; g public.class_groups;
begin
  for g in select * from public.class_groups c where c.active and c.visits is not null and c.week_days <> '{}'
              and (p_group is null or c.id = p_group) and coalesce(c.lessons_to, v_today - 1) < v_to for update loop
    insert into public.class_sessions (group_id, day, start_time, end_time, location, auto)
    select g.id, d::date, g.start_time, g.end_time, g.room, true
      from generate_series(greatest(g.lessons_to + 1, g.starts, v_today)::timestamp, v_to::timestamp, interval '1 day') d
     where extract(dow from d)::smallint = any (g.week_days) and not d::date = any (p_off)
    on conflict (group_id, day, start_time) do nothing;
    update public.class_groups c set lessons_to = v_to where c.id = g.id;
  end loop;
end $$;
revoke execute on function private.extend_class_sessions(uuid, date[]) from public, anon, authenticated;

-- Writes the lessons of the weekly timetable into class_sessions, which the teacher and student pages read. Lessons that a
-- teacher entered are never touched, and neither are past days. A lesson the teacher took off (a holiday) stays off.
create or replace function private.fill_class_sessions(was public.class_groups, g public.class_groups) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := private.ub_today(); v_from date; v_off date[] := '{}';
begin
  if (was.week_days, was.start_time, was.end_time, was.room, was.starts, was.ends, was.active, was.visits is null)
     is not distinct from (g.week_days, g.start_time, g.end_time, g.room, g.starts, g.ends, g.active, g.visits is null) then return; end if;
  if was.active and was.week_days <> '{}' then
    select coalesce(array_agg(d::date), '{}') into v_off
      from generate_series(greatest(was.starts, v_today)::timestamp, coalesce(was.ends, was.lessons_to)::timestamp, interval '1 day') d
     where extract(dow from d)::smallint = any (was.week_days)
       and not exists (select 1 from public.class_sessions s where s.group_id = g.id and s.auto and s.day = d::date);
  end if;
  delete from public.class_sessions s where s.group_id = g.id and s.auto and (s.day >= v_today or s.day < g.starts)
     and not (not g.active and s.day = v_today);  -- closing a class keeps what was held today
  update public.class_groups c set lessons_to = null where c.id = g.id and c.lessons_to is not null;
  if not g.active or g.week_days = '{}' then return; end if;
  if g.visits is not null then perform private.extend_class_sessions(g.id, v_off); return; end if;
  -- a class that already has lessons behind it is filled from today, a new one from its first day
  v_from := case when exists (select 1 from public.class_sessions s where s.group_id = g.id and s.day < v_today) then greatest(g.starts, v_today) else g.starts end;
  insert into public.class_sessions (group_id, day, start_time, end_time, location, auto)
  select g.id, d::date, g.start_time, g.end_time, g.room, true
    from generate_series(v_from::timestamp, g.ends::timestamp, interval '1 day') d
   where extract(dow from d)::smallint = any (g.week_days) and not d::date = any (v_off)
  on conflict (group_id, day, start_time) do nothing;
end $$;
revoke execute on function private.fill_class_sessions(public.class_groups, public.class_groups) from public, anon, authenticated;

create or replace function public.save_class_group(p_id uuid, p_name text, p_course text, p_branch smallint, p_teacher uuid,
  p_starts date default null, p_ends date default null, p_practice smallint default null, p_active boolean default true,
  p_seats smallint default null, p_co_teachers uuid[] default null, p_week_days smallint[] default null,
  p_start_time time default null, p_end_time time default null, p_room text default null, p_visits smallint default null)
returns public.class_groups language plpgsql security definer set search_path = '' as $$
declare r public.class_groups; old public.class_groups; v_co uuid[]; v_days smallint[]; v_start time; v_end time; v_room text; v_visits smallint;
begin
  if not private.can_see_branch(p_branch) then raise exception 'Анги үүсгэх, засах эрх зөвхөн салбарын удирдлагад бий.'; end if;
  if p_id is not null then
    select * into old from public.class_groups g where g.id = p_id and private.can_see_branch(g.branch_id) for update;
    if old.id is null then raise exception 'Анги олдсонгүй.'; end if;
  end if;
  if not exists (select 1 from public.branches b where b.id = p_branch and b.active) then raise exception 'Салбараа сонгоно уу.'; end if;
  if p_teacher is null and cardinality(p_co_teachers) > 0 then raise exception 'Эхний багшаа сонгоно уу.'; end if;
  -- each teacher once, in the order chosen
  select coalesce(array_agg(x.id order by x.n), '{}') into v_co
    from (select u.id, min(u.n) as n from unnest(case when p_teacher is null then '{}' else coalesce(p_co_teachers, old.co_teachers, '{}') end) with ordinality u(id, n)
           where u.id is not null and u.id <> p_teacher group by u.id) x;
  if cardinality(v_co) > 4 then raise exception 'Нэг ангид 5 хүртэл багш сонгоно.'; end if;
  if exists (select 1 from unnest(array_append(v_co, p_teacher)) x(id) where x.id is not null and not exists (
       select 1 from public.profiles t where t.id = x.id and t.active and t.role = 'teacher' and t.hidden = private.me_hidden())) then
    raise exception 'Багшийг жагсаалтаас сонгоно уу.';
  end if;
  if p_ends < p_starts then raise exception 'Дуусах огноо эхлэх огнооноос өмнө байна.'; end if;
  if p_visits not between 0 and 200 then raise exception 'Оролтын тоо 1-ээс 200 хүртэл байна.'; end if;
  v_visits := case when p_visits is null and p_ends is null then old.visits else nullif(p_visits, 0) end;
  if v_visits is not null then p_ends := null; end if;
  if p_seats not between 0 and 500 then raise exception 'Суудлын тоо 1-ээс 500 хүртэл байна.'; end if;
  if p_week_days is null then
    v_days := coalesce(old.week_days, '{}'); v_start := old.start_time; v_end := old.end_time; v_room := old.room;
  elsif p_week_days <> '{}' then
    select array_agg(distinct x order by x) into v_days from unnest(p_week_days) x;
    v_start := p_start_time; v_end := p_end_time; v_room := nullif(btrim(coalesce(p_room, '')), '');
  else
    v_days := '{}';
  end if;
  if v_days <> '{}' then
    if not v_days <@ '{0,1,2,3,4,5,6}'::smallint[] then raise exception 'Хичээллэх өдрөө шалгана уу.'; end if;
    if v_start is null or v_end is null then raise exception 'Хичээл эхлэх, дуусах цагаа оруулна уу.'; end if;
    if v_end <= v_start then raise exception 'Дуусах цаг эхлэх цагаас хойш байна.'; end if;
    if v_visits is null and (p_starts is null or p_ends is null) then raise exception 'Ангийн эхлэх, дуусах огноог оруулна уу.'; end if;
    if p_ends - p_starts > 730 then raise exception 'Ангийн хугацаа 2 жилээс урт байна. Огноогоо шалгана уу.'; end if;
  end if;
  if p_id is null then
    insert into public.class_groups (name, course, branch_id, teacher_id, co_teachers, starts, ends, practice_hours, active, seats, week_days, start_time, end_time, room, visits, created_by)
    values (btrim(p_name), btrim(p_course), p_branch, p_teacher, v_co, p_starts, p_ends, p_practice, p_active, nullif(p_seats, 0), v_days, v_start, v_end, v_room, v_visits, auth.uid()) returning * into r;
  else
    if old.branch_id <> p_branch and exists (select 1 from public.class_members m where m.group_id = p_id) then
      raise exception 'Сурагчтай ангийн салбарыг солих боломжгүй.';
    end if;
    update public.class_groups set name = btrim(p_name), course = btrim(p_course), branch_id = p_branch, teacher_id = p_teacher, co_teachers = v_co,
           starts = p_starts, ends = p_ends, practice_hours = p_practice, active = p_active,
           seats = case when p_seats is null then seats else nullif(p_seats, 0) end,
           week_days = v_days, start_time = v_start, end_time = v_end, room = v_room, visits = v_visits
     where id = p_id returning * into r;
  end if;
  perform private.fill_class_sessions(old, r);
  return r;
end $$;

-- How many people study in each class the signed-in person may open. A manager reads only their own students, so the count of
-- taken seats comes from here, without names.
create or replace function public.class_seats_taken() returns table (group_id uuid, taken int)
language sql stable security definer set search_path = '' as $$
  select g.id, (select count(*)::int from public.class_members m where m.group_id = g.id and m.status = 'active')
    from public.class_groups g
   where private.can_read_group(g.id)
$$;
revoke execute on function public.class_seats_taken() from public, anon;
grant execute on function public.class_seats_taken() to authenticated;

-- How many times each student of a class without an end has come, for those who may see that student there.
create or replace function public.class_visits() returns table (group_id uuid, student_id uuid, used int)
language sql stable security definer set search_path = '' as $$
  select m.group_id, m.student_id, (select count(*)::int from public.class_attendance a
           where a.group_id = m.group_id and a.student_id = m.student_id and a.present)
    from public.class_members m join public.class_groups g on g.id = m.group_id
   where g.visits is not null and (private.can_manage_student(m.student_id) or private.can_teach_group(m.group_id))
$$;
revoke execute on function public.class_visits() from public, anon;
grant execute on function public.class_visits() to authenticated;

-- May the signed-in person make `target` responsible for a student of branch b? Themselves, or someone below them there.
create or replace function private.can_give_student(target uuid, b smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles t where t.id = target and t.active and t.level between 1 and 3 and t.branch_id = b)
     and (target = auth.uid() or private.can_assign(target))
$$;

-- Registers a student into a group and creates their sign-in. The password is returned once and never stored readable.
create or replace function public.add_student(p_name text, p_phone text, p_group uuid, p_fee numeric, p_due date default null,
  p_paid numeric default 0, p_method text default 'transfer', p_lead uuid default null, p_paid_on date default null, p_manager uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  lvl smallint := private.me_level();
  g public.class_groups;
  l public.leads;
  v_uid uuid := gen_random_uuid();
  v_sid uuid;
  v_login text;
  v_pwd text := private.gen_password();
begin
  if lvl is null or lvl < 1 then raise exception 'Сурагч бүртгэх эрх менежер, удирдлагад бий.'; end if;
  select * into g from public.class_groups c where c.id = p_group and c.active and private.can_read_group(c.id);
  if g.id is null then raise exception 'Ангиа сонгоно уу.'; end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Сурагчийн нэрийг бичнэ үү.'; end if;
  if coalesce(p_fee, -1) < 0 or coalesce(p_paid, 0) < 0 then raise exception 'Төлбөрийн дүнгээ шалгана уу.'; end if;
  if p_paid_on > private.ub_today() then raise exception 'Төлсөн огноогоо шалгана уу.'; end if;
  if p_manager is not null and not private.can_give_student(p_manager, g.branch_id) then raise exception 'Хариуцах менежерээ жагсаалтаас сонгоно уу.'; end if;
  if p_lead is not null then
    select * into l from public.leads x where x.id = p_lead and x.status = 'enrolled'
       and (x.owner_id = auth.uid() or private.can_see_branch(x.branch_id));
    if l.id is null then raise exception 'Элссэн харилцагч олдсонгүй.'; end if;
    if exists (select 1 from public.students s where s.lead_id = p_lead) then raise exception 'Энэ хүн сурагчаар бүртгэгдсэн байна.'; end if;
  end if;
  v_login := 'st' || nextval('private.student_login_no');
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_login || '@therise.invalid',
          extensions.crypt(v_pwd, extensions.gen_salt('bf', 10)), now(),
          '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('login', v_login), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
  values (gen_random_uuid(), v_uid, v_uid::text,
          jsonb_build_object('sub', v_uid::text, 'email', v_login || '@therise.invalid', 'email_verified', true, 'phone_verified', false),
          'email', now(), now());
  insert into public.students (user_id, login, lead_id, name, phone, branch_id, manager_id, created_by)
  values (v_uid, v_login, p_lead, btrim(p_name), nullif(btrim(coalesce(p_phone, '')), ''), g.branch_id,
          coalesce(l.owner_id, p_manager, case when lvl <= 3 then auth.uid() end), auth.uid())
  returning id into v_sid;
  insert into public.class_members (group_id, student_id, fee, due_date) values (g.id, v_sid, p_fee, p_due);
  if coalesce(p_paid, 0) > 0 then
    insert into public.student_payments (group_id, student_id, amount, paid_on, method, recorded_by)
    values (g.id, v_sid, p_paid,
            coalesce(p_paid_on, case when p_paid = l.amount then (l.enrolled_at at time zone 'Asia/Ulaanbaatar')::date end, private.ub_today()),
            p_method, auth.uid());
  end if;
  if p_lead is not null then
    -- balance payments made before the class come along with their own day and approval; the class keeps the balance from here
    if p_fee < coalesce(p_paid, 0) + (select coalesce(sum(p.amount), 0) from public.lead_payments p where p.lead_id = p_lead and p.approval <> 'rejected') then
      raise exception 'Төлсөн дүн нийт төлбөрөөс их байна.';
    end if;
    perform set_config('rise.pay_ok', 'on', true);
    insert into public.student_payments (group_id, student_id, amount, paid_on, method, recorded_by, created_at, approval, approved_by, approved_at, reject_reason, credited_to)
    select g.id, v_sid, p.amount, p.paid_on, p.method, p.recorded_by, p.created_at, p.approval, p.approved_by, p.approved_at, p.reject_reason, p.credited_to
      from public.lead_payments p where p.lead_id = p_lead;
    perform set_config('rise.pay_ok', 'off', true);
    delete from public.lead_payments where lead_id = p_lead;
    perform set_config('rise.balance', 'on', true);
    update public.leads set balance = null, balance_due = null, balance_paid = 0
     where id = p_lead and (balance is not null or balance_due is not null or balance_paid <> 0);
    perform set_config('rise.balance', 'off', true);
  end if;
  return jsonb_build_object('id', v_sid, 'login', v_login, 'password', v_pwd);
end $$;

-- Adds a registered student to one more group, or changes their fee, due date or status in a group they are in.
create or replace function public.save_class_member(p_group uuid, p_student uuid, p_fee numeric, p_due date default null,
  p_status text default 'active')
returns public.class_members language plpgsql security definer set search_path = '' as $$
declare r public.class_members;
begin
  if not private.can_manage_student(p_student) then raise exception 'Энэ сурагчийн бүртгэлийг өөрчлөх эрхгүй.'; end if;
  if not exists (select 1 from public.class_groups g join public.students s on s.id = p_student
                  where g.id = p_group and g.branch_id = s.branch_id) then raise exception 'Анги олдсонгүй.'; end if;
  insert into public.class_members (group_id, student_id, fee, due_date, status) values (p_group, p_student, p_fee, p_due, p_status)
  on conflict (group_id, student_id) do update set fee = excluded.fee, due_date = excluded.due_date, status = excluded.status
  returning * into r;
  return r;
end $$;

create or replace function public.update_student(p_student uuid, p_name text, p_phone text, p_active boolean, p_manager uuid default null)
returns public.students language plpgsql security definer set search_path = '' as $$
declare r public.students;
begin
  if not private.can_manage_student(p_student) then raise exception 'Энэ сурагчийн бүртгэлийг өөрчлөх эрхгүй.'; end if;
  update public.students set name = btrim(p_name), phone = nullif(btrim(coalesce(p_phone, '')), ''), active = p_active
   where id = p_student returning * into r;
  if p_manager is not null and p_manager is distinct from r.manager_id then
    if not (private.can_see_branch(r.branch_id) and private.can_give_student(p_manager, r.branch_id)) then
      raise exception 'Хариуцах менежерээ жагсаалтаас сонгоно уу.';
    end if;
    -- the lead moves too, so the student's income stays with one person
    update public.leads set owner_id = p_manager where id = r.lead_id;
    update public.students set manager_id = p_manager where id = p_student returning * into r;
  end if;
  if not r.active then delete from auth.sessions where user_id = r.user_id; end if;
  return r;
end $$;

create or replace function public.reset_student_password(p_student uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.students; v_pwd text := private.gen_password();
begin
  if not private.can_manage_student(p_student) then raise exception 'Энэ сурагчийн нууц үгийг шинэчлэх эрхгүй.'; end if;
  select * into s from public.students where id = p_student;
  update auth.users set encrypted_password = extensions.crypt(v_pwd, extensions.gen_salt('bf', 10)), updated_at = now()
   where id = s.user_id;
  if not found then raise exception 'Данс олдсонгүй.'; end if;
  delete from auth.sessions where user_id = s.user_id;
  update public.students set must_change_password = true where id = p_student;
  return jsonb_build_object('login', s.login, 'password', v_pwd);
end $$;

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
  select coalesce(sum(p.amount), 0) into v_paid from public.student_payments p where p.group_id = p_group and p.student_id = p_student
     and p.approval <> 'rejected';  -- a refused payment is not money received (2026-12-21)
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

-- A wrong entry is removed by a leader, not by the manager who recorded it.
create or replace function public.delete_student_payment(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.student_payments p using public.students s
   where p.id = p_id and s.id = p.student_id and private.can_see_branch(s.branch_id);
  if not found then raise exception 'Буруу бүртгэсэн төлбөрийг зөвхөн удирдлага устгана.'; end if;
end $$;

-- Homework may be handed in on paper: a score can be given with or without a submission from the student page.
create or replace function public.grade_submission(p_assignment uuid, p_student uuid, p_score smallint, p_feedback text)
returns public.submissions language plpgsql security definer set search_path = '' as $$
declare r public.submissions; v_feedback text := nullif(btrim(coalesce(p_feedback, '')), '');
begin
  if not exists (select 1 from public.assignments a join public.class_members m on m.group_id = a.group_id and m.student_id = p_student
                  where a.id = p_assignment and private.can_teach_group(a.group_id)) then
    raise exception 'Даалгавар олдсонгүй.';
  end if;
  if p_score is null then raise exception 'Оноогоо оруулна уу.'; end if;
  insert into public.submissions (assignment_id, student_id, score, feedback, graded_by, graded_at)
  values (p_assignment, p_student, p_score, v_feedback, auth.uid(), now())
  on conflict (assignment_id, student_id) do update
    set score = excluded.score, feedback = excluded.feedback, graded_by = excluded.graded_by, graded_at = excluded.graded_at
  returning * into r;
  return r;
end $$;

create or replace function public.decide_student_leave(p_id uuid, p_status text, p_note text default null)
returns public.student_leave language plpgsql security definer set search_path = '' as $$
declare r public.student_leave; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_status not in ('approved', 'rejected') then raise exception 'Буруу үйлдэл.'; end if;
  if p_status = 'rejected' and v_note is null then raise exception 'Татгалзсан шалтгаанаа бичнэ үү.'; end if;
  update public.student_leave set status = p_status, note = v_note, decided_by = auth.uid(), decided_at = now()
   where id = p_id and status = 'pending' and private.can_teach_group(group_id) returning * into r;
  if r.id is null then raise exception 'Энэ хүсэлтийг шийдвэрлэх боломжгүй.'; end if;
  return r;
end $$;

-- ───────────────────────────────────────── student functions
create or replace function public.student_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'name', name, 'login', login, 'must_change_password', must_change_password)
    from public.students where user_id = auth.uid() and active
$$;

-- Everything the student page shows, limited to the signed-in student's own records. Null for anybody else.
create or replace function public.student_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.students; gs uuid[];
begin
  select * into me from public.students where user_id = auth.uid() and active;
  if me.id is null then return null; end if;
  select coalesce(array_agg(m.group_id), '{}') into gs from public.class_members m where m.student_id = me.id and m.status <> 'left';
  return jsonb_build_object(
    'student', jsonb_build_object('id', me.id, 'name', me.name, 'login', me.login, 'phone', me.phone,
      'branch', (select b.name from public.branches b where b.id = me.branch_id),
      'manager', (select jsonb_build_object('name', p.display_name, 'phone', p.phone) from public.profiles p where p.id = me.manager_id and p.active)),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'course', g.course, 'starts', g.starts, 'ends', g.ends, 'visits', g.visits,
        'practice_hours', g.practice_hours, 'teacher', (select string_agg(p.display_name, ', ' order by p.id = g.teacher_id desc, array_position(g.co_teachers, p.id))
          from public.profiles p where p.id = g.teacher_id or p.id = any (g.co_teachers)),
        'status', m.status, 'fee', m.fee, 'due_date', m.due_date, 'joined_at', m.joined_at) order by m.joined_at)
      from public.class_members m join public.class_groups g on g.id = m.group_id where m.student_id = me.id and m.group_id = any (gs)), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('group_id', p.group_id, 'amount', p.amount, 'paid_on', p.paid_on, 'method', p.method) order by p.paid_on desc, p.created_at desc)
      from public.student_payments p where p.student_id = me.id and p.group_id = any (gs) and p.approval <> 'rejected'), '[]'),  -- refused ones were never paid
    'lessons', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'group_id', l.group_id, 'title', l.title, 'section', l.section, 'description', l.description,
        'type', l.type, 'url', l.url, 'file_path', l.file_path, 'file_name', l.file_name, 'mime', l.mime) order by l.created_at)
      from public.lessons l where l.group_id = any (gs) and l.status = 'ready'), '[]'),
    'progress', coalesce((select jsonb_object_agg(p.lesson_id, p.completed_at) from public.lesson_progress p where p.student_id = me.id), '{}'),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('group_id', s.group_id, 'day', s.day, 'time', to_char(s.start_time, 'HH24:MI'), 'end', to_char(s.end_time, 'HH24:MI'), 'kind', s.kind, 'title', s.title, 'location', s.location) order by s.day, s.start_time)
      from public.class_sessions s where s.group_id = any (gs)
        -- a class without an end has lessons from long before this student joined
        and not exists (select 1 from public.class_groups g join public.class_members m on m.group_id = g.id and m.student_id = me.id
                         where g.id = s.group_id and g.visits is not null and s.day < (m.joined_at at time zone 'Asia/Ulaanbaatar')::date)), '[]'),
    'attendance', coalesce((select jsonb_agg(jsonb_build_object('group_id', a.group_id, 'day', a.day, 'present', a.present) order by a.day)
      from public.class_attendance a where a.student_id = me.id and a.group_id = any (gs)), '[]'),
    'practice', coalesce((select jsonb_agg(jsonb_build_object('group_id', p.group_id, 'day', p.day, 'hours', p.hours) order by p.day)
      from public.practice_log p where p.student_id = me.id and p.group_id = any (gs)), '[]'),
    'exams', coalesce((select jsonb_agg(jsonb_build_object('group_id', e.group_id, 'exam', e.exam, 'score', e.score, 'day', e.day))
      from public.exam_results e where e.student_id = me.id and e.group_id = any (gs)), '[]'),
    'certificates', coalesce((select jsonb_agg(jsonb_build_object('group_id', c.group_id, 'status', c.status))
      from public.certificate_orders c where c.student_id = me.id and c.group_id = any (gs)), '[]'),
    'leaves', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'group_id', r.group_id, 'start', r.start_date, 'end', r.end_date, 'reason', r.reason, 'status', r.status, 'note', r.note, 'created_at', r.created_at, 'decided_at', r.decided_at) order by r.created_at desc)
      from public.student_leave r where r.student_id = me.id and r.group_id = any (gs)), '[]'),
    'notices', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'group_id', n.group_id, 'body', n.body, 'created_at', n.created_at, 'by', (select p.display_name from public.profiles p where p.id = n.created_by)) order by n.created_at desc)
      from (select * from public.class_notices x where x.group_id = any (gs) order by x.created_at desc limit 50) n), '[]'));
end $$;

create or replace function public.student_complete_lesson(p_lesson uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.lessons l where l.id = p_lesson and l.status = 'ready' and private.student_in(l.group_id)) then
    raise exception 'Хичээл олдсонгүй.';
  end if;
  insert into public.lesson_progress (student_id, lesson_id) values (private.me_student(), p_lesson) on conflict do nothing;
end $$;

create or replace function public.student_submit(p_assignment uuid, p_body text, p_file_path text default null, p_file_name text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me_student(); g uuid; v_body text := nullif(btrim(coalesce(p_body, '')), '');
begin
  select a.group_id into g from public.assignments a where a.id = p_assignment and private.student_in(a.group_id);
  if g is null then raise exception 'Даалгавар олдсонгүй.'; end if;
  if v_body is null and p_file_path is null then raise exception 'Хариултаа бичих эсвэл файл хавсаргана уу.'; end if;
  if p_file_path is not null and p_file_path not like g::text || '/homework/' || me::text || '/%' then raise exception 'Файлын зам буруу байна.'; end if;
  insert into public.submissions (assignment_id, student_id, body, file_path, file_name)
  values (p_assignment, me, v_body, p_file_path, case when p_file_path is not null then left(p_file_name, 200) end)
  on conflict (assignment_id, student_id) do update
    set body = excluded.body, file_path = excluded.file_path, file_name = excluded.file_name, submitted_at = now()
  where public.submissions.graded_at is null;
  if not found then raise exception 'Үнэлэгдсэн даалгаврыг дахин илгээх боломжгүй.'; end if;
end $$;

create or replace function public.student_request_leave(p_group uuid, p_start date, p_end date, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me_student();
begin
  if me is null or not private.student_in(p_group) then raise exception 'Анги олдсонгүй.'; end if;
  if p_start is null or p_end is null or p_start < private.ub_today() or p_end < p_start or p_end - p_start > 60 then
    raise exception 'Огноогоо шалгана уу.';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'Шалтгаанаа бичнэ үү.'; end if;
  if exists (select 1 from public.student_leave r where r.student_id = me and r.group_id = p_group and r.status <> 'rejected'
               and r.start_date <= p_end and r.end_date >= p_start) then
    raise exception 'Энэ хугацаанд хүсэлт илгээсэн байна.';
  end if;
  insert into public.student_leave (group_id, student_id, start_date, end_date, reason) values (p_group, me, p_start, p_end, btrim(p_reason));
end $$;

-- One function for both kinds of account: the first-password form does not need to know which one is signed in.
create or replace function public.password_changed() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set must_change_password = false where id = auth.uid();
  update public.students set must_change_password = false where user_id = auth.uid();
$$;

-- ───────────────────────────────────────── files (private bucket; pages open them through short-lived signed links)
--   <group>/lessons/<file>            lesson material, uploaded by whoever teaches the group
--   <group>/homework/<student>/<file> homework, uploaded by that student
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('class-files', 'class-files', false, 20971520, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.class_file(p_name text, p_op text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  part text[] := string_to_array(p_name, '/');
  is_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  g uuid; s uuid;
begin
  if coalesce(part[1], '') !~ is_uuid then return false; end if;
  g := part[1]::uuid;
  if part[2] = 'lessons' and cardinality(part) = 3 then
    if p_op <> 'read' then return private.can_teach_group(g); end if;
    return private.can_read_group(g) or (private.student_in(g) and exists (
      select 1 from public.lessons l where l.file_path = p_name and l.group_id = g and l.status = 'ready'));
  elsif part[2] = 'homework' and cardinality(part) = 4 and part[3] ~ is_uuid then
    s := part[3]::uuid;
    if p_op = 'read' then return coalesce(s = private.me_student(), false) or private.can_teach_group(g) or private.can_manage_student(s); end if;
    if p_op = 'add' then
      return coalesce(s = private.me_student(), false) and private.student_in(g)
         and (select count(*) from storage.objects o where o.bucket_id = 'class-files' and o.name like g::text || '/homework/' || s::text || '/%') < 60;
    end if;
  end if;
  return false;
end $$;

drop policy if exists class_files_read on storage.objects;
create policy class_files_read on storage.objects for select to authenticated
  using (bucket_id = 'class-files' and private.class_file(name, 'read'));
drop policy if exists class_files_add on storage.objects;
create policy class_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'class-files' and private.class_file(name, 'add'));
drop policy if exists class_files_delete on storage.objects;
create policy class_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'class-files' and private.class_file(name, 'delete'));

-- ───────────────────────────────────────── grants
do $$
declare t text;
begin
  foreach t in array array['class_groups', 'students', 'class_members', 'student_payments', 'lessons', 'lesson_progress', 'class_sessions',
                           'class_attendance', 'assignments', 'submissions', 'practice_log', 'exam_results', 'student_leave', 'class_notices'] loop
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['lessons', 'class_sessions', 'class_attendance', 'assignments', 'practice_log', 'exam_results', 'class_notices'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
revoke execute on function public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean, smallint, uuid[], smallint[], time, time, text, smallint),
  public.add_student(text, text, uuid, numeric, date, numeric, text, uuid, date, uuid), public.save_class_member(uuid, uuid, numeric, date, text),
  public.update_student(uuid, text, text, boolean, uuid), public.reset_student_password(uuid),
  public.record_student_payment(uuid, uuid, numeric, date, text, text), public.delete_student_payment(uuid),
  public.grade_submission(uuid, uuid, smallint, text), public.decide_student_leave(uuid, text, text),
  public.student_me(), public.student_home(), public.student_complete_lesson(uuid), public.student_submit(uuid, text, text, text),
  public.student_request_leave(uuid, date, date, text), public.password_changed() from public, anon;
grant execute on function public.save_class_group(uuid, text, text, smallint, uuid, date, date, smallint, boolean, smallint, uuid[], smallint[], time, time, text, smallint),
  public.add_student(text, text, uuid, numeric, date, numeric, text, uuid, date, uuid), public.save_class_member(uuid, uuid, numeric, date, text),
  public.update_student(uuid, text, text, boolean, uuid), public.reset_student_password(uuid),
  public.record_student_payment(uuid, uuid, numeric, date, text, text), public.delete_student_payment(uuid),
  public.grade_submission(uuid, uuid, smallint, text), public.decide_student_leave(uuid, text, text),
  public.student_me(), public.student_home(), public.student_complete_lesson(uuid), public.student_submit(uuid, text, text, text),
  public.student_request_leave(uuid, date, date, text), public.password_changed() to authenticated;
revoke execute on function private.me_student(), private.student_in(uuid), private.can_teach_group(uuid), private.can_read_group(uuid),
  private.can_manage_student(uuid), private.teaches_student(uuid), private.ub_today(), private.class_file(text, text) from public, anon;
grant execute on function private.me_student(), private.student_in(uuid), private.can_teach_group(uuid), private.can_read_group(uuid),
  private.can_manage_student(uuid), private.teaches_student(uuid), private.ub_today(), private.class_file(text, text) to authenticated;

-- ───────────────────────────────────────── certificates, personal targets, shared files (migrations/2026-12-14-daily-work.sql)
-- One certificate per student and group. It can be ordered once the final exam is passed and the tuition is paid in full.
-- The certificate fee is kept here and is not part of the tuition income.
create table if not exists public.certificate_orders (
  group_id uuid not null,
  student_id uuid not null,
  status text not null default 'ordered' check (status in ('ordered', 'printing', 'ready', 'delivered')),
  print_name text not null check (char_length(btrim(print_name)) between 3 and 80),
  fee numeric(12, 0) not null check (fee >= 0),
  paid_on date not null,
  method text not null check (method in ('transfer', 'cash', 'card', 'qpay', 'loan', 'other')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (group_id, student_id),
  foreign key (group_id, student_id) references public.class_members (group_id, student_id) on delete cascade
);
alter table public.certificate_orders enable row level security;
drop policy if exists certificate_orders_read on public.certificate_orders;
create policy certificate_orders_read on public.certificate_orders for select to authenticated
  using (private.can_manage_student(student_id) or private.can_teach_group(group_id));

create or replace function public.save_certificate(p_group uuid, p_student uuid, p_status text, p_print_name text, p_fee numeric,
  p_paid_on date, p_method text)
returns public.certificate_orders language plpgsql security definer set search_path = '' as $$
declare r public.certificate_orders;
begin
  if not private.can_manage_student(p_student) then raise exception 'Энэ сурагчийн сертификатыг хариуцах эрхгүй.'; end if;
  if not exists (select 1 from public.exam_results e where e.group_id = p_group and e.student_id = p_student and e.exam = 'final' and e.score >= 70) then
    raise exception 'Төгсөлтийн шалгалтад 70-аас дээш оноо авсны дараа захиална.';
  end if;
  if (select m.fee from public.class_members m where m.group_id = p_group and m.student_id = p_student)
     > (select coalesce(sum(p.amount), 0) from public.student_payments p where p.group_id = p_group and p.student_id = p_student and p.approval <> 'rejected') then
    raise exception 'Сургалтын төлбөр дутуу байна.';
  end if;
  -- the second course of a two-course enrolment has fee 0: its price is inside the first class (2026-12-22)
  if exists (select 1 from public.class_members m where m.group_id = p_group and m.student_id = p_student and m.fee = 0)
     and exists (select 1 from public.class_members m where m.student_id = p_student and m.group_id <> p_group and m.status <> 'left'
                   and m.fee > (select coalesce(sum(p.amount), 0) from public.student_payments p where p.group_id = m.group_id and p.student_id = p_student and p.approval <> 'rejected')) then
    raise exception 'Сургалтын төлбөр дутуу байна.';
  end if;
  if p_paid_on is null or p_paid_on > private.ub_today() then raise exception 'Төлсөн огноогоо шалгана уу.'; end if;
  insert into public.certificate_orders (group_id, student_id, status, print_name, fee, paid_on, method, created_by)
  values (p_group, p_student, p_status, btrim(p_print_name), p_fee, p_paid_on, p_method, auth.uid())
  on conflict (group_id, student_id) do update set status = excluded.status, print_name = excluded.print_name, fee = excluded.fee,
    paid_on = excluded.paid_on, method = excluded.method, updated_at = now()
  returning * into r;
  return r;
end $$;

-- Targets a leader sets for one person. Without a row the pages use their default targets.
create table if not exists public.staff_targets (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  revenue numeric(12, 0)[] not null check (cardinality(revenue) = 3 and 0 < all (revenue)),
  students int[] not null check (cardinality(students) = 3 and 0 < all (students)),
  set_by uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.staff_targets enable row level security;
drop policy if exists staff_targets_read on public.staff_targets;
create policy staff_targets_read on public.staff_targets for select to authenticated
  using (profile_id = (select auth.uid()) or private.can_assign(profile_id));
drop policy if exists staff_targets_add on public.staff_targets;
create policy staff_targets_add on public.staff_targets for insert to authenticated
  with check (private.can_assign(profile_id) and set_by = (select auth.uid()));
drop policy if exists staff_targets_change on public.staff_targets;
create policy staff_targets_change on public.staff_targets for update to authenticated
  using (private.can_assign(profile_id)) with check (private.can_assign(profile_id) and set_by = (select auth.uid()));

-- Файлууд: every file belongs to the person who added it, who chooses who else sees it. Path: <owner>/<file>.
create table if not exists public.staff_files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  mime text not null check (char_length(mime) <= 150),
  size bigint not null check (size between 1 and 26214400),
  path text not null unique,
  scope text not null default 'own' check (scope in ('own', 'branch', 'all')),
  branch_id smallint references public.branches (id),
  created_at timestamptz not null default now(),
  check (scope <> 'branch' or branch_id is not null)
);
create index if not exists staff_files_owner_idx on public.staff_files (owner_id);
-- Test accounts and real staff never see each other's files.
create or replace function private.same_side(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles me join public.profiles t on t.id = target
                  where me.id = auth.uid() and me.active and t.hidden = me.hidden)
$$;
alter table public.staff_files enable row level security;
drop policy if exists staff_files_read on public.staff_files;
create policy staff_files_read on public.staff_files for select to authenticated
  using ((select private.me_level()) is not null and (owner_id = (select auth.uid()) or (private.same_side(owner_id)
         and (scope = 'all' or (scope = 'branch' and ((select private.is_gd()) or branch_id = (select private.me_branch())))))));
drop policy if exists staff_files_add on public.staff_files;
create policy staff_files_add on public.staff_files for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.me_level()) is not null and path like (select auth.uid())::text || '/%'
              and (scope <> 'branch' or branch_id = (select private.me_branch())));
drop policy if exists staff_files_delete on public.staff_files;
create policy staff_files_delete on public.staff_files for delete to authenticated
  using (owner_id = (select auth.uid()) or (scope <> 'own' and private.can_assign(owner_id)));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('staff-files', 'staff-files', false, 26214400, null)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = null;

create or replace function private.staff_file(p_name text, p_op text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.me_level() is null then return false; end if;
  if split_part(p_name, '/', 1) = auth.uid()::text then
    -- the plan has 1 GB in all: the library stops at 700 MB so homework and lessons keep their room
    return p_op <> 'add' or ((select coalesce(sum(f.size), 0) from public.staff_files f) < 734003200
       and (select count(*) from storage.objects o where o.bucket_id = 'staff-files' and o.name like auth.uid()::text || '/%') < 300);
  end if;
  if p_op = 'add' then return false; end if;
  return exists (select 1 from public.staff_files f where f.path = p_name and private.same_side(f.owner_id) and f.scope <> 'own'
     and case when p_op = 'delete' then private.can_assign(f.owner_id)
              else f.scope = 'all' or private.is_gd() or f.branch_id = private.me_branch() end);
end $$;
drop policy if exists staff_files_open on storage.objects;
create policy staff_files_open on storage.objects for select to authenticated
  using (bucket_id = 'staff-files' and private.staff_file(name, 'read'));
drop policy if exists staff_files_upload on storage.objects;
create policy staff_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'staff-files' and private.staff_file(name, 'add'));
drop policy if exists staff_files_remove on storage.objects;
create policy staff_files_remove on storage.objects for delete to authenticated
  using (bucket_id = 'staff-files' and private.staff_file(name, 'delete'));

revoke all on public.certificate_orders, public.staff_targets, public.staff_files from anon, authenticated;
grant select on public.certificate_orders, public.staff_targets, public.staff_files to authenticated;
grant insert, update on public.staff_targets to authenticated;
grant insert, delete on public.staff_files to authenticated;

-- ───────────────────────────────────────── AI reading of registrations (owner request 2026-12-14)
-- The Edge Function read-registration asks here, as the signed-in person, before every paid call: only managers and
-- leaders may use it, 60 readings a day each. Only the count is kept, never the text or the photo.
create table if not exists public.ai_reads (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  n int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_reads enable row level security;
revoke all on public.ai_reads from anon, authenticated;
create or replace function public.ai_read_start() returns int language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); used int;
begin
  if me is null or coalesce(private.me_level(), 0) < 1 then raise exception 'Зөвхөн менежер, удирдлага ашиглана.'; end if;
  insert into public.ai_reads as a (user_id, day, n) values (me, private.ub_today(), 1)
    on conflict (user_id, day) do update set n = a.n + 1 returning a.n into used;
  if used > 60 then raise exception 'Өнөөдрийн AI унших хязгаар (60) дууслаа. Гараар бөглөнө үү.'; end if;
  return used;
end $$;

-- ───────────────────────────────────────── grants and realtime
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.submit_web_lead(text, text, text, text) to anon;
grant execute on function public.track_web(text, text, text) to anon;
grant execute on function public.web_registration_options() to anon;
grant execute on function public.register_web(text, text, text, uuid, smallint, jsonb) to anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function private.me_level(), private.me_branch(), private.me_hidden(), private.is_gd(),
  private.can_assign(uuid), private.can_see_branch(smallint), private.is_member(uuid), private.can_review_leave(uuid),
  private.me_student(), private.student_in(uuid), private.can_teach_group(uuid), private.can_read_group(uuid),
  private.can_manage_student(uuid), private.teaches_student(uuid), private.ub_today(), private.class_file(text, text),
  private.same_side(uuid), private.staff_file(text, text)
  to authenticated;

do $$
declare t text;
begin
  foreach t in array array['messages', 'tasks', 'conversation_members', 'conversations', 'leads', 'leave_requests'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ───────────────────────────────────────── one-time account seed (postgres only)
-- 1 general director, 1 branch director (branch 1), 1 senior manager per branch, 8 managers + 2 teachers per branch.
-- Display names are position placeholders; each person sets their real name in Профайл, the director can rename in Данс.
create or replace function private.seed_accounts()
returns table (login text, display_name text, position_name text, branch text, password text)
language plpgsql security definer set search_path = '' as $$
declare b int; i int;
begin
  if exists (select 1 from public.profiles p where not p.hidden) then
    raise exception 'Данснууд аль хэдийн үүссэн байна.';
  end if;
  login := 'zahiral'; display_name := 'Ерөнхий захирал'; position_name := 'Ерөнхий захирал'; branch := 'Бүх салбар';
  password := private.create_account(login, display_name, 'general_director', null); return next;
  login := 's1.zahiral'; display_name := 'Салбар 1 · Захирал'; position_name := 'Салбарын захирал'; branch := 'Салбар 1';
  password := private.create_account(login, display_name, 'branch_director', 1::smallint); return next;
  for b in 1..3 loop
    login := 's' || b || '.ahlah'; display_name := 'Салбар ' || b || ' · Ахлах менежер'; position_name := 'Ахлах менежер'; branch := 'Салбар ' || b;
    password := private.create_account(login, display_name, 'senior_manager', b::smallint); return next;
    for i in 1..8 loop
      login := 's' || b || '.menejer' || i; display_name := 'Салбар ' || b || ' · Менежер ' || i; position_name := 'Менежер';
      password := private.create_account(login, display_name, 'manager', b::smallint); return next;
    end loop;
    for i in 1..2 loop
      login := 's' || b || '.bagsh' || i; display_name := 'Салбар ' || b || ' · Багш ' || i; position_name := 'Багш';
      password := private.create_account(login, display_name, 'teacher', b::smallint); return next;
    end loop;
  end loop;
  perform private.sync_channels();
end $$;
revoke execute on function private.seed_accounts() from public, anon, authenticated;

-- 2026-12-17: staff profile photos and files/photos in chat (owner request).

-- ───────────────────────── profile photos: private bucket, any signed-in staff member may look, each writes only their own folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists avatars_read on storage.objects;
create policy avatars_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and private.me_level() is not null);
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

-- ───────────────────────────────────────── payment approval (owner request 2026-12-17)
-- A payment a manager records counts as income only after a senior manager or branch director (own branch) or the general
-- director approves it; money a leader records is approved at once. See migrations/2026-12-17-payment-approval.sql.
-- ───────────── who approves
create or replace function private.can_approve(b smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles me where me.id = auth.uid() and me.active
                  and (me.level = 4 or (me.level >= 2 and b is not null and me.branch_id = b)))
$$;
grant execute on function private.can_approve(smallint) to authenticated;

-- ───────────── class payments: a new row waits unless a leader of that branch recorded it, or it is the enrolment amount a
-- leader already approved, carried into the class unchanged (add_student from an Элссэн lead). approve_payment sets
-- 'rise.pay_ok' for its own writes.
create or replace function private.student_payments_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or current_setting('rise.pay_ok', true) = 'on' then return new; end if;  -- SQL editor / trusted caller
  if private.can_approve((select s.branch_id from public.students s where s.id = new.student_id)) then
    new.approval := 'approved'; new.approved_by := auth.uid(); new.approved_at := now();
  elsif exists (select 1 from public.students s join public.leads l on l.id = s.lead_id
                 where s.id = new.student_id and l.pay_approval = 'approved' and l.amount = new.amount)
        and not exists (select 1 from public.student_payments p where p.student_id = new.student_id) then
    -- the first class payment of someone whose enrolment amount a leader already approved, carried over unchanged
    select 'approved', l.pay_approved_by, coalesce(l.pay_approved_at, now()) into new.approval, new.approved_by, new.approved_at
      from public.students s join public.leads l on l.id = s.lead_id where s.id = new.student_id;
  else
    new.approval := 'pending'; new.approved_by := null; new.approved_at := null;
  end if;
  new.reject_reason := null;
  return new;
end $$;
drop trigger if exists student_payments_before_insert on public.student_payments;
create trigger student_payments_before_insert before insert on public.student_payments
  for each row execute function private.student_payments_before_insert();

-- ───────────── enrolment amount on a lead: waits again whenever the amount, the paid day or the status changes, unless a
-- leader of the lead's branch makes the change. Staff cannot set the approval columns themselves.
create or replace function private.leads_pay_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or current_setting('rise.pay_ok', true) = 'on' then return new; end if;
  if new.status <> 'enrolled' then
    new.pay_approval := 'approved'; new.pay_approved_by := null; new.pay_approved_at := null; new.pay_reject_reason := null;
  elsif tg_op = 'INSERT' or old.status is distinct from 'enrolled' or new.amount is distinct from old.amount
        or new.enrolled_at is distinct from old.enrolled_at then
    if private.can_approve(new.branch_id) then
      new.pay_approval := 'approved'; new.pay_approved_by := auth.uid(); new.pay_approved_at := now();
    else
      new.pay_approval := 'pending'; new.pay_approved_by := null; new.pay_approved_at := null;
    end if;
    new.pay_reject_reason := null;
  else
    new.pay_approval := old.pay_approval; new.pay_approved_by := old.pay_approved_by;
    new.pay_approved_at := old.pay_approved_at; new.pay_reject_reason := old.pay_reject_reason;
  end if;
  return new;
end $$;
-- runs after leads_before_write (trigger names fire in alphabetical order), so enrolled_at is already final
drop trigger if exists leads_pay_approval on public.leads;
create trigger leads_pay_approval before insert or update on public.leads
  for each row execute function private.leads_pay_approval();

-- ───────────── waiting list for the approver: everything of the branches they approve that is not approved yet
-- (rejected rows stay listed so the decision can be changed). Enrolment amounts of people who already have a class
-- record are left out: their class payments are what counts.
create or replace function public.pending_payments()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare lvl smallint := private.me_level();
begin
  if lvl is null or lvl < 2 then raise exception 'Төлбөрийг ахлах менежер, салбарын захирал, ерөнхий захирал батална.'; end if;
  return coalesce((select jsonb_agg(x order by x->>'state', x->>'created_at') from (
    select jsonb_build_object('kind', 'lead', 'id', l.id, 'name', l.name, 'course', l.course, 'amount', l.amount,
             'paid_on', (l.enrolled_at at time zone 'Asia/Ulaanbaatar')::date, 'method', null,
             'manager', o.display_name, 'branch', b.name, 'branch_id', l.branch_id, 'created_at', l.updated_at,
             'state', l.pay_approval, 'reason', l.pay_reject_reason, 'balance', l.balance) x
      from public.leads l left join public.profiles o on o.id = l.owner_id left join public.branches b on b.id = l.branch_id
     where l.status = 'enrolled' and l.amount > 0 and l.pay_approval <> 'approved' and private.can_approve(l.branch_id)
       and not exists (select 1 from public.students s where s.lead_id = l.id)
    union all
    select jsonb_build_object('kind', 'lead_payment', 'id', p.id, 'name', l.name, 'course', l.course, 'amount', p.amount,
             'paid_on', p.paid_on, 'method', p.method, 'manager', coalesce(o.display_name, r.display_name),
             'branch', b.name, 'branch_id', l.branch_id, 'created_at', p.created_at, 'state', p.approval, 'reason', p.reject_reason, 'balance', l.balance)
      from public.lead_payments p join public.leads l on l.id = p.lead_id
      left join public.profiles o on o.id = l.owner_id left join public.profiles r on r.id = p.recorded_by
      left join public.branches b on b.id = l.branch_id
     where l.status = 'enrolled' and p.approval <> 'approved' and private.can_approve(l.branch_id)
    union all
    select jsonb_build_object('kind', 'payment', 'id', p.id, 'name', s.name, 'course', g.name, 'amount', p.amount,
             'paid_on', p.paid_on, 'method', p.method, 'manager', coalesce(o.display_name, r.display_name),
             'branch', b.name, 'branch_id', s.branch_id, 'created_at', p.created_at, 'state', p.approval, 'reason', p.reject_reason)
      from public.student_payments p join public.students s on s.id = p.student_id
      left join public.class_groups g on g.id = p.group_id left join public.profiles o on o.id = s.manager_id
      left join public.profiles r on r.id = p.recorded_by left join public.branches b on b.id = s.branch_id
     where p.approval <> 'approved' and private.can_approve(s.branch_id)
    limit 500) t), '[]'::jsonb);
end $$;

-- Approve (p_ok true) or reject with a reason (p_ok false) one payment. p_kind: 'lead' (enrolment amount), 'lead_payment'
-- (balance paid before a class) or 'payment' (class payment).
create or replace function public.approve_payment(p_kind text, p_id uuid, p_ok boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not coalesce(p_ok, false) and v_reason is null then raise exception 'Татгалзах шалтгаанаа бичнэ үү.'; end if;
  perform set_config('rise.pay_ok', 'on', true);
  if p_kind = 'lead' then
    update public.leads l set pay_approval = case when p_ok then 'approved' else 'rejected' end,
           pay_approved_by = auth.uid(), pay_approved_at = now(), pay_reject_reason = case when p_ok then null else left(v_reason, 200) end
     where l.id = p_id and l.status = 'enrolled' and private.can_approve(l.branch_id);
  elsif p_kind = 'lead_payment' then
    update public.lead_payments p set approval = case when p_ok then 'approved' else 'rejected' end,
           approved_by = auth.uid(), approved_at = now(), reject_reason = case when p_ok then null else left(v_reason, 200) end
      from public.leads l
     where p.id = p_id and l.id = p.lead_id and private.can_approve(l.branch_id);
  elsif p_kind = 'payment' then
    update public.student_payments p set approval = case when p_ok then 'approved' else 'rejected' end,
           approved_by = auth.uid(), approved_at = now(), reject_reason = case when p_ok then null else left(v_reason, 200) end
      from public.students s
     where p.id = p_id and s.id = p.student_id and private.can_approve(s.branch_id);
  end if;
  if not found then
    perform set_config('rise.pay_ok', 'off', true);
    raise exception 'Төлбөр олдсонгүй эсвэл батлах эрхгүй.';
  end if;
  perform set_config('rise.pay_ok', 'off', true);
end $$;

revoke execute on function public.pending_payments(), public.approve_payment(text, uuid, boolean, text) from public, anon;
grant execute on function public.pending_payments(), public.approve_payment(text, uuid, boolean, text) to authenticated;

-- ───────────── balance payments (owner request 2026-12-22)
-- leads.balance goes down with every payment that is not refused, and comes back when one is refused or removed.
create or replace function private.lead_payments_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_lead uuid := case when tg_op = 'DELETE' then old.lead_id else new.lead_id end;
  v_was numeric := 0; v_is numeric := 0;
begin
  if tg_op <> 'INSERT' and old.approval <> 'rejected' then v_was := old.amount; end if;
  if tg_op <> 'DELETE' and new.approval <> 'rejected' then v_is := new.amount; end if;
  perform set_config('rise.balance', 'on', true);
  update public.leads l set balance = greatest(0, coalesce(l.balance, 0) + v_was - v_is),
         balance_paid = (select coalesce(sum(p.amount), 0) from public.lead_payments p where p.lead_id = v_lead and p.approval = 'approved')
   where l.id = v_lead;
  perform set_config('rise.balance', 'off', true);
  return null;
end $$;
drop trigger if exists lead_payments_sync on public.lead_payments;
create trigger lead_payments_sync after insert or delete or update of approval, amount on public.lead_payments
  for each row execute function private.lead_payments_sync();

create or replace function public.record_lead_payment(p_lead uuid, p_amount numeric, p_day date, p_method text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.leads; r public.lead_payments; v_ok boolean;
begin
  -- the lead row is locked, so two people recording at the same moment cannot both pass the balance check
  select * into l from public.leads x where x.id = p_lead and (x.owner_id = auth.uid() or private.can_see_branch(x.branch_id)) for update;
  if l.id is null or coalesce(private.me_level(), 0) < 1 then raise exception 'Энэ хүний төлбөрийг бүртгэх эрхгүй.'; end if;
  if l.status <> 'enrolled' then raise exception 'Үлдэгдэл төлбөрийг элссэн хүнд бүртгэнэ.'; end if;
  if exists (select 1 from public.students s where s.lead_id = p_lead) then raise exception 'Энэ хүн ангид бүртгэгдсэн. Төлбөрийг Анги хэсэгт бүртгэнэ үү.'; end if;
  if p_day is null or p_day > private.ub_today() then raise exception 'Төлсөн огноогоо шалгана уу.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Төлбөрийн дүнгээ шалгана уу.'; end if;
  if p_amount > coalesce(l.balance, 0) then
    raise exception '%', case when coalesce(l.balance, 0) = 0 then 'Төлбөр бүрэн төлөгдсөн байна.'
                              else 'Үлдэгдэл ' || private.money(l.balance) || ' байна. Дүнгээ шалгана уу.' end;
  end if;
  v_ok := private.can_approve(l.branch_id);
  insert into public.lead_payments (lead_id, amount, paid_on, method, recorded_by, approval, approved_by, approved_at)
  values (p_lead, p_amount, p_day, p_method, auth.uid(), case when v_ok then 'approved' else 'pending' end,
          case when v_ok then auth.uid() end, case when v_ok then now() end) returning * into r;
  select * into l from public.leads x where x.id = p_lead;
  return jsonb_build_object('lead', to_jsonb(l), 'payment', to_jsonb(r));
end $$;

-- A wrong entry is removed by a leader, as with class payments.
create or replace function public.delete_lead_payment(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.lead_payments p using public.leads l
   where p.id = p_id and l.id = p.lead_id and private.can_see_branch(l.branch_id);
  if not found then raise exception 'Буруу бүртгэсэн төлбөрийг зөвхөн удирдлага устгана.'; end if;
end $$;
revoke execute on function public.record_lead_payment(uuid, numeric, date, text), public.delete_lead_payment(uuid) from public, anon;
grant execute on function public.record_lead_payment(uuid, numeric, date, text), public.delete_lead_payment(uuid) to authenticated;


-- 2026-12-17: two-step sign-in (password + 6-digit code from an authenticator app) for leaders.
-- Leaders = general director, branch directors, senior managers (level >= 2). Their data opens only in a session that
-- has passed the second step (JWT "aal" = aal2). A leader who has not set it up yet can still sign in with the password,
-- but the server returns nothing until they finish the setup; the sign-in page walks them through it first.
-- Recovery: a general director clears another person's two-step setup (admin_reset_two_step); that person sets it up
-- again at their next sign-in. Two general director accounts can do this for each other; the SQL editor is the last resort:
--   delete from auth.mfa_factors where user_id = (select id from public.profiles where login = '<login>');

-- true when the signed-in person may read and change data in this session.
create or replace function private.two_step_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (select 1 from public.profiles where id = auth.uid() and active and level >= 2)
$$;
grant execute on function private.two_step_ok() to anon, authenticated;

-- Every API request (tables and functions) runs this first. Anonymous visitors and students pass straight through.
create or replace function public.rise_before_request() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.two_step_ok() then
    raise exception 'TWO_STEP_REQUIRED' using errcode = '42501',
      hint = 'Удирдлагын данс 2 алхамт баталгаажуулалтаар нэвтэрнэ.';
  end if;
end $$;
revoke all on function public.rise_before_request() from public;
grant execute on function public.rise_before_request() to anon, authenticated, service_role;
alter role authenticator set pgrst.db_pre_request to 'public.rise_before_request';
notify pgrst, 'reload config';

-- Realtime and file storage do not pass through the API above, so every table and the file store get the same rule.
do $$
declare t record;
begin
  for t in select schemaname, tablename from pg_tables
            where (schemaname = 'public' and rowsecurity) or (schemaname = 'storage' and tablename = 'objects') loop
    execute format('drop policy if exists two_step on %I.%I', t.schemaname, t.tablename);
    execute format('create policy two_step on %I.%I as restrictive for all to authenticated using ((select private.two_step_ok())) with check ((select private.two_step_ok()))',
                   t.schemaname, t.tablename);
  end loop;
end $$;

-- Lost or replaced phone: the general director clears the person's authenticator and signs them out everywhere.
create or replace function public.admin_reset_two_step(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_gd() then raise exception 'Зөвхөн ерөнхий захирал 2 алхамт баталгаажуулалтыг шинэчилнэ.'; end if;
  if p_user = auth.uid() then raise exception 'Өөрийнхөө тохиргоог өөр ерөнхий захирлын данснаас шинэчилнэ.'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'Данс олдсонгүй.'; end if;
  delete from auth.mfa_factors where user_id = p_user;
  delete from auth.sessions where user_id = p_user;
end $$;
revoke all on function public.admin_reset_two_step(uuid) from public, anon;
grant execute on function public.admin_reset_two_step(uuid) to authenticated;

-- ───────────────────────────────────────── chat reactions and replies (owner request 2026-12-18, migrations/2026-12-18-chat-reactions-replies.sql)
-- 2026-12-18: emoji reactions on staff chat messages (owner request), like Messenger: each person puts at most one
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

-- 2026-12-18: every account (staff and students) keeps a verified e-mail address (owner request).
-- It is used for a 6-digit code when somebody forgets the password, and when a leader loses the phone with the
-- authenticator app. The e-mail alone never opens an account: after a password reset a leader still enters the phone
-- code, and a lost phone is replaced only after the password AND the e-mail code. Codes are sent by the Edge Function
-- `account-email`; the functions named svc_* below are for that function alone (service role).


create or replace function private.code_hash(p_user uuid, p_code text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(p_user::text || ':' || p_code, 'sha256'), 'hex')
$$;

-- A new code for (user, purpose). At most 5 codes an hour for one person; older unused codes of the same purpose stop working.
create or replace function private.issue_code(p_user uuid, p_purpose text, p_email text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_code text := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000))::text, 6, '0');
begin
  if (select count(*) from private.email_codes where user_id = p_user and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Хэт олон код хүссэн байна. 1 цагийн дараа дахин оролдоно уу.';
  end if;
  update private.email_codes set used_at = now() where user_id = p_user and purpose = p_purpose and used_at is null;
  insert into private.email_codes (user_id, purpose, email, code_hash, expires_at)
  values (p_user, p_purpose, lower(btrim(p_email)), private.code_hash(p_user, v_code), now() + interval '15 minutes');
  delete from private.email_codes where created_at < now() - interval '2 days';
  return v_code;
end $$;

-- Checks a code; true once, for the newest unused code. Five wrong tries end that code.
create or replace function private.use_code(p_user uuid, p_purpose text, p_code text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare r private.email_codes;
begin
  select * into r from private.email_codes
   where user_id = p_user and purpose = p_purpose and used_at is null and expires_at > now()
   order by created_at desc limit 1 for update;
  if r.id is null then return null; end if;
  if r.code_hash <> private.code_hash(p_user, regexp_replace(coalesce(p_code, ''), '\D', '', 'g')) then
    update private.email_codes set attempts = attempts + 1, used_at = case when attempts + 1 >= 5 then now() end where id = r.id;
    return null;
  end if;
  update private.email_codes set used_at = now() where id = r.id;
  return r.email;
end $$;

-- ───────────────────────── for the signed-in person
-- {email, verified}: the page asks for an e-mail until it is verified.
create or replace function public.my_email() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('email', e.email, 'verified', e.verified_at is not null)
    from (select auth.uid() as id) me left join private.account_emails e on e.user_id = me.id
   where me.id is not null
$$;
revoke all on function public.my_email() from public, anon;
grant execute on function public.my_email() to authenticated;

-- Confirms the code sent to a new address and saves the address.
create or replace function public.confirm_my_email(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_email text;
begin
  if auth.uid() is null then raise exception 'Нэвтрээгүй байна.'; end if;
  v_email := private.use_code(auth.uid(), 'verify', p_code);
  if v_email is null then raise exception 'Код буруу эсвэл хугацаа нь дууссан байна.'; end if;
  insert into private.account_emails (user_id, email, verified_at) values (auth.uid(), v_email, now())
  on conflict (user_id) do update set email = excluded.email, verified_at = now(), updated_at = now();
  return public.my_email();
end $$;
revoke all on function public.confirm_my_email(text) from public, anon;
grant execute on function public.confirm_my_email(text) to authenticated;

-- ───────────────────────── for the Edge Function (service role only)
-- The signed-in person asks for a code to a new address: the Edge Function checks who they are, then calls this.
create or replace function public.svc_code_for_new_email(p_user uuid, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if lower(btrim(p_email)) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or lower(btrim(p_email)) like '%@therise.invalid' then
    raise exception 'Имэйл хаяг буруу байна.';
  end if;
  return private.issue_code(p_user, 'verify', p_email);
end $$;

-- Forgotten password / lost phone: the account behind a sign-in name and its verified address (no rows when none).
create or replace function public.svc_account(p_auth_email text)
returns table (user_id uuid, email text, leader boolean, active boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, e.email,
         exists (select 1 from public.profiles p where p.id = u.id and p.level >= 2),
         coalesce((select p.active from public.profiles p where p.id = u.id),
                  (select s.active from public.students s where s.user_id = u.id), false)
    from auth.users u join private.account_emails e on e.user_id = u.id and e.verified_at is not null
   where u.email = lower(btrim(p_auth_email))
$$;

create or replace function public.svc_issue_code(p_user uuid, p_purpose text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_email text := (select email from private.account_emails where user_id = p_user and verified_at is not null);
begin
  if p_purpose not in ('reset', 'phone') or v_email is null then raise exception 'no verified email'; end if;
  return private.issue_code(p_user, p_purpose, v_email);
end $$;

-- Uses a code. For 'phone' the old authenticator is removed, so the person sets up the new phone right away.
-- For 'reset' the person is signed out everywhere; the Edge Function then sets the new password.
create or replace function public.svc_use_code(p_user uuid, p_purpose text, p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_purpose not in ('reset', 'phone') or private.use_code(p_user, p_purpose, p_code) is null then return false; end if;
  if p_purpose = 'phone' then delete from auth.mfa_factors where user_id = p_user; end if;
  if p_purpose = 'reset' then
    delete from auth.sessions where user_id = p_user;
    update public.profiles set must_change_password = false where id = p_user;
    update public.students set must_change_password = false where user_id = p_user;
  end if;
  return true;
end $$;

revoke all on function public.svc_code_for_new_email(uuid, text), public.svc_account(text), public.svc_issue_code(uuid, text),
  public.svc_use_code(uuid, text, text) from public, anon, authenticated;
grant execute on function public.svc_code_for_new_email(uuid, text), public.svc_account(text), public.svc_issue_code(uuid, text),
  public.svc_use_code(uuid, text, text) to service_role;
-- 2026-12-18 (owner request): a new staff member is greeted in «Бүх ажилтан» with the owner's chosen warm message naming them and their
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
  line text := 'Шинэ %1$s @%2$s, тавтай морил 🤗💛 Чамайг ирсэнд бид бүгд баяртай байна. Хамтдаа олон сайхан амжилт бүтээцгээе ✨';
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
  values (cid, null, 'system', format(line, job, who));
  return null;
exception when others then
  return null; -- a greeting must never stop anyone from signing in
end $$;

drop trigger if exists profiles_welcome on public.profiles;
drop trigger if exists users_first_sign_in_welcome on auth.users;
create trigger users_first_sign_in_welcome after update of last_sign_in_at on auth.users
  for each row execute function private.welcome_new_staff();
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

-- ───────────────────────────────────────── someone leaves the job (owner request 2026-12-18)
-- The general director marks them «Ажлаас чөлөөлөгдсөн»: the account closes (active = false, left_at set) but is kept, and
-- everything they still handle goes to colleagues the director picked (or split evenly in the browser), all in one step:
--   p_moves = [{"kind": "lead" | "student" | "group", "id": "<uuid>", "to": "<profile uuid>"}, …]
-- Leads and students go to an active manager, senior manager or branch director of the same branch; class groups to an
-- active teacher. Lost leads stay with the person (history). Money they already took stays their income (credited_to),
-- so the new manager's income starts with the next payment. Every lead's owner change is logged in lead_events as usual.
-- Nothing changes unless every open lead, active student and active group is handed over.
create or replace function public.offboard_staff(p_user uuid, p_moves jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t public.profiles;
  m jsonb;
  v_kind text; v_id uuid; v_to uuid; v_lead uuid;
  n_leads int := 0; n_students int := 0; n_groups int := 0; v_left int;
begin
  if not private.is_gd() then raise exception 'Зөвхөн ерөнхий захирал ажилтныг чөлөөлнө.'; end if;
  if p_user = auth.uid() then raise exception 'Өөрийгөө чөлөөлөх боломжгүй.'; end if;
  select * into t from public.profiles where id = p_user for update;
  if t.id is null then raise exception 'Данс олдсонгүй.'; end if;
  if t.left_at is not null then raise exception 'Энэ ажилтан аль хэдийн чөлөөлөгдсөн.'; end if;
  if jsonb_typeof(coalesce(p_moves, '[]'::jsonb)) <> 'array' then raise exception 'Хуваарилалт буруу байна.'; end if;
  perform set_config('rise.offboard', 'on', true);

  -- income already taken stays with the person who took it
  update public.student_payments p set credited_to = p_user
    from public.students s where s.id = p.student_id and s.manager_id = p_user and p.credited_to is null;
  update public.lead_payments p set credited_to = p_user
    from public.leads l where l.id = p.lead_id and l.owner_id = p_user and p.credited_to is null;
  update public.leads set credited_to = p_user where owner_id = p_user and status = 'enrolled' and credited_to is null;

  for m in select * from jsonb_array_elements(coalesce(p_moves, '[]'::jsonb)) loop
    begin
      v_kind := m->>'kind'; v_id := (m->>'id')::uuid; v_to := (m->>'to')::uuid;
    exception when others then raise exception 'Хуваарилалт буруу байна.';
    end;
    if v_to is null or v_to = p_user then raise exception 'Хүлээн авах ажилтнаа сонгоно уу.'; end if;
    if v_kind = 'lead' then
      if not exists (select 1 from public.leads l join public.profiles x on x.id = v_to
                      where l.id = v_id and l.owner_id = p_user and x.active and x.hidden = t.hidden and x.level between 1 and 3
                        and x.branch_id = coalesce(l.branch_id, t.branch_id)) then
        raise exception 'Харилцагчийг өөрийн салбарын идэвхтэй менежерт өгнө.';
      end if;
      update public.leads set owner_id = v_to where id = v_id;
      n_leads := n_leads + 1;
    elsif v_kind = 'student' then
      if not exists (select 1 from public.students s join public.profiles x on x.id = v_to
                      where s.id = v_id and s.manager_id = p_user and x.active and x.hidden = t.hidden and x.level between 1 and 3
                        and x.branch_id = s.branch_id) then
        raise exception 'Сурагчийг өөрийн салбарын идэвхтэй менежерт өгнө.';
      end if;
      -- the lead goes along, so the student and their lead stay with one person
      select lead_id into v_lead from public.students where id = v_id;
      update public.leads set owner_id = v_to where id = v_lead and owner_id = p_user;
      update public.students set manager_id = v_to where id = v_id;
      n_students := n_students + 1;
    elsif v_kind = 'group' then
      if not exists (select 1 from public.class_groups g join public.profiles x on x.id = v_to
                      where g.id = v_id and g.teacher_id = p_user and x.active and x.hidden = t.hidden and x.role = 'teacher') then
        raise exception 'Ангийг идэвхтэй багшид өгнө.';
      end if;
      update public.class_groups set teacher_id = v_to, co_teachers = array_remove(co_teachers, v_to) where id = v_id;
      n_groups := n_groups + 1;
    else
      raise exception 'Хуваарилалт буруу байна.';
    end if;
  end loop;

  select (select count(*) from public.leads where owner_id = p_user and status <> 'lost')
       + (select count(*) from public.students where manager_id = p_user and active)
       + (select count(*) from public.class_groups where teacher_id = p_user and active) into v_left;
  if v_left > 0 then raise exception 'Хүлээлгэж өгөөгүй % зүйл үлдлээ. Бүгдийг хуваарилна уу.', v_left; end if;

  -- a class they only helped in goes on with its other teachers
  update public.class_groups set co_teachers = array_remove(co_teachers, p_user) where p_user = any (co_teachers);

  update public.profiles set active = false, left_at = now() where id = p_user;
  delete from auth.sessions where user_id = p_user;
  return jsonb_build_object('leads', n_leads, 'students', n_students, 'groups', n_groups);
end $$;
revoke all on function public.offboard_staff(uuid, jsonb) from public, anon;
grant execute on function public.offboard_staff(uuid, jsonb) to authenticated;

-- ───────────────────────────────────────── phone and browser notifications (migrations/2026-12-19-push-notifications.sql)

create extension if not exists pg_net with schema extensions;

create table if not exists public.push_subscriptions (
  endpoint   text primary key check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh     text not null check (char_length(p256dh) between 20 and 200),
  auth       text not null check (char_length(auth) between 10 and 100),
  agent      text not null default '' check (char_length(agent) <= 300),
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_subscriptions_own on public.push_subscriptions;
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- A device moves to the account now signed in on it (shared office computers): the old owner's row is replaced.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_agent text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Нэвтэрнэ үү.'; end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, agent)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(coalesce(p_agent, ''), 300))
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth,
    agent = excluded.agent, seen_at = now();
end $$;
revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

create table if not exists private.push_config (
  id  smallint primary key check (id = 1),
  url text not null
);
alter table private.push_config enable row level security;
revoke all on private.push_config from public, anon, authenticated;

create or replace function private.push_hook(p_type text, p_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare c private.push_config;
begin
  select * into c from private.push_config where id = 1;
  if c.url is null then return; end if;
  perform net.http_post(url := c.url, body := jsonb_build_object('type', p_type, 'id', p_id),
    headers := jsonb_build_object('content-type', 'application/json'), timeout_milliseconds := 5000);
exception when others then
  raise warning 'push_hook: %', sqlerrm;  -- a notification never blocks the message or task itself
end $$;
revoke execute on function private.push_hook(text, text) from public, anon, authenticated;

-- The function's own VAPID key pair (made on its first run) and a record of what was already sent, so each message
-- or task notifies once however often the function is called. Only the service role (the function) can use these.
create table if not exists private.push_keys (
  id          smallint primary key check (id = 1),
  public_key  text not null,
  private_key text not null,
  created_at  timestamptz not null default now()
);
alter table private.push_keys enable row level security;
revoke all on private.push_keys from public, anon, authenticated;
create table if not exists private.push_sent (
  kind text not null,
  ref  text not null,
  at   timestamptz not null default now(),
  primary key (kind, ref)
);
alter table private.push_sent enable row level security;
revoke all on private.push_sent from public, anon, authenticated;

create or replace function public.push_keys() returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('public_key', public_key, 'private_key', private_key) from private.push_keys where id = 1
$$;
create or replace function public.push_keys_init(p_public text, p_private text) returns void
language sql security definer set search_path = '' as $$
  insert into private.push_keys (id, public_key, private_key) values (1, p_public, p_private) on conflict (id) do nothing
$$;
create or replace function public.push_claim(p_kind text, p_ref text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from private.push_sent where at < now() - interval '2 days';
  insert into private.push_sent (kind, ref) values (p_kind, p_ref) on conflict do nothing;
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke execute on function public.push_keys(), public.push_keys_init(text, text), public.push_claim(text, text) from public, anon, authenticated;
grant execute on function public.push_keys(), public.push_keys_init(text, text), public.push_claim(text, text) to service_role;

create or replace function private.push_on_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'text' and new.deleted_at is null and new.sender_id is not null then
    perform private.push_hook('message', new.id::text);
  end if;
  return null;
end $$;
drop trigger if exists messages_push on public.messages;
create trigger messages_push after insert on public.messages for each row execute function private.push_on_message();

create or replace function private.push_on_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assignee is distinct from new.created_by
     and (tg_op = 'INSERT' or new.assignee is distinct from old.assignee) then
    perform private.push_hook('task', new.id::text);
  end if;
  return null;
end $$;
drop trigger if exists tasks_push on public.tasks;
create trigger tasks_push after insert or update of assignee on public.tasks for each row execute function private.push_on_task();

-- Same leader two-step rule as every other public table (migrations/2026-12-17-leader-two-step.sql).
drop policy if exists two_step on public.push_subscriptions;
create policy two_step on public.push_subscriptions as restrictive for all to authenticated
  using ((select private.two_step_ok())) with check ((select private.two_step_ok()));

-- ───────────── reminders and morning report (migrations/2026-12-21-reminders.sql)

create extension if not exists pg_cron with schema pg_catalog;

-- active, visible staff that may decide a payment of branch b (as private.can_approve)
create or replace function private.pay_deciders(b smallint) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.id), '{}') from public.profiles p
   where p.active and not p.hidden and (p.level = 4 or (p.level >= 2 and b is not null and p.branch_id = b))
$$;
-- who may decide a leave request of `target` (as private.can_review_leave)
create or replace function private.leave_deciders(target uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(me.id), '{}') from public.profiles me join public.profiles t on t.id = target
   where me.active and me.id <> t.id and me.level >= 3 and t.level < me.level
     and (me.level = 4 or t.branch_id = me.branch_id) and t.hidden = me.hidden
$$;
create or replace function private.money(n numeric) returns text language sql immutable set search_path = '' as $$
  select to_char(coalesce(n, 0), 'FM999,999,999,990') || '₮'
$$;
create or replace function private.short_name(n text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(coalesce(n, ''), '^Салбар\s*\d+\s*·\s*', ''))
$$;
revoke execute on function private.pay_deciders(smallint), private.leave_deciders(uuid) from public, anon, authenticated;

-- The notifications for one event, as [{users, title, body, tag}]. Empty when there is nothing (any more) to say.
-- kind 'pay_lead' / 'pay_class' / 'leave': ref = the row id, only while it still waits and is under 10 minutes old.
-- kind 'daily': ref = today's date in Ulaanbaatar (any other day gives nothing).
create or replace function public.push_notes(p_kind text, p_ref text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ulaanbaatar')::date;
  workday boolean := extract(isodow from today) < 7
    and to_char(today, 'MM-DD') <> all ('{01-01,03-08,06-01,07-11,07-12,07-13,07-14,07-15,11-26,12-29}');
  out jsonb := '[]';
  l public.leads; p public.student_payments; lp public.lead_payments; r public.leave_requests;
  who text; b record; n int; s numeric; txt text; ids uuid[];
begin
  if p_kind = 'pay_lead' then
    select * into l from public.leads where id = p_ref::uuid;
    if not found or l.status <> 'enrolled' or l.pay_approval <> 'pending' or l.updated_at < now() - interval '10 minutes' then return out; end if;
    select private.short_name(display_name) into who from public.profiles where id = coalesce(l.owner_id, l.created_by);
    return jsonb_build_array(jsonb_build_object('users', to_jsonb(array_remove(private.pay_deciders(l.branch_id), l.owner_id)),
      'title', 'Төлбөр батлах', 'body', concat_ws(' · ', nullif(who, ''), l.name, private.money(l.amount)), 'tag', 'pay-' || l.id));

  elsif p_kind = 'pay_class' then
    -- the same kind carries a balance paid before a class (lead_payments), so push-send needs no new version
    select * into lp from public.lead_payments where id = p_ref::uuid;
    if found then
      if lp.approval <> 'pending' or lp.created_at < now() - interval '10 minutes' then return out; end if;
      select x.name, x.branch_id, private.short_name(pr.display_name) into txt, n, who
        from public.leads x left join public.profiles pr on pr.id = lp.recorded_by where x.id = lp.lead_id;
      return jsonb_build_array(jsonb_build_object('users', to_jsonb(array_remove(private.pay_deciders(n::smallint), lp.recorded_by)),
        'title', 'Төлбөр батлах', 'body', concat_ws(' · ', nullif(who, ''), txt, 'үлдэгдэл төлбөр ' || private.money(lp.amount)), 'tag', 'pay-' || lp.id));
    end if;
    select * into p from public.student_payments where id = p_ref::uuid;
    if not found or p.approval <> 'pending' or p.created_at < now() - interval '10 minutes' then return out; end if;
    select s.name, s.branch_id, private.short_name(pr.display_name) into txt, n, who
      from public.students s left join public.profiles pr on pr.id = p.recorded_by where s.id = p.student_id;
    return jsonb_build_array(jsonb_build_object('users', to_jsonb(array_remove(private.pay_deciders(n::smallint), p.recorded_by)),
      'title', 'Төлбөр батлах', 'body', concat_ws(' · ', nullif(who, ''), txt, private.money(p.amount)), 'tag', 'pay-' || p.id));

  elsif p_kind = 'leave' then
    select * into r from public.leave_requests where id = p_ref::uuid;
    if not found or r.status <> 'pending' or r.created_at < now() - interval '10 minutes' then return out; end if;
    select private.short_name(display_name) into who from public.profiles where id = r.user_id;
    return jsonb_build_array(jsonb_build_object('users', to_jsonb(private.leave_deciders(r.user_id)),
      'title', 'Чөлөөний хүсэлт', 'body', left(concat(who, ' · ', to_char(r.start_day, 'MM/DD'),
        case when r.end_day > r.start_day then '–' || to_char(r.end_day, 'MM/DD') end, ' · ', r.reason), 180), 'tag', 'leave-' || r.id));

  elsif p_kind <> 'daily' or p_ref is distinct from to_char(today, 'YYYY-MM-DD') then
    return out;
  end if;

  -- ── 1. the general director's morning report
  with yi as (select coalesce(sum(amount), 0) s from private.income where day = today - 1),
       nl as (select count(*) c from public.leads where (created_at at time zone 'Asia/Ulaanbaatar')::date = today - 1),
       ne as (select count(*) c from public.leads where status = 'enrolled' and (enrolled_at at time zone 'Asia/Ulaanbaatar')::date = today - 1),
       staff as (select pf.id from public.profiles pf left join public.branches br on br.id = pf.branch_id
                 where pf.active and not pf.hidden and pf.level < 4 and coalesce(br.active, true)),
       came as (select count(*) c from public.attendance a join staff on staff.id = a.user_id where a.day = today and a.check_in is not null),
       wp as (select (select count(*) from public.leads where status = 'enrolled' and pay_approval = 'pending')
                   + (select count(*) from public.lead_payments where approval = 'pending')
                   + (select count(*) from public.student_payments where approval = 'pending') c),
       wl as (select count(*) c from public.leave_requests where status = 'pending')
  select concat('Өчигдөр: орлого ', private.money(yi.s), ', ', nl.c, ' шинэ харилцагч, ', ne.c, ' элсэлт. ',
                'Өнөөдөр ирсэн: ', came.c, '/', (select count(*) from staff), '.',
                case when wp.c + wl.c > 0 then concat(' Батлах: ', nullif(concat_ws(', ',
                  case when wp.c > 0 then wp.c || ' төлбөр' end, case when wl.c > 0 then wl.c || ' чөлөө' end), ''), '.') end)
    into txt from yi, nl, ne, came, wp, wl;
  select coalesce(array_agg(id), '{}') into ids from public.profiles where active and not hidden and level = 4;
  out := out || jsonb_build_object('users', to_jsonb(ids), 'title', 'Өглөөний тайлан · ' || to_char(today, 'MM/DD'), 'body', txt, 'tag', 'report-' || today);

  -- ── 2. who has not checked in (workdays only), per branch
  if workday then
    for b in select br.id, br.name from public.branches br where br.active order by br.id loop
      select count(*), string_agg(private.short_name(pf.display_name), ', ' order by pf.level desc, pf.display_name)
        into n, txt
        from public.profiles pf
       where pf.active and not pf.hidden and pf.level < 4 and pf.branch_id = b.id
         and not exists (select 1 from public.attendance a where a.user_id = pf.id and a.day = today and a.check_in is not null)
         and not exists (select 1 from public.leave_requests x where x.user_id = pf.id and x.status = 'approved' and today between x.start_day and x.end_day);
      if n > 0 then
        select coalesce(array_agg(id), '{}') into ids from public.profiles
         where active and not hidden and (level = 4 or (level >= 2 and branch_id = b.id));
        out := out || jsonb_build_object('users', to_jsonb(ids), 'title', b.name || ': ' || n || ' хүн ирээгүй',
          'body', left(txt, 180), 'tag', 'absent-' || b.id || '-' || today);
      end if;
    end loop;
  end if;

  -- ── 3. approvals that have waited over 24 hours, to whoever may decide them
  for b in
    select x.users, count(*) c, sum(x.amount) s from (
      select private.pay_deciders(ld.branch_id) users, ld.amount from public.leads ld
       where ld.status = 'enrolled' and ld.pay_approval = 'pending' and ld.updated_at < now() - interval '24 hours'
      union all
      select private.pay_deciders(st.branch_id), sp.amount from public.student_payments sp join public.students st on st.id = sp.student_id
       where sp.approval = 'pending' and sp.created_at < now() - interval '24 hours'
      union all
      select private.pay_deciders(ld.branch_id), bp.amount from public.lead_payments bp join public.leads ld on ld.id = bp.lead_id
       where ld.status = 'enrolled' and bp.approval = 'pending' and bp.created_at < now() - interval '24 hours') x
    group by x.users
  loop
    out := out || jsonb_build_object('users', to_jsonb(b.users), 'title', 'Батлагдаагүй төлбөр',
      'body', b.c || ' төлбөр (' || private.money(b.s) || ') 24 цагаас удаан хүлээж байна. Харилцагч → Төлбөр батлах.', 'tag', 'pay-wait-' || today || '-' || left(md5(b.users::text), 8));
  end loop;
  for b in
    select private.leave_deciders(x.user_id) users, count(*) c from public.leave_requests x
     where x.status = 'pending' and x.created_at < now() - interval '24 hours' group by 1
  loop
    out := out || jsonb_build_object('users', to_jsonb(b.users), 'title', 'Хариугүй чөлөөний хүсэлт',
      'body', b.c || ' хүсэлт 24 цагаас удаан хүлээж байна. Цаг бүртгэл → Ирсэн хүсэлтүүд.', 'tag', 'leave-wait-' || today || '-' || left(md5(b.users::text), 8));
  end loop;

  -- ── 4. unpaid balances, to the responsible manager (Mondays, or any day one is past due)
  for b in
    select x.manager_id, count(*) c, sum(x.owed) s, count(*) filter (where x.due_date <= today) late from (
    select st.manager_id, m.fee - coalesce(pd.s, 0) owed, m.due_date
      from public.class_members m join public.students st on st.id = m.student_id
      left join lateral (select sum(amount) s from public.student_payments sp
                          where sp.group_id = m.group_id and sp.student_id = m.student_id and sp.approval <> 'rejected') pd on true
     where m.status = 'active' and st.active and st.manager_id is not null and m.fee > coalesce(pd.s, 0)
    union all
    -- enrolled with a prepayment, in no class yet
    select ld.owner_id, ld.balance, ld.balance_due from public.leads ld
     where ld.status = 'enrolled' and ld.balance > 0 and ld.owner_id is not null) x
     group by x.manager_id
  loop
    if extract(isodow from today) = 1 or b.late > 0 then
      out := out || jsonb_build_object('users', to_jsonb(array[b.manager_id]), 'title', 'Төлбөрийн үлдэгдэл',
        'body', b.c || ' сурагч үлдэгдэлтэй, нийт ' || private.money(b.s) ||
          case when b.late > 0 then ' (' || b.late || ' нь хугацаа хэтэрсэн)' else '' end || '. Сурагчид → Үлдэгдэлтэй.',
        'tag', 'balance-' || today || '-' || left(b.manager_id::text, 8));
    end if;
  end loop;
  return out;
end $$;
revoke execute on function public.push_notes(text, text) from public, anon, authenticated;
grant execute on function public.push_notes(text, text) to service_role;

-- ── events → push-send (after commit, never blocks the write)
create or replace function private.push_on_lead_pay() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'enrolled' and new.pay_approval = 'pending'
     and (tg_op = 'INSERT' or old.pay_approval is distinct from 'pending' or old.amount is distinct from new.amount) then
    perform private.push_hook('pay_lead', new.id::text);
  end if;
  return null;
end $$;
drop trigger if exists leads_pay_push on public.leads;
create trigger leads_pay_push after insert or update on public.leads for each row execute function private.push_on_lead_pay();

create or replace function private.push_on_class_pay() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.approval = 'pending' then perform private.push_hook('pay_class', new.id::text); end if;
  return null;
end $$;
drop trigger if exists student_payments_push on public.student_payments;
create trigger student_payments_push after insert on public.student_payments for each row execute function private.push_on_class_pay();
drop trigger if exists lead_payments_push on public.lead_payments;
create trigger lead_payments_push after insert on public.lead_payments for each row execute function private.push_on_class_pay();

create or replace function private.push_on_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.push_hook('leave', new.id::text);
  return null;
end $$;
drop trigger if exists leave_requests_push on public.leave_requests;
create trigger leave_requests_push after insert on public.leave_requests for each row execute function private.push_on_leave();

-- ── every day 10:00 Ulaanbaatar (02:00 UTC)
select cron.unschedule(jobid) from cron.job where jobname = 'rise-morning';
select cron.schedule('rise-morning', '0 2 * * *',
  $$select private.push_hook('daily', to_char((now() at time zone 'Asia/Ulaanbaatar')::date, 'YYYY-MM-DD'))$$);

-- 01:10 Ulaanbaatar: classes without an end get the next days of their timetable
select cron.unschedule(jobid) from cron.job where jobname = 'rise-class-lessons';
select cron.schedule('rise-class-lessons', '10 17 * * *', $$select private.extend_class_sessions()$$);

-- 2026-12-22: daily backup. The Free plan has no backups, so a private GitHub repository takes one every night.
-- rise_backup can only READ, and normally cannot sign in at all. When the db-backup Edge Function has checked that the
-- caller is that repository's own workflow, backup_open() gives the role a new random password that dies in 15 minutes.
-- Nothing is stored anywhere. Re-runnable; no existing table or row is changed.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'rise_backup') then
    create role rise_backup nologin bypassrls;
  end if;
end $$;
grant pg_read_all_data to rise_backup;
alter role rise_backup set default_transaction_read_only = on;

create or replace function public.backup_open() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare pass text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  execute format('alter role rise_backup login password %L valid until %L', pass, now() + interval '15 minutes');
  return jsonb_build_object('user', 'rise_backup', 'password', pass, 'files',
    coalesce((select jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'name', o.name) order by o.bucket_id, o.name)
              from storage.objects o), '[]'::jsonb));
end $$;

create or replace function public.backup_close() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  execute 'alter role rise_backup nologin password null';
end $$;

revoke execute on function public.backup_open(), public.backup_close() from public, anon, authenticated;
grant execute on function public.backup_open(), public.backup_close() to service_role;

-- ───────────────────────────────────────── ad costs and the content calendar (owner request 2026-12-24,
-- migrations/2026-12-24-ads-content-paying.sql). Who came from an ad is counted by the page from leads, never typed in.
create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  channel text not null default 'meta' check (channel in ('meta', 'facebook', 'instagram', 'other')),
  course text check (course is null or char_length(course) <= 120),
  branch_id smallint references public.branches (id),
  starts date not null,
  ends date not null,
  budget numeric(12, 0) not null default 0 check (budget >= 0),
  spent numeric(12, 0) not null default 0 check (spent >= 0),
  reach integer check (reach is null or reach >= 0),
  note text check (note is null or char_length(note) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ad_campaigns_days check (ends >= starts)
);
create index if not exists ad_campaigns_days_idx on public.ad_campaigns (starts, ends);

create table if not exists public.content_plan (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  at time,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  format text not null default 'reels' check (format in ('reels', 'post', 'story', 'live')),
  channel text not null default 'meta' check (channel in ('meta', 'facebook', 'instagram', 'tiktok')),
  course text check (course is null or char_length(course) <= 120),
  status text not null default 'planned' check (status in ('planned', 'ready', 'published')),
  owner_id uuid references public.profiles (id) on delete set null,
  link text check (link is null or (link ~ '^https?://' and char_length(link) <= 500)),
  note text check (note is null or char_length(note) <= 2000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_plan_day_idx on public.content_plan (day);

create or replace function private.marketing_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.created_by := auth.uid(); new.created_at := now();
  else new.created_by := old.created_by; new.created_at := old.created_at; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists ad_campaigns_before_write on public.ad_campaigns;
create trigger ad_campaigns_before_write before insert or update on public.ad_campaigns
  for each row execute function private.marketing_before_write();
drop trigger if exists content_plan_before_write on public.content_plan;
create trigger content_plan_before_write before insert or update on public.content_plan
  for each row execute function private.marketing_before_write();

alter table public.ad_campaigns enable row level security;
alter table public.content_plan enable row level security;
revoke all on public.ad_campaigns, public.content_plan from anon;
grant select, insert, update, delete on public.ad_campaigns, public.content_plan to authenticated;

drop policy if exists ad_campaigns_leaders on public.ad_campaigns;
create policy ad_campaigns_leaders on public.ad_campaigns for all to authenticated
  using (private.can_see_branch(branch_id)) with check (private.can_see_branch(branch_id));
drop policy if exists content_plan_leaders on public.content_plan;
create policy content_plan_leaders on public.content_plan for all to authenticated
  using ((select private.me_level()) >= 2) with check ((select private.me_level()) >= 2);

-- ───────────────────────────────────────── award stars for managers (owner request 2026-12-24, migrations/2026-12-24-bonus-stars.sql)
-- The highest star a manager's approved income of a month reaches; manager-stars.js counts them. Only the general director sets the rule.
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
