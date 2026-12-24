// Staff profile photos on the server (owner request 2026-12-17): the photo a person picks under «Зураг солих» is made
// small (256 px), stored in the private bucket «avatars» under their own folder and named in profiles.avatar_url by
// set_my_avatar(), so colleagues see it in the chat. Before this the photo stayed in one browser only.
window.RiseAvatar = (() => {
  const CACHE = 'rise-avatar-urls', DAY = 864e5;
  const memo = new Map();
  const cache = () => { try { return JSON.parse(sessionStorage.getItem(CACHE)) || {}; } catch { return {}; } };
  const keep = (path, url) => { try { const c = cache(); c[path] = { url, until: Date.now() + DAY * 0.9 }; sessionStorage.setItem(CACHE, JSON.stringify(c)); } catch {} };
  function url(path) {
    if (!path || !window.RISE?.sb?.storage) return Promise.resolve(null);
    const hit = cache()[path]; if (hit && hit.until > Date.now()) return Promise.resolve(hit.url);
    if (!memo.has(path)) memo.set(path, RISE.sb.storage.from('avatars').createSignedUrl(path, 86400)
      .then(({ data, error }) => { if (error || !data?.signedUrl) { memo.delete(path); return null; } keep(path, data.signedUrl); return data.signedUrl; }, () => { memo.delete(path); return null; }));
    return memo.get(path);
  }
  // 2026-12-18 (owner request): nobody's picture is empty. A person without a photo gets one of the ten cartoon
  // pictures in assets/avatars, picked from their id so everyone sees the same one; they can choose another or upload.
  const PRESETS = 10;
  const preset = n => `assets/avatars/${n}.jpg`;
  const fallback = id => { let h = 7; for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return preset(1 + h % PRESETS); };
  const heads = () => document.querySelectorAll('.profile-avatar img, .teacher-profile-toggle img');
  const show = src => heads().forEach(img => { img.src = src; });

  async function shrink(file) {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height), size = Math.min(256, side), canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
    bitmap.close?.();
    const blob = await new Promise(r => canvas.toBlob(r, 'image/webp', 0.86)) || await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.88));
    return { blob, preview: canvas.toDataURL('image/jpeg', 0.85) };
  }
  const say = text => { if (typeof toast === 'function') toast(text); else { const t = document.querySelector('.teacher-toast'); if (t) { t.textContent = text; t.hidden = false; setTimeout(() => { t.hidden = true; }, 3200); } } };

  // 2026-12-18 (owner request): a person can change the photo as often as they like. The bucket keeps at most 5 files
  // per person, so files left behind by an earlier change (a remove that failed, a closed tab) used to block every
  // later change. Clear them first; only the photo in use stays.
  async function tidy(me, store) {
    const { data } = await store.list(me.id, { limit: 100 }).catch(() => ({ data: null }));
    const extra = (data || []).map(f => `${me.id}/${f.name}`).filter(n => n !== me.avatar_url);
    if (extra.length) await store.remove(extra).catch(() => {});
  }
  async function upload(file) {
    // Some phones hand over a photo with no type; it is still tried, the 256 px copy decides.
    if ((file.type && !/^image\//.test(file.type)) || file.size > 25 * 1024 * 1024) return say('Зураг сонгоно уу · 25 MB хүртэл');
    const me = await RISE.profile(); if (!me) return say('Дахин нэвтэрнэ үү.');
    let made; try { made = await shrink(file); } catch { return say('Энэ зургийг уншиж чадсангүй. JPG эсвэл PNG зураг сонгоно уу.'); }
    const path = `${me.id}/${Date.now().toString(36)}.${made.blob.type === 'image/webp' ? 'webp' : 'jpg'}`, store = RISE.sb.storage.from('avatars');
    await tidy(me, store);
    const up = await store.upload(path, made.blob, { contentType: made.blob.type, upsert: false });
    if (up.error) return say('Зураг хадгалагдсангүй: ' + (up.error.message || 'дахин оролдоно уу.'));
    const { error } = await RISE.sb.rpc('set_my_avatar', { p_path: path });
    if (error) { store.remove([path]).then(() => {}, () => {}); return say('Зураг хадгалагдсангүй. Дахин оролдоно уу.'); }
    const old = me.avatar_url; me.avatar_url = path;
    if (old && old !== path) store.remove([old]).then(() => {}, () => {});
    show(made.preview);
    try { localStorage.setItem('rise-profile-photo', JSON.stringify(made.preview)); localStorage.setItem('rise-teacher-profile-photo', JSON.stringify(made.preview)); } catch {}
    window.dispatchEvent(new CustomEvent('rise-avatar-change', { detail: { id: me.id, path } }));
    say('Профайлын зураг хадгалагдлаа. Хамт ажиллагсад чатад харна.');
  }
  // The pages' own photo pickers kept the picture in this browser only; the server copy replaces that.
  document.addEventListener('change', e => {
    const input = e.target;
    if (!input.matches?.('#profile-photo, .teacher-profile-menu input[type=file]') || !window.RISE) return;
    e.stopImmediatePropagation();
    const file = input.files?.[0]; input.value = '';
    if (file) upload(file);
  }, true);

  (async () => {
    if (!window.RISE) return;
    const me = await RISE.profile().catch(() => null);
    if (!me) return;
    if (!me.avatar_url) { if (!offerLocal(me)) show(fallback(me.id)); return; }
    const src = await url(me.avatar_url); if (src) show(src);
  })();
  // 2026-12-18: photos picked before the server copy existed stayed in one browser, so colleagues saw only initials in
  // the chat. The browser does not know whose photo it holds (one office computer may serve several people), so the
  // person is shown the picture and asked before it is shared.
  function offerLocal(me) {
    let photo = null;
    for (const k of ['rise-profile-photo', 'rise-teacher-profile-photo']) {
      try { const v = JSON.parse(localStorage.getItem(k)); if (typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v)) { photo = v; break; } } catch {}
    }
    const asked = 'rise-avatar-offer-' + me.id;
    try { if (!photo || localStorage.getItem(asked)) return false; } catch { return false; }
    const box = document.createElement('div');
    box.className = 'avatar-offer'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Профайлын зураг');
    box.innerHTML = '<img alt=""><p><strong>Таны зургийг бусад хүн харахгүй байна</strong>Энэ зураг зөвхөн энэ компьютер дээр хадгалагдсан. Хамт ажиллагсад чатад харахын тулд хадгалах уу?</p><div><button type="button" data-yes>Хадгалах</button><button type="button" data-no>Миний зураг биш</button></div>';
    box.querySelector('img').src = photo;
    const st = document.createElement('style');
    st.textContent = '.avatar-offer{position:fixed;z-index:9999;right:18px;bottom:18px;display:grid;grid-template-columns:48px 1fr;gap:6px 12px;width:min(340px,calc(100vw - 36px));padding:14px;border:1px solid #e6e4ea;border-radius:18px;background:#fff;box-shadow:0 16px 40px #18191a26;color:#18191a;font:12px/1.45 inherit}.avatar-offer img{width:48px;height:48px;border-radius:50%;object-fit:cover}.avatar-offer p{margin:0;color:#4f4a58}.avatar-offer strong{display:block;margin-bottom:2px;color:#18191a;font-size:13px}.avatar-offer div{grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px}.avatar-offer button{padding:7px 14px;border:1px solid #e3e1e8;border-radius:999px;background:#fff;color:#18191a;font:600 12px/1.2 inherit;cursor:pointer}.avatar-offer button[data-yes]{border-color:#18191a;background:#18191a;color:#fff}';
    const done = () => { try { localStorage.setItem(asked, '1'); } catch {} box.remove(); st.remove(); };
    box.querySelector('[data-no]').onclick = done;
    box.querySelector('[data-yes]').onclick = async () => {
      done();
      try { const blob = await (await fetch(photo)).blob(); await upload(new File([blob], 'profile.' + (blob.type.split('/')[1] || 'jpg'), { type: blob.type })); }
      catch { say('Зураг хадгалагдсангүй. «Зураг солих»-оор дахин сонгоно уу.'); }
    };
    document.head.append(st); document.body.append(box);
    return true;
  }

  // «Зураг солих» opens a chooser: the ten pictures, or the person's own photo through the page's file input.
  let passThrough = false;
  document.addEventListener('click', e => {
    const input = e.target;
    if (!input.matches?.('#profile-photo, .teacher-profile-menu input[type=file]') || !window.RISE) return;
    if (passThrough) { passThrough = false; return; }
    e.preventDefault(); e.stopImmediatePropagation();
    choose(input);
  }, true);
  async function choose(input) {
    if (document.querySelector('.avatar-choose')) return;
    const me = await RISE.profile().catch(() => null); if (!me) return say('Дахин нэвтэрнэ үү.');
    const wrap = document.createElement('div'); wrap.className = 'avatar-choose';
    wrap.innerHTML = `<div class="avatar-choose-box" role="dialog" aria-modal="true" aria-label="Профайлын зураг сонгох"><header><strong>Профайлын зураг</strong><button type="button" data-x aria-label="Хаах">×</button></header><div class="avatar-choose-grid">${Array.from({ length: PRESETS }, (_, i) => `<button type="button" data-n="${i + 1}" aria-label="Зураг ${i + 1}"><img src="${preset(i + 1)}" alt=""></button>`).join('')}</div><button type="button" class="avatar-choose-own" data-own>Өөрийн зураг оруулах</button></div>`;
    const st = document.createElement('style');
    st.textContent = '.avatar-choose{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:16px;background:#18191a66}.avatar-choose-box{width:min(420px,100%);padding:16px;border-radius:22px;background:#fff;color:#18191a;box-shadow:0 24px 60px #18191a40;font:13px/1.4 inherit}.avatar-choose header{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}.avatar-choose header strong{font-size:15px}.avatar-choose [data-x]{width:32px;height:32px;border:0;border-radius:50%;background:#f1f0f4;color:#18191a;font:20px/1 inherit;cursor:pointer}.avatar-choose-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}.avatar-choose-grid button{aspect-ratio:1;padding:0;border:3px solid transparent;border-radius:50%;background:none;cursor:pointer;overflow:hidden;transition:transform .12s}.avatar-choose-grid button:hover{transform:scale(1.06)}.avatar-choose-grid button.on{border-color:#18191a}.avatar-choose-grid img{display:block;width:100%;height:100%;border-radius:50%;object-fit:cover}.avatar-choose-own{width:100%;margin-top:14px;padding:11px;border:0;border-radius:999px;background:#18191a;color:#fff;font:600 13px/1.2 inherit;cursor:pointer}.avatar-choose-box.busy{opacity:.6;pointer-events:none}';
    if (!me.avatar_url) wrap.querySelector(`[data-n="${fallback(me.id).match(/(\d+)\.jpg$/)[1]}"]`)?.classList.add('on');
    const close = () => { wrap.remove(); st.remove(); document.removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    wrap.onclick = async e => {
      if (e.target === wrap || e.target.closest('[data-x]')) return close();
      if (e.target.closest('[data-own]')) { close(); passThrough = true; input.click(); setTimeout(() => { passThrough = false; }); return; }
      const b = e.target.closest('[data-n]'); if (!b) return;
      wrap.querySelector('.avatar-choose-box').classList.add('busy');
      try {
        const blob = await (await fetch(preset(b.dataset.n))).blob();
        await upload(new File([blob], 'avatar.jpg', { type: 'image/jpeg' }));
      } catch { say('Зураг хадгалагдсангүй. Дахин оролдоно уу.'); }
      close();
    };
    document.addEventListener('keydown', esc);
    document.head.append(st); document.body.append(wrap);
    (wrap.querySelector('[data-n].on') || wrap.querySelector('[data-x]')).focus();
  }
  // 2026-12-21 (owner request): staff lists and tables (Менежерүүдийн орлого, Зорилго, Манай баг, ranking, CRM,
  // attendance) showed a letter circle while the chat showed photos. Any element marked data-staff-face="<profile id>"
  // now gets the same picture as the chat: the person's own photo, else their cartoon picked from the id.
  let faceMap = null, faceAt = 0;
  function photos() {
    if (!window.RISE?.sb) return Promise.resolve(new Map());
    if (!faceMap || Date.now() - faceAt > 300000) {
      faceAt = Date.now();
      faceMap = RISE.sb.from('profiles').select('id,avatar_url').then(({ data }) => new Map((data || []).map(p => [p.id, p.avatar_url])), () => { faceAt = 0; return new Map(); });
    }
    return faceMap;
  }
  async function paint(el) {
    const id = el.dataset.staffFace; if (!id || el.dataset.faceFor === id) return;
    el.dataset.faceFor = id;
    const path = (await photos()).get(id), src = path ? await url(path) : fallback(id);
    if (!src || !el.isConnected || el.dataset.staffFace !== id) { if (el.dataset.faceFor === id) delete el.dataset.faceFor; return; }
    const img = new Image(); img.alt = ''; img.decoding = 'async'; img.className = 'staff-face-img';
    img.onload = () => { el.querySelector(':scope>.staff-face-img')?.remove(); el.append(img); el.classList.add('has-staff-face'); };
    img.onerror = () => { if (path) { img.onerror = null; img.src = fallback(id); } };
    img.src = src;
  }
  const paintAll = root => (root.matches?.('[data-staff-face]') ? [root] : []).concat([...(root.querySelectorAll?.('[data-staff-face]') || [])]).forEach(paint);
  const faceStyle = document.createElement('style');
  faceStyle.textContent = '[data-staff-face].has-staff-face{position:relative;overflow:hidden;color:transparent!important}[data-staff-face]>.staff-face-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block}';
  document.head.append(faceStyle);
  new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && paintAll(n)))).observe(document.documentElement, { childList: true, subtree: true });
  const start = () => { if (window.RISE?.sb) paintAll(document); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.addEventListener('rise-avatar-change', () => { faceMap = null; document.querySelectorAll('[data-face-for]').forEach(el => { delete el.dataset.faceFor; paint(el); }); });
  return { url, fallback, paint };
})();
