// THE RISE · push-send Edge Function (2026-12-19): phone and browser notifications for new chat messages and tasks.
//   GET                      -> { publicKey }  the VAPID public key the pages subscribe with (rise-push.js)
//   POST {type, id}          -> called by the database (private.push_hook) after a chat message or task is saved
//   POST {type, id} where type is pay_lead / pay_class / leave (a row waits for a decision) or daily (id = today,
//                            pg_cron 10:00 Ulaanbaatar): the database itself says who gets what (public.push_notes,
//                            migrations/2026-12-21-reminders.sql); each note is claimed once, so a repeat sends nothing.
// No secrets to set: on first use the function makes its own VAPID key pair and keeps it in private.push_keys.
// A POST is not trusted for anything but "look at this row": the row is read again here, it must be under 10 minutes old,
// and public.push_claim lets each message or task notify only once, so a stranger calling the URL cannot spam anyone.
// Deploy with "Verify JWT" off.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import webpush from 'npm:web-push@3.6.7';

const BASE = Deno.env.get('SUPABASE_URL')!;
const key = (plural: string, single: string) => {
  try { const j = JSON.parse(Deno.env.get(plural) ?? ''); const v = j.default ?? Object.values(j)[0]; if (v) return String(v); } catch { /* not set */ }
  return Deno.env.get(single) ?? '';
};
const SERVICE = key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
const admin = createClient(BASE, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const plain = (s: string) => s.replace(/@\[([^\]]+)\]\([^)]*\)/g, '@$1');
const fresh = (at: string) => Date.now() - Date.parse(at) < 10 * 60 * 1000;

let keys: { public_key: string; private_key: string } | null = null;
async function vapid() {
  if (keys) return keys;
  let { data } = await admin.rpc('push_keys');
  if (!data?.public_key) {
    const k = webpush.generateVAPIDKeys();
    await admin.rpc('push_keys_init', { p_public: k.publicKey, p_private: k.privateKey });  // first writer wins
    ({ data } = await admin.rpc('push_keys'));
  }
  if (!data?.public_key) throw new Error('VAPID keys unavailable');
  keys = data;
  webpush.setVapidDetails('mailto:noreply@usult.mn', data.public_key, data.private_key);
  return keys;
}

type Note = { title: string; body: string; tag: string; url: string };

async function forMessage(id: string): Promise<[string[], Note] | null> {
  const { data: m } = await admin.from('messages').select('id, conversation_id, sender_id, kind, body, deleted_at, created_at').eq('id', id).maybeSingle();
  if (!m || m.kind !== 'text' || m.deleted_at || !m.sender_id || !fresh(m.created_at)) return null;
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
  const { data: t } = await admin.from('tasks').select('id, title, created_by, assignee, status, updated_at').eq('id', id).maybeSingle();
  if (!t || t.assignee === t.created_by || t.status !== 'todo' || !fresh(t.updated_at)) return null;
  const { data: who } = await admin.from('profiles').select('display_name').eq('id', t.created_by).maybeSingle();
  return [[t.assignee], { title: 'Шинэ даалгавар', body: cut((who?.display_name ? who.display_name + ': ' : '') + t.title, 180), tag: 'task-' + t.id, url: '/staff.html' }];
}

// Sends one note to every device of `users`; devices that are gone are forgotten.
async function deliver(users: string[], note: Note) {
  await vapid();
  const { data: subs } = await admin.from('push_subscriptions').select('endpoint, p256dh, auth').in('user_id', users);
  let sent = 0;
  const gone: string[] = [];
  await Promise.all((subs ?? []).map(async s => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(note), { TTL: 86400, urgency: 'high' });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410 || code === 403) gone.push(s.endpoint);  // turned off, removed, or made with an old key
      else console.error('push failed', code, String((e as Error).message ?? e).slice(0, 200));
    }
  }));
  if (gone.length) await admin.from('push_subscriptions').delete().in('endpoint', gone);
  return { sent, removed: gone.length };
}

// Approvals, leave requests and the 10:00 run: the database lists the notes; each tag is sent once.
async function notes(type: string, id: string) {
  const { data, error } = await admin.rpc('push_notes', { p_kind: type, p_ref: id });
  if (error) throw error;
  let sent = 0;
  for (const n of (data ?? []) as { users: string[]; title: string; body: string; tag: string }[]) {
    const users = [...new Set(n.users ?? [])];
    if (!users.length) continue;
    const { data: first } = await admin.rpc('push_claim', { p_kind: type, p_ref: n.tag });
    if (!first) continue;
    sent += (await deliver(users, { title: cut(n.title, 80), body: cut(n.body, 180), tag: n.tag, url: '/staff.html' })).sent;
  }
  return { sent };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    if (req.method === 'GET') return reply({ publicKey: (await vapid()).public_key });
    if (req.method !== 'POST') return reply({ error: 'GET or POST' }, 405);
    const { type, id } = await req.json().catch(() => ({}));
    if (!['message', 'task', 'pay_lead', 'pay_class', 'leave', 'daily'].includes(type) || !/^[0-9a-f-]{1,40}$/i.test(String(id ?? ''))) return reply({ error: 'bad request' }, 400);
    if (type !== 'message' && type !== 'task') return reply(await notes(type, String(id)));
    const found = type === 'message' ? await forMessage(String(id)) : await forTask(String(id));
    if (!found || !found[0].length) return reply({ sent: 0 });
    const { data: first } = await admin.rpc('push_claim', { p_kind: type, p_ref: String(id) + (type === 'task' ? ':' + found[0][0] : '') });
    if (!first) return reply({ sent: 0, repeat: true });
    const [users, note] = found;
    return reply(await deliver(users, note));
  } catch (e) {
    console.error(e);
    return reply({ error: 'failed' }, 500);
  }
});
