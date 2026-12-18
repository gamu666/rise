// THE RISE · account-email Edge Function: 6-digit codes by e-mail (owner request 2026-12-18).
//   verify_send {email}        signed in: a code to confirm a new address (confirmed with the RPC confirm_my_email)
//   reset_send  {login}        signed out: a code to the account's verified address, for a forgotten password
//   reset_finish {login, code, password}
//   phone_send                 signed in with the password (one step): a code to replace a lost authenticator phone
//   phone_finish {code}        removes the old authenticator; the sign-in page then sets up the new phone
// The e-mail alone never opens an account: a leader still enters the phone code after a reset, and a lost phone is
// replaced only after the password and this code. Deploy with "Verify JWT" off: this function checks the caller itself.
// Secrets: RESEND_API_KEY (Resend) or SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (e.g. Gmail app password);
// MAIL_FROM, e.g. "THE RISE <noreply@usult.mn>".
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import nodemailer from 'npm:nodemailer@6.9.16';

const BASE = Deno.env.get('SUPABASE_URL')!;
// New-style keys (SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS, JSON) on the platform; legacy names as a fallback.
const key = (plural: string, single: string) => {
  try { const j = JSON.parse(Deno.env.get(plural) ?? ''); const v = j.default ?? Object.values(j)[0]; if (v) return String(v); } catch { /* not set */ }
  return Deno.env.get(single) ?? '';
};
const SERVICE = key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
const ANON = key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
const FROM = Deno.env.get('MAIL_FROM') ?? 'THE RISE <noreply@usult.mn>';
const RESEND = Deno.env.get('RESEND_API_KEY') ?? '';
const SMTP = { host: Deno.env.get('SMTP_HOST') ?? '', port: Number(Deno.env.get('SMTP_PORT') ?? 465), user: Deno.env.get('SMTP_USER') ?? '', pass: Deno.env.get('SMTP_PASS') ?? '' };
const DOMAIN = 'therise.invalid';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });
const fail = (error: string) => reply({ error });
const admin = createClient(BASE, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

const PURPOSE: Record<string, string> = {
  verify: 'имэйл хаягаа баталгаажуулах',
  reset: 'нууц үгээ шинэчлэх',
  phone: 'утсаа солиход 2 алхамт баталгаажуулалтыг шинэчлэх',
};
async function send(to: string, code: string, purpose: string) {
  const subject = `THE RISE код: ${code}`;
  const text = `Сайн байна уу,\n\nТаны ${PURPOSE[purpose]} код: ${code}\n\nКод 15 минут хүчинтэй. Та өөрөө хүсээгүй бол энэ имэйлийг үл тооно уу, кодоо хэнд ч бүү хэлээрэй.\n\nTHE RISE`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#17181c;line-height:1.5"><p>Сайн байна уу,</p><p>Таны ${PURPOSE[purpose]} код:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:12px 0">${code}</p><p style="color:#5f6370">Код 15 минут хүчинтэй. Та өөрөө хүсээгүй бол энэ имэйлийг үл тооно уу, кодоо хэнд ч бүү хэлээрэй.</p><p>THE RISE</p></div>`;
  if (RESEND) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${RESEND}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: FROM, to: [to], subject, text, html }) });
    if (!r.ok) throw new Error('resend ' + r.status + ' ' + (await r.text()).slice(0, 200));
    return;
  }
  if (!SMTP.host) throw new Error('no mail service configured');
  const t = nodemailer.createTransport({ host: SMTP.host, port: SMTP.port, secure: SMTP.port === 465, auth: SMTP.user ? { user: SMTP.user, pass: SMTP.pass } : undefined });
  await t.sendMail({ from: FROM, to, subject, text, html });
}

