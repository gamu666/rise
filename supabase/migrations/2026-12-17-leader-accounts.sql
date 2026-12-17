-- 2026-12-17: senior managers and branch directors add lower-rank staff to their own branch.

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
