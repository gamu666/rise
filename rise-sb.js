// THE RISE · shared Supabase client for the staff sign-in page and the work app.
// The publishable key is meant to be public: every table is protected by Row Level Security (supabase/schema.sql).
(() => {
  const URL = 'https://lwgxvtkhetkelmihaynt.supabase.co';
  const KEY = 'sb_publishable_S6UNtZDweK06zFymdMexYQ_s59ljSXH';
  const DOMAIN = 'therise.invalid';            // logins are stored as <login>@therise.invalid; no e-mail is ever sent
  if (!window.supabase?.createClient) { console.error('supabase-js failed to load'); return; }

  // One browser holds one sign-in. When somebody signs in with another account (or signs out) in a second tab, a page
  // that is still open would go on saving under the wrong person: the server refuses that, and the work looked saved but
  // was gone after a reload. So an open page remembers whose it is, stops its requests and says so.
  const PAGE = 'rise-page-uid', signInPage = /\/staff(\.html)?$/.test(location.pathname);
  const OTHER = 'Энэ хөтөч дээр өөр данс нэвтэрсэн тул хадгалсангүй.', OUT = 'Нэвтрэлт дууссан байна. Дахин нэвтэрнэ үү.';
  const uidOf = text => { try { return JSON.parse(text || 'null')?.user?.id || null; } catch { return null; } };
  const signedIn = () => { try { return uidOf(localStorage.getItem('rise-auth')); } catch { return null; } };
  let pageUid = null;
  try {
    if (signInPage) sessionStorage.removeItem(PAGE);
    else { pageUid = sessionStorage.getItem(PAGE) || signedIn(); if (pageUid) sessionStorage.setItem(PAGE, pageUid); }
  } catch { /* storage blocked: the server still checks every request */ }
  function stop(other, twoStep) {
    if (document.querySelector('#rise-account-stop') || !document.body) return;
    const box = document.createElement('dialog'); box.id = 'rise-account-stop'; box.setAttribute('aria-labelledby', 'rise-account-title');
    box.innerHTML = `<style>#rise-account-stop{width:min(440px,calc(100vw - 32px));box-sizing:border-box;margin:auto;padding:24px 28px 28px;border:0;border-top:8px solid #5646ee;border-radius:24px;background:#fff;color:#17181c;font:400 14px/1.5 Inter,system-ui,sans-serif;box-shadow:0 24px 70px #17181c38}#rise-account-stop::backdrop{background:#17181c59;backdrop-filter:blur(8px)}#rise-account-stop h2{margin:0 0 10px;font-size:20px;line-height:1.3;font-weight:600;color:inherit}#rise-account-stop p{margin:0 0 12px;color:#50545e}#rise-account-stop button{width:100%;min-height:44px;margin-top:8px;border:0;border-radius:12px;background:#5646ee;color:#fff;font:600 14px/1.2 Inter,system-ui,sans-serif;cursor:pointer}#rise-account-stop button:focus-visible{outline:2px solid #17181c;outline-offset:3px}</style>
      <h2 id="rise-account-title">${twoStep ? '2 алхамт баталгаажуулалт' : other ? 'Өөр данс нэвтэрсэн байна' : 'Системээс гарсан байна'}</h2>
      <p>${twoStep ? 'Удирдлагын данс утасны апп дахь 6 оронтой кодоор баталгаажина. Нэвтрэх хуудсанд үүнийг хийгээд үргэлжлүүлнэ үү.' : other ? 'Энэ хөтөч дээр өөр ажилтан нэвтэрлээ. Буруу хүний нэрээр хадгалахгүйн тулд энэ хуудсыг зогсоолоо.' : 'Энэ хөтөч дээр нэвтрэлт дууссан байна. Үргэлжлүүлэхийн тулд дахин нэвтэрнэ үү.'}</p>
      ${other ? '<p>Хоёр дансаар зэрэг ажиллах бол нөгөөг нь нууц цонхонд (Ctrl+Shift+N) нээнэ үү.</p>' : ''}<button type="button">${twoStep ? 'Баталгаажуулах' : other ? 'Нэвтэрсэн дансаар үргэлжлүүлэх' : 'Нэвтрэх'}</button>`;
    box.addEventListener('cancel', e => e.preventDefault());
    // The sign-in page opens the right page for whoever is signed in now.
    box.querySelector('button').onclick = () => location.assign('staff.html');
    document.body.append(box); box.showModal();
  }
  const check = () => { if (!pageUid) return true; const now = signedIn(); if (now === pageUid) return true; stop(!!now); return false; };
  const subject = headers => { try { return JSON.parse(atob(new Headers(headers).get('authorization').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || null; } catch { return null; } };
  async function guardedFetch(input, init) {
    const address = String(input?.url || input);
    if (pageUid && /\/(rest|storage|functions)\/v1\//.test(address)) {
      const sender = subject(init?.headers || input?.headers);
      if (sender !== pageUid) { stop(!!sender); return new Response(JSON.stringify({ code: 'RISE_ACCOUNT', message: sender ? OTHER : OUT }), { status: 401, headers: { 'content-type': 'application/json' } }); }
    }
    const r = await shared(input, init, address);
    // A leader's session that has not passed the two-step code: send them to the sign-in page to finish it.
    if (r.status === 403 && !signInPage && /\/rest\/v1\//.test(address)) r.clone().text().then(t => { if (/TWO_STEP_REQUIRED/.test(t)) stop(false, true); }, () => {});
    return r;
  }
  // Many parts of a dashboard ask for the same rows while it opens (the profile list alone ~20 times). Identical reads
  // that start within a few seconds share one request; any write clears the store so a save is never followed by stale rows.
  const READS = new Map(), SHARE_MS = 3000;
  function shared(input, init, address) {
    const method = String(init?.method || input?.method || 'GET').toUpperCase();
    if (!/\/rest\/v1\//.test(address)) return fetch(input, init);
    if (method !== 'GET' && method !== 'HEAD') { READS.clear(); return fetch(input, init); }
    const h = new Headers(init?.headers || input?.headers);
    const key = [address, h.get('authorization'), h.get('accept'), h.get('prefer'), h.get('range')].join('\n');
    const hit = READS.get(key);
    if (hit && (!hit.done || Date.now() - hit.done < SHARE_MS)) return hit.p.then(r => r.clone());
    const entry = { done: 0, p: null };
    entry.p = fetch(input, init).then(r => { entry.done = Date.now(); if (!r.ok) READS.delete(key); return r; }, e => { READS.delete(key); throw e; });
    READS.set(key, entry);
    if (READS.size > 200) READS.delete(READS.keys().next().value);
    return entry.p.then(r => r.clone());
  }
  addEventListener('storage', e => { if (e.key === 'rise-auth' || e.key === null) check(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  addEventListener('load', check);

  const sb = window.supabase.createClient(URL, KEY, {
    global: { fetch: guardedFetch },
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'rise-auth' }
  });

  const LEVEL_ROLE = { general_director: 4, branch_director: 3, senior_manager: 2, manager: 1, teacher: 0 };
  const ROLE_LABEL = { general_director: 'Ерөнхий захирал', branch_director: 'Салбарын захирал', senior_manager: 'Ахлах менежер', manager: 'Менежер', teacher: 'Багш' };

  const normLogin = v => String(v || '').trim().toLowerCase().replace(/\s+/g, '');
  const toEmail = login => normLogin(login).includes('@') ? normLogin(login) : normLogin(login) + '@' + DOMAIN;

  function message(error) {
    const m = String(error?.message || error || '');
    if (/invalid login credentials/i.test(m)) return 'Нэвтрэх нэр эсвэл нууц үг буруу байна.';
    if (/network|fetch/i.test(m)) return 'Сүлжээний алдаа. Интернэт холболтоо шалгана уу.';
    if (/should be at least|weak/i.test(m)) return 'Нууц үг хэт сул байна. 8-аас дээш тэмдэгт, үсэг ба тоо холино уу.';
    if (/same.*password|different from the old/i.test(m)) return 'Шинэ нууц үг хуучнаасаа өөр байх ёстой.';
    if (/TWO_STEP_REQUIRED/.test(m)) return 'Удирдлагын данс 2 алхамт баталгаажуулалтаар нэвтэрнэ.';
    if (/rate limit|too many/i.test(m)) return 'Хэт олон оролдлого. Түр хүлээгээд дахин оролдоно уу.';
    return m || 'Алдаа гарлаа. Дахин оролдоно уу.';
  }

  async function profile() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    const { data, error } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    if (error) throw error;
    return data && data.active ? data : null;
  }

  // The signed-in student (students are not in `profiles`): {id, name, login, must_change_password} or null.
  async function student() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    const { data, error } = await sb.rpc('student_me');
    if (error) throw error;
    return data || null;
  }

  // ── Two-step sign-in for leaders (general director, branch directors, senior managers).
  // The server answers TWO_STEP_REQUIRED to a leader whose session has not passed the 6-digit code.
  const isTwoStep = e => /TWO_STEP_REQUIRED/.test(String(e?.message || e || ''));
  // What the session still needs before data opens: 'verify' (enter today's code), 'setup' (first time) or ''.
  async function twoStepNeed() {
    const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error) throw new Error(message(error));
    if (data.currentLevel === 'aal2') return '';
    if (data.nextLevel === 'aal2') return 'verify';
    try { await profile(); return ''; } catch (e) { if (isTwoStep(e)) return 'setup'; throw e; }
  }
  function codeMessage(error) {
    const m = String(error?.message || error || '');
    if (/invalid|expired|code/i.test(m) && !/network|fetch/i.test(m)) return 'Код буруу эсвэл хугацаа нь дууссан. Апп дахь шинэ кодыг оруулна уу.';
    return message(error);
  }
  const cleanCode = code => String(code || '').replace(/\D/g, '');
  // First time: a new authenticator entry. Returns {id, qr (image address), secret, uri}.
  async function twoStepStart() {
    const { data: list } = await sb.auth.mfa.listFactors();
    for (const f of (list?.all || []).filter(f => f.factor_type === 'totp' && f.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id }).catch(() => {});
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', issuer: 'THE RISE', friendlyName: 'THE RISE ' + new Date().toISOString().slice(0, 19) });
    if (error) throw new Error(message(error));
    const qr = String(data.totp.qr_code || '');
    return { id: data.id, qr: qr.startsWith('data:') ? qr : 'data:image/svg+xml;utf-8,' + encodeURIComponent(qr), secret: data.totp.secret, uri: data.totp.uri };
  }
  // Checks a 6-digit code. Without factorId the person's existing authenticator is used.
  async function twoStepVerify(code, factorId) {
    const c = cleanCode(code);
    if (c.length !== 6) throw new Error('6 оронтой кодыг оруулна уу.');
    if (!factorId) {
      const { data, error } = await sb.auth.mfa.listFactors();
      if (error) throw new Error(message(error));
      factorId = data?.totp?.[0]?.id;
      if (!factorId) throw new Error('Баталгаажуулах апп тохируулаагүй байна.');
    }
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: c });
    if (error) throw new Error(codeMessage(error));
  }
  // After the two-step check: the account to open, as enter() returns it.
  async function account() {
    const p = await profile(), s = p ? null : await student();
    if (!p && !s) { await sb.auth.signOut(); throw new Error('Энэ данс идэвхгүй байна. Удирдлага эсвэл менежертээ хандана уу.'); }
    return p ? { staff: p } : { student: s };
  }

  // Opens an account from either tab of the sign-in page: {staff}, {student} or {twoStep: 'verify'|'setup'}.
  async function enter(login, password) {
    const { error } = await sb.auth.signInWithPassword({ email: toEmail(login), password });
    if (error) throw new Error(message(error));
    const need = await twoStepNeed();
    if (need) return { twoStep: need };
    const p = await profile(), s = p ? null : await student();
    if (!p && !s) { await sb.auth.signOut(); throw new Error('Энэ данс идэвхгүй байна. Удирдлага эсвэл менежертээ хандана уу.'); }
    return p ? { staff: p } : { student: s };
  }

  async function signIn(login, password) {
    const { error } = await sb.auth.signInWithPassword({ email: toEmail(login), password });
    if (error) throw new Error(message(error));
    const p = await profile();
    if (!p) { await sb.auth.signOut(); throw new Error('Энэ данс идэвхгүй байна. Ерөнхий захиралд хандана уу.'); }
    return p;
  }

  function checkStrength(pw) {
    if (pw.length < 8) return 'Нууц үг дор хаяж 8 тэмдэгт байна.';
    if (!/[A-Za-zА-Яа-яӨөҮүЁё]/.test(pw) || !/\d/.test(pw)) return 'Нууц үгт үсэг болон тоо хоёулаа орно.';
    return '';
  }

  // Changes the password of the signed-in person. With `current`, the old password is checked first.
  async function changePassword(next, current) {
    const weak = checkStrength(next);
    if (weak) throw new Error(weak);
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error('Нэвтрэх хугацаа дууссан. Дахин нэвтэрнэ үү.');
    if (current !== undefined) {
      // Checked in a separate, unsaved session: signing in again here would drop the two-step level of this one.
      const check = window.supabase.createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'rise-check' } });
      const { error } = await check.auth.signInWithPassword({ email: session.user.email, password: current });
      if (error) throw new Error(/invalid/i.test(error.message) ? 'Одоогийн нууц үг буруу байна.' : message(error));
      await check.auth.signOut({ scope: 'local' }).catch(() => {});
    }
    const { error } = await sb.auth.updateUser({ password: next });
    if (error) throw new Error(message(error));
    await sb.rpc('password_changed');
  }

  async function signOut() {
    pageUid = null; try { sessionStorage.removeItem(PAGE); } catch {}
    // This device stops getting the account's notifications (rise-push.js) once it signs out.
    try {
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/') : null, sub = await reg?.pushManager?.getSubscription();
      if (sub) await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    } catch { /* offline or not supported: the next account to sign in here takes the device over */ }
    try { await sb.auth.signOut({ scope: 'local' }); } catch { /* offline: local session is cleared anyway */ }
    try { localStorage.removeItem('rise-auth'); } catch {}
  }

  // ── E-mail codes (Edge Function account-email): confirm an address, forgotten password, lost authenticator phone.
  async function emailCall(body) {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(URL + '/functions/v1/account-email', { method: 'POST',
      headers: { 'content-type': 'application/json', apikey: KEY, ...(session ? { authorization: 'Bearer ' + session.access_token } : {}) },
      body: JSON.stringify(body) }).catch(() => null);
    if (!r) throw new Error('Сүлжээний алдаа. Интернэт холболтоо шалгана уу.');
    const j = await r.json().catch(() => ({}));
    if (j.error || !r.ok) throw new Error(j.error || 'Алдаа гарлаа. Дахин оролдоно уу.');
    return j;
  }
  async function myEmail() { const { data, error } = await sb.rpc('my_email'); if (error) throw error; return data; }
  const emailSend = email => emailCall({ action: 'verify_send', email: String(email || '').trim() });
  async function emailConfirm(code) {
    const { data, error } = await sb.rpc('confirm_my_email', { p_code: String(code || '').replace(/\D/g, '') });
    if (error) throw new Error(/Код буруу/.test(error.message) ? 'Код буруу эсвэл хугацаа нь дууссан байна.' : message(error));
    return data;
  }
  const resetSend = login => emailCall({ action: 'reset_send', login });
  const resetFinish = (login, code, password) => { const weak = checkStrength(password); if (weak) return Promise.reject(new Error(weak)); return emailCall({ action: 'reset_finish', login, code, password }); };
  const phoneSend = () => emailCall({ action: 'phone_send' });
  const phoneFinish = code => emailCall({ action: 'phone_finish', code });

  // Every signed-in person keeps a verified e-mail (owner request 2026-12-18). Until it is verified, the pages show
  // a window that cannot be closed; only signing out leaves it.
  async function emailGate() {
    if (signInPage || document.querySelector('#rise-email-gate, #rise-account-stop') || !document.body) return;
    let state; try { const { data: { session } } = await sb.auth.getSession(); if (!session) return; state = await myEmail(); } catch { return; }
    if (!state || state.verified) return;
    const box = document.createElement('dialog'); box.id = 'rise-email-gate'; box.setAttribute('aria-labelledby', 'rise-email-title');
    box.innerHTML = `<style>#rise-email-gate{width:min(440px,calc(100vw - 32px));box-sizing:border-box;margin:auto;padding:24px 28px 28px;border:0;border-top:8px solid #5646ee;border-radius:24px;background:#fff;color:#17181c;font:400 14px/1.5 Inter,system-ui,sans-serif;box-shadow:0 24px 70px #17181c38}#rise-email-gate::backdrop{background:#17181c59;backdrop-filter:blur(8px)}#rise-email-gate h2{margin:0 0 8px;font-size:20px;line-height:1.3;font-weight:600;color:inherit}#rise-email-gate p{margin:0 0 14px;color:#50545e}#rise-email-gate label{display:block;margin:0 0 6px;font-size:13px;font-weight:600;color:#30333b}#rise-email-gate input{display:block;width:100%;box-sizing:border-box;min-height:44px;margin:0 0 12px;padding:10px 14px;border:1px solid #8d8ba6;border-radius:12px;background:#fff;color:#17181c;font:inherit;font-size:15px}#rise-email-gate input:focus{outline:2px solid #17181c;outline-offset:1px}#rise-email-gate input[name=code]{letter-spacing:.3em}#rise-email-gate .go{width:100%;min-height:44px;text-align:center;border:0;border-radius:12px;background:#5646ee!important;color:#fff!important;box-shadow:none!important;font:600 14px/1.2 Inter,system-ui,sans-serif;cursor:pointer}#rise-email-gate .go:disabled{opacity:.6;cursor:default}#rise-email-gate .link{display:inline;margin:12px 8px 0 0;padding:0;border:0;background:none;color:#50545e;font:inherit;font-size:13px;text-decoration:underline;cursor:pointer}#rise-email-gate .err{margin:10px 0 0;color:#b42318;font-size:13px}#rise-email-gate .go:focus-visible,#rise-email-gate .link:focus-visible{outline:2px solid #17181c;outline-offset:3px}</style>
      <h2 id="rise-email-title">Имэйл хаягаа баталгаажуулна уу</h2>
      <p data-step="email">Нууц үгээ мартах эсвэл утсаа алдах үед имэйлээр код авч дансаа сэргээнэ. Үргэлжлүүлэхийн тулд өөрийн имэйлийг оруулаад баталгаажуулна уу.</p>
      <p data-step="code" hidden>Код илгээлээ: <strong data-to></strong>. Имэйлдээ ирсэн 6 оронтой кодыг оруулна уу (Spam хавтсыг ч шалгаарай).</p>
      <form data-step="email"><label for="rise-email-input">Имэйл хаяг</label><input id="rise-email-input" name="email" type="email" autocomplete="email" inputmode="email" required maxlength="254" placeholder="name@gmail.com"><button class="go" type="submit">Код илгээх</button></form>
      <form data-step="code" hidden><label for="rise-email-code">Баталгаажуулах код</label><input id="rise-email-code" name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" required placeholder="123456"><button class="go" type="submit">Баталгаажуулах</button><button class="link" type="button" data-again>Өөр хаяг оруулах</button></form>
      <p class="err" role="alert" hidden></p><button class="link" type="button" data-out>Системээс гарах</button>`;
    const err = box.querySelector('.err'), [mailForm, codeForm] = box.querySelectorAll('form');
    const say = t => { err.textContent = t || ''; err.hidden = !t; };
    const step = name => { box.querySelectorAll('[data-step]').forEach(n => n.hidden = n.dataset.step !== name); say(''); (name === 'code' ? codeForm : mailForm).querySelector('input').focus(); };
    const busy = async (form, fn) => { const b = form.querySelector('.go'); b.disabled = true; try { await fn(); } catch (e) { say(e.message); } finally { b.disabled = false; } };
    if (state.email) mailForm.email.value = state.email;
    mailForm.onsubmit = e => { e.preventDefault(); busy(mailForm, async () => { await emailSend(mailForm.email.value); box.querySelector('[data-to]').textContent = mailForm.email.value.trim().toLowerCase(); codeForm.code.value = ''; step('code'); }); };
    codeForm.onsubmit = e => { e.preventDefault(); busy(codeForm, async () => { await emailConfirm(codeForm.code.value); box.close(); box.remove(); }); };
    box.querySelector('[data-again]').onclick = () => step('email');
    box.querySelector('[data-out]').onclick = async () => { await signOut(); location.assign('staff.html' + (location.pathname.endsWith('student.html') ? '#student' : '')); };
    box.addEventListener('cancel', e => e.preventDefault());
    document.body.append(box); box.showModal(); mailForm.email.focus();
  }
  addEventListener('load', () => setTimeout(emailGate, 1200));

  window.RISE = { sb, URL, KEY, LEVEL_ROLE, ROLE_LABEL, toEmail, normLogin, message, profile, student, enter, signIn, changePassword, checkStrength, signOut,
    isTwoStep, twoStepNeed, twoStepStart, twoStepVerify, account, myEmail, emailSend, emailConfirm, resetSend, resetFinish, phoneSend, phoneFinish };
})();
