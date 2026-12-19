-- THE RISE · phone and browser notifications (Web Push), 2026-12-19.
-- Each device that allows notifications keeps one row here. A new chat message notifies the other members of the
-- conversation, and a task given by someone else notifies its assignee. The database hands the event to the Edge
-- Function push-send (pg_net, after commit), which looks up the devices and sends the notifications.
-- Setup once: deploy push-send with "Verify JWT" off and secrets VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_HOOK_SECRET;
-- then  insert into private.push_config (id, url, secret) values (1, 'https://<project>.supabase.co/functions/v1/push-send', '<same secret>')
--       on conflict (id) do update set url = excluded.url, secret = excluded.secret;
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
  id     smallint primary key check (id = 1),
  url    text not null,
  secret text not null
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
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', c.secret), timeout_milliseconds := 5000);
exception when others then
  raise warning 'push_hook: %', sqlerrm;  -- a notification never blocks the message or task itself
end $$;
revoke execute on function private.push_hook(text, text) from public, anon, authenticated;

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
