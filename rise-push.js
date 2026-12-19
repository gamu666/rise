// THE RISE · notifications on this device (2026-12-19). Staff pages ask once whether to turn on notifications for
// new chat messages and tasks; a «Yes» saves this device (public.push_subscriptions) and the Edge Function push-send
// delivers to it. iPhone and iPad show web notifications only after the site is added to the Home Screen, so there the
// card explains that step first. «Дараа» hides the card for three days. Signing out removes this device (rise-sb.js).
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
  const SNOOZE = 'rise-push-later', DAYS = 3;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const key = s => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
  const snoozed = () => { try { return Date.now() < Number(localStorage.getItem(SNOOZE) || 0); } catch { return false; } };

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

  function card() {
    if (document.querySelector('#rise-push-card')) return;
    const box = document.createElement('section');
    box.id = 'rise-push-card'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-labelledby', 'rise-push-title');
    const guide = ios && !installed();
    box.innerHTML = `<style>
      #rise-push-card{position:fixed;z-index:2147483000;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(380px,calc(100vw - 24px));box-sizing:border-box;padding:16px 16px 14px;border:1px solid rgba(255,255,255,.9);border-radius:20px;background:rgba(248,250,252,.94);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 18px 50px rgba(15,23,42,.18);color:#17181c;font:400 14px/1.45 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
      #rise-push-card h2{margin:0 0 4px;font-size:15px;font-weight:600}
      #rise-push-card p{margin:0;color:#4b5060}
      #rise-push-card .row{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}
      #rise-push-card button{min-height:36px;padding:0 14px;border:0;border-radius:999px;font:600 13px/1 inherit;cursor:pointer}
      #rise-push-card .yes{background:#17181c;color:#fff}
      #rise-push-card .no{background:#e6e8ee;color:#17181c}
      #rise-push-card .err{color:#a3423a;margin-top:8px}
    </style>
    <h2 id="rise-push-title">Мэдэгдэл авах уу?</h2>
    <p>${guide
      ? 'iPhone дээр мэдэгдэл авахын тулд Safari-ийн доод талын <b>Хуваалцах</b> товч → <b>Add to Home Screen</b> дарж нүүр дэлгэцэндээ нэмээд, тэндээс нээгээрэй.'
      : 'Шинэ чат, даалгавар ирэхэд энэ төхөөрөмж дээр мэдэгдэл гарна.'}</p>
    <p class="err" hidden></p>
    <div class="row"><button type="button" class="no">${guide ? 'Ойлголоо' : 'Дараа'}</button>${guide ? '' : '<button type="button" class="yes">Асаах</button>'}</div>`;
    document.body.append(box);
    const close = () => box.remove();
    box.querySelector('.no').onclick = () => { try { localStorage.setItem(SNOOZE, String(Date.now() + DAYS * 864e5)); } catch {} close(); };
    const yes = box.querySelector('.yes');
    if (yes) yes.onclick = async () => {
      yes.disabled = true;
      try {
        const answer = await Notification.requestPermission();
        if (answer !== 'granted') { try { localStorage.setItem(SNOOZE, String(Date.now() + DAYS * 864e5)); } catch {} close(); return; }
        await subscribe(); close();
      } catch (e) { const err = box.querySelector('.err'); err.hidden = false; err.textContent = R.message ? R.message(e) : String(e.message || e); yes.disabled = false; }
    };
  }

  async function start() {
    try { const { data: { session } } = await R.sb.auth.getSession(); if (!session) return; } catch { return; }
    const can = 'Notification' in window && 'PushManager' in window;
    if (can && Notification.permission === 'granted') { subscribe().catch(() => {}); return; }  // keeps the saved device fresh
    if (can && Notification.permission === 'denied') return;
    if (snoozed()) return;
    if (!can && !ios) return;
    setTimeout(card, 2500);  // after the page has drawn
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start, { once: true }); else start();
  window.RISE_PUSH = { subscribe };
})();
