-- 2026-12-21: unsend in staff chat (owner request). A sender's delete already hid the text; now it also drops the
-- photo/file link and, when it was the newest message, the conversation list's preview. Safe to run more than once.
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
