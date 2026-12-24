-- One class can teach several courses (owner request 2026-12-24: a ХММ class takes Экскаватор, Дамп and Ковш together).
-- class_groups.course holds the names joined with ' + ', the same way leads.course does, so it needs the same length.
-- Existing rows do not change. Re-runnable. The same text lives in schema.sql.
begin;
alter table public.class_groups drop constraint if exists class_groups_course_check;
alter table public.class_groups add constraint class_groups_course_check check (char_length(btrim(course)) between 1 and 400);
commit;
