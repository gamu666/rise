-- 2026-12-17: an account may carry its own title instead of the role name (owner request).
-- NULL shows the role name as before; an empty string shows no title. Access still follows `role`.
alter table public.profiles add column if not exists position_title text
  check (position_title is null or char_length(position_title) <= 60);
