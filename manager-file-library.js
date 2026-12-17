// Файлууд: the staff file library. Files live in the private bucket 'staff-files', their list in public.staff_files
// (supabase/migrations/2026-12-14-daily-work.sql). The person who adds a file decides who else sees it; row level security
// enforces that. Until 2026-12-14 files stayed in one browser (IndexedDB 'rise-file-library'): those are offered for saving.
(() => {
  const menu = document.querySelector('.figma-menu'), fileNav = menu?.querySelector('[data-hub="files"]'), noticeNav = menu?.querySelector('[data-hub="notif"]');
  if (fileNav && noticeNav) noticeNav.before(fileNav);
  const host = document.querySelector('.file-home'); if (!host) return;
  const BUCKET = 'staff-files', LIMIT = 25 * 1024 * 1024;
  const SCOPE = { own: 'Зөвхөн би', branch: 'Манай салбар', all: 'Бүх салбар' };
  const CATEGORY = [['all', 'Бүгд'], ['document', 'Баримт'], ['image', 'Зураг'], ['video', 'Видео'], ['other', 'Бусад']];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const size = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  const _F_day13=new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }),day = iso => _F_day13.format(new Date(iso)).replaceAll('-', '.');
  const category = f => f.mime.startsWith('image/') ? 'image' : f.mime.startsWith('video/') ? 'video' : /\.(pdf|docx?|xlsx?|pptx?|txt|csv|rtf|odt)$/i.test(f.name) ? 'document' : 'other';
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Z"/><path d="M14 3v6h6M8 14h8M8 17h5"/></svg>';
  const run = q => RISE_CLASSES.run(q);
  const S = { me: null, files: [], people: new Map(), chosen: 'all', state: 'loading', old: [] };

  host.classList.add('file-library');
  host.innerHTML = `<header class="library-header"><div><span class="library-eyebrow">МЭДЭЭЛЛИЙН САН</span><h1>Файлууд</h1><p>Баримт, зураг, сургалтын материалаа нэг дор.</p></div><button type="button" class="library-upload" data-add><span>+</span> Файл нэмэх</button></header>
    <div class="library-toolbar"><label class="library-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" placeholder="Файлын нэрээр хайх…" aria-label="Файл хайх"></label><select aria-label="Файл эрэмбэлэх"><option value="new">Сүүлд нэмсэн</option><option value="name">Нэрээр</option><option value="size">Хэмжээгээр</option></select></div>
    <div class="library-categories" role="group" aria-label="Файлын ангилал"></div><div class="library-old" hidden></div><div class="library-status" role="status"></div><div class="library-results" aria-live="polite"></div>
    <footer class="library-footer"><span class="library-total"></span><span>Нэг файл 25 MB хүртэл</span></footer>`;
  const $ = s => host.querySelector(s), results = $('.library-results'), status = $('.library-status'), search = $('input[type=search]'), sort = $('select'), old = $('.library-old');

  // ───────────── files left in this browser by the earlier library
  const device = mode => new Promise((resolve, reject) => { const r = indexedDB.open('rise-file-library', 1); r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' }); r.onerror = () => reject(r.error); r.onsuccess = () => resolve(r.result.transaction('files', mode).objectStore('files')); });
  const ask = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const readOld = async () => { try { S.old = (await ask((await device('readonly')).getAll())).filter(f => f.blob); } catch { S.old = []; } };

  // ───────────── server
  async function load() {
    if (!window.RISE || !window.RISE_CLASSES) return;
    try {
      S.me = await RISE.profile(); if (!S.me) { S.state = 'session'; return; }
      const [files, people] = await Promise.all([RISE_CLASSES.pull(() => RISE.sb.from('staff_files').select('*').order('created_at', { ascending: false }).order('id')), run(RISE.sb.from('profiles').select('id,display_name,level,branch_id'))]);
      S.files = files.map(f => ({ ...f, size: Number(f.size), category: category(f) })); S.people = new Map(people.map(p => [p.id, p])); S.state = 'ready';
    } catch (e) { console.error(e); S.state = S.files.length ? 'ready' : 'offline'; }
    finally { render(); }
  }
  async function save(file, scope) {
    if (!file.size) throw Error(file.name + ': хоосон файл байна.');
    if (file.size > LIMIT) throw Error(file.name + ': 25 MB-аас их байна.');
    const ext = (/\.([a-z0-9]{1,8})$/i.exec(file.name)?.[1] || '').toLowerCase(), path = S.me.id + '/' + crypto.randomUUID() + (ext ? '.' + ext : ''), mime = (file.type || 'application/octet-stream').slice(0, 150);
    const bucket = RISE.sb.storage.from(BUCKET), { error } = await bucket.upload(path, file, { contentType: mime, upsert: false });
    if (error) throw Error(/security/i.test(error.message || '') ? 'Файлын сан дүүрсэн байна. Хэрэггүй файлаа устгана уу.' : file.name + ': хадгалагдсангүй. Холболтоо шалгана уу.');
    try { await run(RISE.sb.from('staff_files').insert({ name: file.name.slice(0, 200), mime, size: file.size, path, scope, branch_id: scope === 'branch' ? S.me.branch_id : null }).select('id').single()); }
    catch (e) { await bucket.remove([path]); throw e; }
  }
  async function download(f) {
    try { const url = (await run(RISE.sb.storage.from(BUCKET).createSignedUrl(f.path, 120, { download: f.name }))).signedUrl; const a = document.createElement('a'); a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove(); }
    catch { status.textContent = 'Файлыг татаж чадсангүй. Дахин оролдоно уу.'; }
  }
  const mayRemove = f => { const p = S.people.get(f.owner_id); return f.owner_id === S.me?.id || (f.scope !== 'own' && S.me?.level >= 2 && p && p.level < S.me.level && (S.me.level === 4 || p.branch_id === S.me.branch_id)); };
  async function remove(f) {
    try { await run(RISE.sb.storage.from(BUCKET).remove([f.path])); await run(RISE.sb.from('staff_files').delete().eq('id', f.id).select('id').single()); status.textContent = f.name + ' устгагдлаа.'; } catch (e) { status.textContent = e.message; }
    load();
  }

  // ───────────── page
  function render() {
    $('.library-categories').innerHTML = CATEGORY.map(([key, label]) => `<button type="button" data-category="${key}" aria-pressed="${S.chosen === key}">${label} ${S.files.filter(f => key === 'all' || f.category === key).length}</button>`).join('');
    host.querySelectorAll('[data-category]').forEach(b => { b.onclick = () => { S.chosen = b.dataset.category; render(); }; });
    $('[data-add]').disabled = S.state !== 'ready';
    old.hidden = !S.old.length || S.state !== 'ready';
    old.innerHTML = old.hidden ? '' : `<div class="crm-left" role="status"><span><strong>${S.old.length} файл зөвхөн энэ төхөөрөмжид байна</strong><small>${esc(S.old[0].name)}</small></span><button type="button" class="crm-secondary">Серверт хадгалах</button></div>`;
    const move = old.querySelector('button'); if (move) move.onclick = moveOld;
    $('.library-total').textContent = S.files.length + ' файл · ' + (S.files.length ? size(S.files.reduce((n, f) => n + f.size, 0)) : '0 KB');
    const q = search.value.trim().toLocaleLowerCase(), by = sort.value;
    const shown = S.files.filter(f => (S.chosen === 'all' || f.category === S.chosen) && f.name.toLocaleLowerCase().includes(q)).sort((a, b) => by === 'name' ? a.name.localeCompare(b.name, 'mn') : by === 'size' ? b.size - a.size : b.created_at.localeCompare(a.created_at));
    const none = S.state === 'loading' ? ['Ачаалж байна…', ''] : S.state === 'session' ? ['Нэвтрэх хугацаа дууссан', 'Системээс гараад дахин нэвтэрнэ үү.'] : S.state === 'offline' ? ['Файлыг ачаалж чадсангүй', 'Интернэт холболтоо шалгаад хуудсаа дахин ачаална уу.'] : S.files.length ? ['Тохирох файл олдсонгүй', 'Хайлт эсвэл ангиллаа өөрчилж үзээрэй.'] : ['Файл алга', '“Файл нэмэх” товчоор анхны файлаа оруулаарай.'];
    const owner = f => f.owner_id === S.me.id ? '' : ' · ' + String(S.people.get(f.owner_id)?.display_name || 'Ажилтан').replace(/^Салбар\s*\d+\s*·\s*/, '');
    results.innerHTML = shown.map(f => `<article class="library-file" data-file="${f.id}"><span class="library-file-icon ${f.category}">${ICON}</span><div class="library-file-copy"><strong>${esc(f.name)}</strong><span>${size(f.size)} · ${day(f.created_at)}${esc(owner(f))}</span></div><span class="library-file-type">${f.scope === 'branch' ? 'Салбар ' + f.branch_id : SCOPE[f.scope]}</span>${mayRemove(f) ? `<button type="button" class="library-download library-remove" aria-label="${esc(f.name)} устгах"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg></button>` : ''}<button type="button" class="library-download" data-get aria-label="${esc(f.name)} татах"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/></svg></button></article>`).join('') || `<div class="library-empty">${ICON}<h2>${none[0]}</h2><p>${none[1]}</p></div>`;
    results.querySelectorAll('[data-file]').forEach(row => {
      const f = S.files.find(x => x.id === row.dataset.file), del = row.querySelector('.library-remove');
      row.querySelector('[data-get]').onclick = () => download(f);
      // first press asks, second press removes
      if (del) del.onclick = () => { if (!del.dataset.sure) { del.dataset.sure = '1'; del.classList.add('sure'); del.textContent = 'Устгах уу?'; return; } del.disabled = true; remove(f); };
    });
  }
  async function moveOld() {
    const button = old.querySelector('button'); button.disabled = true; status.textContent = 'Файл хадгалж байна…';
    const failed = []; let done = 0;
    for (const f of [...S.old]) { try { await save(new File([f.blob], f.name, { type: f.type }), 'own'); await ask((await device('readwrite')).delete(f.id)); done++; } catch (e) { failed.push(e.message); } }
    status.textContent = (done ? done + ' файл серверт хадгалагдлаа. ' : '') + failed.join(' '); await readOld(); load();
  }

  // ───────────── add dialog
  const dialog = document.createElement('dialog');
  dialog.className = 'crm-dialog'; dialog.setAttribute('aria-labelledby', 'file-dialog-title'); document.body.append(dialog);
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  $('[data-add]').onclick = () => {
    dialog.innerHTML = `<button class="dialog-close" type="button" aria-label="Хаах">×</button><h2 id="file-dialog-title">Файл нэмэх</h2><p class="crm-dialog-meta">Нэг файл 25 MB хүртэл. Олныг зэрэг сонгож болно.</p>
      <form class="crm-form" novalidate><label>Файл<input name="files" type="file" multiple required></label><label>Хэн харах<select name="scope">${Object.entries(SCOPE).filter(([k]) => k !== 'branch' || S.me.branch_id).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label><p class="crm-error" role="alert" hidden></p><button type="submit" class="save-button">Хадгалах</button></form>`;
    const form = dialog.querySelector('form'), error = form.querySelector('.crm-error'), button = form.querySelector('button');
    dialog.querySelector('.dialog-close').onclick = () => dialog.close();
    form.onsubmit = async e => {
      e.preventDefault(); error.hidden = true; const files = [...form.elements.files.files], failed = []; let done = 0;
      if (!files.length) { error.textContent = 'Файлаа сонгоно уу.'; error.hidden = false; return; }
      button.disabled = true;
      for (const f of files) { button.textContent = `Хадгалж байна… ${done + failed.length + 1}/${files.length}`; try { await save(f, form.elements.scope.value); done++; } catch (err) { failed.push(err.message); } }
      button.disabled = false; button.textContent = 'Хадгалах'; load();
      if (done) status.textContent = done + ' файл нэмэгдлээ.';
      if (failed.length) { error.textContent = failed.join(' '); error.hidden = false; form.elements.files.value = ''; } else dialog.close();
    };
    dialog.showModal();
  };
  search.oninput = render; sort.onchange = render;
  fileNav?.addEventListener('click', load);
  render(); readOld().then(render);
  document.addEventListener('DOMContentLoaded', load, { once: true });
})();