const authEmail = (login: unknown) => {
  const l = String(login ?? '').trim().toLowerCase().replace(/\s+/g, '');
  return l.includes('@') ? l : l + '@' + DOMAIN;
};
const cleanCode = (c: unknown) => String(c ?? '').replace(/\D/g, '').slice(0, 6);
const NOT_SENT = 'Имэйл илгээж чадсангүй. Түр хүлээгээд дахин оролдоно уу.';

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return fail('Буруу хүсэлт.');
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const action = String(body.action ?? '');

  // The signed-in person, checked by the auth server. For verify_send the database also checks the two-step rule,
  // because the request is made as that person.
  const caller = async () => {
    if (!token || token.split('.').length !== 3) return null;
    const { data, error } = await admin.auth.getUser(token);
    return error ? null : data.user;
  };

  if (action === 'verify_send') {
    const user = await caller(); if (!user) return fail('Нэвтрэх хугацаа дууссан. Дахин нэвтэрнэ үү.');
    const asUser = createClient(BASE, ANON, { global: { headers: { authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
    const gate = await asUser.rpc('my_email'); if (gate.error) return fail('Эхлээд бүрэн нэвтэрнэ үү.');
    const email = String(body.email ?? '').trim().toLowerCase();
    const { data: code, error } = await admin.rpc('svc_code_for_new_email', { p_user: user.id, p_email: email });
    if (error) return fail(error.message);
    try { await send(email, code as string, 'verify'); } catch (e) { console.error(e); return fail(NOT_SENT); }
    return reply({ sent: true });
  }

  if (action === 'reset_send' || action === 'reset_finish') {
    const { data } = await admin.rpc('svc_account', { p_auth_email: authEmail(body.login) });
    const acc = Array.isArray(data) ? data[0] : null;
    if (action === 'reset_send') {
      // Same answer whether or not the account exists or has an address, so the form does not reveal accounts.
      if (acc?.active) {
        const { data: code, error } = await admin.rpc('svc_issue_code', { p_user: acc.user_id, p_purpose: 'reset' });
        if (error && /Хэт олон/.test(error.message)) return fail(error.message);
        if (!error) { try { await send(acc.email, code as string, 'reset'); } catch (e) { console.error(e); return fail(NOT_SENT); } }
      }
      return reply({ sent: true });
    }
    const pw = String(body.password ?? '');
    if (pw.length < 8 || pw.length > 64 || !/[A-Za-zА-Яа-яӨөҮүЁё]/.test(pw) || !/\d/.test(pw)) return fail('Нууц үг 8-64 тэмдэгт, үсэг болон тоо хоёулаа орно.');
    if (!acc?.active) return fail('Код буруу эсвэл хугацаа нь дууссан байна.');
    const { data: ok } = await admin.rpc('svc_use_code', { p_user: acc.user_id, p_purpose: 'reset', p_code: cleanCode(body.code) });
    if (!ok) return fail('Код буруу эсвэл хугацаа нь дууссан байна.');
    const { error } = await admin.auth.admin.updateUserById(acc.user_id, { password: pw });
    if (error) return fail(/weak|at least/i.test(error.message) ? 'Нууц үг хэт сул байна.' : 'Нууц үг хадгалж чадсангүй. Дахин оролдоно уу.');
    return reply({ done: true, leader: !!acc.leader });
  }

  if (action === 'phone_send' || action === 'phone_finish') {
    const user = await caller(); if (!user) return fail('Нэвтрэх хугацаа дууссан. Дахин нэвтэрнэ үү.');
    const { data } = await admin.rpc('svc_account', { p_auth_email: user.email ?? '' });
    const acc = Array.isArray(data) ? data[0] : null;
    if (!acc?.active) return fail('Баталгаажсан имэйл алга. Ерөнхий захиралд хандаж 2 алхамыг шинэчлүүлнэ үү.');
    if (action === 'phone_send') {
      const { data: code, error } = await admin.rpc('svc_issue_code', { p_user: acc.user_id, p_purpose: 'phone' });
      if (error) return fail(/Хэт олон/.test(error.message) ? error.message : NOT_SENT);
      try { await send(acc.email, code as string, 'phone'); } catch (e) { console.error(e); return fail(NOT_SENT); }
      const [name, host] = acc.email.split('@');
      return reply({ sent: true, to: name.slice(0, 2) + '•••@' + host });
    }
    const { data: ok } = await admin.rpc('svc_use_code', { p_user: acc.user_id, p_purpose: 'phone', p_code: cleanCode(body.code) });
    if (!ok) return fail('Код буруу эсвэл хугацаа нь дууссан байна.');
    return reply({ done: true });
  }

  return fail('Буруу хүсэлт.');
}

Deno.serve(async req => {
  try { return await handle(req); } catch (e) { console.error(e); return fail('Алдаа гарлаа. Дахин оролдоно уу.'); }
});
