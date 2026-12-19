-- THE RISE · phone and browser notifications (Web Push), 2026-12-19.
-- Each device that allows notifications keeps one row here. A new chat message notifies the other members of the
-- conversation, and a task given by someone else notifies its assignee. The database hands the event to the Edge
-- Function push-send (pg_net, after commit), which looks up the devices and sends the notifications.
-- Setup once: deploy push-send with "Verify JWT" off (no secrets: it makes and keeps its own VAPID keys here), then
--   insert into private.push_config (id, url) values (1, 'https://<project>.supabase.co/functions/v1/push-send')
--   on conflict (id) do update set url = excluded.url;
-- Until that row exists the triggers do nothing, so this file is safe to run first.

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
