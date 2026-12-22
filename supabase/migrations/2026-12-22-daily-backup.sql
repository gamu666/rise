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
