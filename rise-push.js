// THE RISE · notifications on this device (2026-12-19). Staff pages ask once whether to turn on notifications for
// new chat messages and tasks; a «Yes» saves this device (public.push_subscriptions) and the Edge Function push-send
// delivers to it. iPhone and iPad show web notifications only after the site is added to the Home Screen, so there the
// card explains that step first. Signing out removes this device (rise-sb.js).
// 2026-12-21 (owner): approvals, the 10:00 report and reminders now arrive this way, so everyone who has not turned
// notifications on is asked on every sign-in / page open, as a centred notice: «Дараа» hides it for this tab only.
// A browser where notifications were blocked shows how to allow them again.
(() => {
  if (!('serviceWorker' in navigator)) return;
  const ready = navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => null);
  const R = window.RISE;
  if (!R?.sb || !('PushManager' in window) && !/iPhone|iPad|iPod/.test(navigator.userAgent)) return;
  // The server's public key (the Edge Function makes its key pair itself on first use).
  let vapid = null;
  async function serverKey() {
    if (vapid) return vapid;
    const r = await fetch(R.URL + '/functions/v1/push-send', { headers: { apikey: R.KEY || '' } }).catch(() => null);
    const j = r && r.ok ? await r.json().catch(() => ({})) : {};
    if (!j.publicKey) throw new Error('Мэдэгдлийн сервер одоогоор бэлэн биш байна. Дараа дахин оролдоно уу.');
    return (vapid = j.publicKey);
  }
  const SNOOZE = 'rise-push-later';  // sessionStorage: this tab only
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const key = s => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
  const snoozed = () => { try { return sessionStorage.getItem(SNOOZE) === '1'; } catch { return false; } };
  const later = () => { try { sessionStorage.setItem(SNOOZE, '1'); } catch {} };

  async function subscribe() {
    const reg = await ready; if (!reg) throw new Error('Энэ хөтөч мэдэгдэл дэмжихгүй байна.');
    await navigator.serviceWorker.ready;
    const want = key(await serverKey());
    let sub = await reg.pushManager.getSubscription();
    const had = sub?.options?.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (sub && had && (had.length !== want.length || had.some((b, i) => b !== want[i]))) { await sub.unsubscribe(); sub = null; }  // made with an older key
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
    const j = sub.toJSON();
    const { error } = await R.sb.rpc('save_push_subscription', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_agent: navigator.userAgent.slice(0, 300) });
    if (error) throw error;
  }

  // mode: 'ask' (can turn on here), 'ios' (add to Home Screen first), 'blocked' (allowed again in the browser's settings)
  function card(mode) {
    if (document.querySelector('#rise-push-card')) return;
    const box = document.createElement('div');
    box.id = 'rise-push-card';
    const text = {
      ask: 'Төлбөр батлах, чөлөөний хүсэлт, өглөөний тайлан, ирцийн сануулга, шинэ чат, даалгавар бүгд мэдэгдлээр ирнэ. Асаахгүй бол эдгээрийг алгасна.',
      ios: 'iPhone дээр: Safari-ийн доод талын <b>Хуваалцах</b> товч → <b>Add to Home Screen</b> дарж нүүр дэлгэцэндээ нэмээд, тэндээс нээж «Асаах» дарна уу.',
      blocked: 'Энэ хөтөч дээр мэдэгдэл хаалттай байна. Хаягийн мөрний зүүн талын 🔒 (эсвэл ⓘ) тэмдэг → <b>Notifications / Мэдэгдэл</b> → <b>Allow</b> болгоод хуудсаа дахин ачаална уу.'
    }[mode];
    box.innerHTML = `<style>
      #rise-push-card{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:16px;background:rgba(15,23,42,.32);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px)}
      #rise-push-card section{width:min(400px,100%);box-sizing:border-box;padding:20px 20px 16px;border:1px solid rgba(255,255,255,.9);border-radius:20px;background:rgba(248,250,252,.97);box-shadow:0 18px 50px rgba(15,23,42,.22);color:#17181c;font:400 14px/1.45 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
      #rise-push-card .ico{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:#fff2df;font-size:20px;margin-bottom:10px}
      #rise-push-card h2{margin:0 0 6px;font-size:17px;font-weight:600}
      #rise-push-card p{margin:0;color:#4b5060}
      #rise-push-card .row{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}
      #rise-push-card button{min-height:36px;padding:0 16px;border:0;border-radius:999px;font:600 13px/1 inherit;cursor:pointer}
      #rise-push-card .yes{background:#17181c;color:#fff}
      #rise-push-card .no{background:#e6e8ee;color:#17181c}
      #rise-push-card .err{color:#a3423a;margin-top:8px}
    </style>
    <section role="alertdialog" aria-modal="true" aria-labelledby="rise-push-title" aria-describedby="rise-push-text">
      <div class="ico" aria-hidden="true">🔔</div>
      <h2 id="rise-push-title">Мэдэгдлээ асаана уу</h2>
      <p id="rise-push-text">${text}</p>
      <p class="err" hidden></p>
      <div class="row"><button type="button" class="no">Дараа</button>${mode === 'ask' ? '<button type="button" class="yes">Асаах</button>' : mode === 'blocked' ? '<button type="button" class="yes" data-reload>Дахин ачаалах</button>' : ''}</div>
    </section>`;
    document.body.append(box);
    const close = () => box.remove();
    box.querySelector('.no').onclick = () => { later(); close(); };
    const yes = box.querySelector('.yes');
    if (yes?.dataset.reload !== undefined) { yes.onclick = () => location.reload(); }
    else if (yes) yes.onclick = async () => {
      yes.disabled = true;
      try {
        const answer = await Notification.requestPermission();
        if (answer !== 'granted') { close(); if (answer === 'denied') card('blocked'); else later(); return; }
        await subscribe(); close();
      } catch (e) { const err = box.querySelector('.err'); err.hidden = false; err.textContent = R.message ? R.message(e) : String(e.message || e); yes.disabled = false; }
    };
    (yes || box.querySelector('.no')).focus();
  }

  async function start() {
    try { const { data: { session } } = await R.sb.auth.getSession(); if (!session) return; } catch { return; }
    const can = 'Notification' in window && 'PushManager' in window;
    if (can && Notification.permission === 'granted') { subscribe().catch(() => {}); return; }  // keeps the saved device fresh
    if (snoozed()) return;
    if (!can && !ios) return;
    const mode = !can || (ios && !installed()) ? 'ios' : Notification.permission === 'denied' ? 'blocked' : 'ask';
    // after the page has drawn, and after any other question on screen (the morning check-in) is answered
    const show = () => document.querySelector('dialog[open]') ? setTimeout(show, 1500) : card(mode);
    setTimeout(show, 2500);
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start, { once: true }); else start();
  // A tapped notification opens the part it is about (sw.js): #open=<part> in the address, or a message to an open page.
  const PARTS = {
    pay: ['.figma-menu [data-hub="crm"]', '[data-view="approve"]'],
    leave: ['.figma-menu [aria-label="Цаг бүртгэл"]', '[data-tab="approvals"], [data-tab="leave"]'],
    attendance: ['.figma-menu [aria-label="Цаг бүртгэл"]', '[data-tab="team"]'],
    students: ['.figma-menu [data-hub="students"], .figma-menu [aria-label="Сурагчид"]', ''],
    tasks: ['.figma-menu [aria-label="Өнөөдөр"]', '']
  };
  function openPart(part) {
    const steps = (PARTS[part] || []).filter(Boolean);
    let i = 0, tries = 0;
    (function next() {
      if (i >= steps.length || ++tries > 40) return;
      const b = document.querySelector(steps[i]);
      if (b) { b.click(); i++; setTimeout(next, 400); } else setTimeout(next, 250);
    })();
  }
  const asked = /^#open=(\w+)$/.exec(location.hash);
  if (asked) { history.replaceState(null, '', location.pathname + location.search); addEventListener('load', () => setTimeout(() => openPart(asked[1]), 800), { once: true }); }
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.type === 'rise-open' && e.data.part) openPart(e.data.part); });
  window.RISE_PUSH = { subscribe, openPart };
})();
