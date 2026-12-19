// THE RISE · push-send Edge Function (2026-12-19): phone and browser notifications for new chat messages and tasks.
// Called only by the database (private.push_hook, migrations/2026-12-19-push-notifications.sql) with the header
// x-push-secret. Deploy with "Verify JWT" off. Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_HOOK_SECRET.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import webpush from 'npm:web-push@3.6.7';

const BASE = Deno.env.get('SUPABASE_URL')!;
const key = (plural: string, single: string) => {
  try { const j = JSON.parse(Deno.env.get(plural) ?? ''); const v = j.default ?? Object.values(j)[0]; if (v) return String(v); } catch { /* not set */ }
  return Deno.env.get(single) ?? '';
};
const SERVICE = key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
const SECRET = Deno.env.get('PUSH_HOOK_SECRET') ?? '';
webpush.setVapidDetails('mailto:noreply@usult.mn', Deno.env.get('VAPID_PUBLIC_KEY') ?? '', Deno.env.get('VAPID_PRIVATE_KEY') ?? '');
const admin = createClient(BASE, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
// Chat text keeps mentions as @[Name](id); the notification shows @Name.
const plain = (s: string) => s.replace(/@\[([^\]]+)\]\([^)]*\)/g, '@$1');

type Note = { title: string; body: string; tag: string; url: string };

async function forMessage(id: string): Promise<[string[], Note] | null> {
  const { data: m } = await admin.from('messages').select('id, conversation_id, sender_id, kind, body, deleted_at').eq('id', id).maybeSingle();
  if (!m || m.kind !== 'text' || m.deleted_at || !m.sender_id) return null;
  const [{ data: c }, { data: who }, { data: members }] = await Promise.all([
    admin.from('conversations').select('id, kind, title').eq('id', m.conversation_id).maybeSingle(),
    admin.from('profiles').select('display_name').eq('id', m.sender_id).maybeSingle(),
    admin.from('conversation_members').select('user_id').eq('conversation_id', m.conversation_id)]);
  if (!c) return null;
  const name = who?.display_name || 'Ажилтан';
  const text = plain(String(m.body || ''));  // files, photos and voice notes already carry a short label as their text
  const direct = c.kind === 'direct';
  return [(members ?? []).map(r => r.user_id).filter(u => u !== m.sender_id),
    { title: direct ? name : (c.title || 'Чат'), body: cut(direct ? text : name + ': ' + text, 180), tag: 'chat-' + c.id, url: '/staff.html' }];
}

async function forTask(id: string): Promise<[string[], Note] | null> {
  const { data: t } = await admin.from('tasks').select('id, title, created_by, assignee, status').eq('id', id).maybeSingle();
  if (!t || t.assignee === t.created_by || t.status !== 'todo') return null;
  const { data: who } = await admin.from('profiles').select('display_name').eq('id', t.created_by).maybeSingle();
  return [[t.assignee], { title: 'Шинэ даалгавар', body: cut((who?.display_name ? who.display_name + ': ' : '') + t.title, 180), tag: 'task-' + t.id, url: '/staff.html' }];
}

Deno.serve(async req => {
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  if (!SECRET || req.headers.get('x-push-secret') !== SECRET) return reply({ error: 'forbidden' }, 403);
  const { type, id } = await req.json().catch(() => ({}));
  const found = type === 'message' ? await forMessage(String(id)) : type === 'task' ? await forTask(String(id)) : null;
  if (!found || !found[0].length) return reply({ sent: 0 });
  const [users, note] = found;
  const { data: subs } = await admin.from('push_subscriptions').select('endpoint, p256dh, auth').in('user_id', users);
  let sent = 0;
  const gone: string[] = [];
  await Promise.all((subs ?? []).map(async s => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(note), { TTL: 86400, urgency: 'high' });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) gone.push(s.endpoint);  // the device turned notifications off or the app was removed
      else console.error('push failed', code, String((e as Error).message ?? e).slice(0, 200));
    }
  }));
  if (gone.length) await admin.from('push_subscriptions').delete().in('endpoint', gone);
  return reply({ sent, removed: gone.length });
});
