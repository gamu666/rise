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

  async function upload(file) {
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) || file.size > 15 * 1024 * 1024) return say('JPG, PNG, WebP зураг сонгоно уу · 15 MB хүртэл');
    const me = await RISE.profile(); if (!me) return say('Дахин нэвтэрнэ үү.');
    let made; try { made = await shrink(file); } catch { return say('Зургийг уншиж чадсангүй.'); }
    const path = `${me.id}/${Date.now().toString(36)}.${made.blob.type === 'image/webp' ? 'webp' : 'jpg'}`, store = RISE.sb.storage.from('avatars');
    const up = await store.upload(path, made.blob, { contentType: made.blob.type, upsert: false });
    if (up.error) return say('Зураг хадгалагдсангүй. Дахин оролдоно уу.');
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
    if (!me?.avatar_url) return;
    const src = await url(me.avatar_url); if (src) show(src);
  })();
  return { url };
})();
