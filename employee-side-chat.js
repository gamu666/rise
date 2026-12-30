// Зурвас in the right column of every staff dashboard (owner request 2026-11-21: it replaces the dark task column and
// the Зурвас menu item). Real messages through Supabase — supabase/schema.sql: conversations, conversation_members,
// messages, my_conversations(), start_direct(), create_group(), mark_read() — with row level security deciding who
// may read and write. Everyone gets the all-staff channel and their branch channel; anyone can start a direct chat
// or a group. New messages arrive live (Supabase realtime). The older in-page chat kept messages in one browser only.
(() => {
  // 2026-12-18: «Ажлын систем» (work.html) shows the same chat full size on its Чат page (#work-chat-host)
  const host = document.querySelector('.task-viewport') || document.querySelector('.teacher-right') || document.querySelector('#work-chat-host');
  if (!host) return;
  const onWork = host.id === 'work-chat-host';

  // ───────────── helpers
  const ZONE = 'Asia/Ulaanbaatar';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const _F_dayOf13=new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE }),dayOf = iso => _F_dayOf13.format(new Date(iso));
  const _F_clock14=new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hour12: false }),clock = iso => _F_clock14.format(new Date(iso));
  const today = () => dayOf(new Date().toISOString());
  const yesterday = () => dayOf(new Date(Date.now() - 864e5).toISOString());
  const dayLabel = d => d === today() ? 'Өнөөдөр' : d === yesterday() ? 'Өчигдөр' : `${Number(d.slice(5, 7))} сарын ${Number(d.slice(8))}`;
  const listTime = iso => { if (!iso) return ''; const d = dayOf(iso); return d === today() ? clock(iso) : d === yesterday() ? 'Өчигдөр' : `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`; };
  // GIFs picked from KLIPY travel as the text «🎞️ GIF <address>#<width>x<height>»; only KLIPY's own image host is shown
  const GIF_RE = /^🎞️ GIF (https:\/\/static\.klipy\.com\/[^\s#"'<>]+)(?:#(\d{1,4})x(\d{1,4}))?$/u;
  const gifOf = body => { const m = GIF_RE.exec(String(body || '')); return m ? { url: m[1], w: +m[2] || 0, h: +m[3] || 0 } : null; };
  const plain = body => String(body || '').replace(/🎞️ GIF https:\/\/static\.klipy\.com\/\S+/gu, '🎞️ GIF');
  const short = name => String(name || '').replace(/^Салбар\s*\d+\s*·\s*/, '').trim();
  const initials = name => short(name).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const ROLE = { general_director: 'Ерөнхий захирал', branch_director: 'Салбарын захирал', senior_manager: 'Ахлах менежер', manager: 'Менежер', teacher: 'Багш' };
  const titleOf = p => p ? (p.position_title ?? ROLE[p.role] ?? '') : ''; // own title wins; '' shows none
  const ICON = {
    plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="m15 18-6-6 6-6"/>', send: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
    wide: '<path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6"/>',
    narrow: '<path d="M10 4v6H4M14 20v-6h6M10 10 4 4M14 14l6 6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
    image: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="9" cy="9" r="1.6"/><path d="m4 17 4.5-4.5a1.5 1.5 0 0 1 2.1 0L16 18m-2.5-2.5 1.9-1.9a1.5 1.5 0 0 1 2.1 0L20 16"/>',
    sticker: '<path d="M20.5 12.5V7.5a4 4 0 0 0-4-4h-9a4 4 0 0 0-4 4v9a4 4 0 0 0 4 4h5z"/><path d="M12.5 20.5c0-4.4 3.6-8 8-8"/><path d="M8.5 14.5a4.5 4.5 0 0 0 3.5 1.5M9 9.5h.01M15 9.5h.01"/>',
    plane: '<path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5z"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    dots: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
    leave: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
    media: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    channel: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
    clip: '<path d="m20.5 11.5-8.3 8.3a5.3 5.3 0 0 1-7.5-7.5l8.6-8.6a3.5 3.5 0 0 1 5 5l-8.6 8.6a1.8 1.8 0 0 1-2.5-2.5l7.9-7.9"/>',
    doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    reply: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14a4.5 4.5 0 0 0 8 0M9 9.5h.01M15 9.5h.01"/>',
    group: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1M16 4.5a3 3 0 0 1 0 6M18 14a4 4 0 0 1 3 4v1"/>'
  };
  // 2026-12-30: on a computer the staff pages use the desk look (desk-look.css); its icons come from desk-icons.js
  const desk = () => document.documentElement.classList.contains('desk');
  const DESK = { back: 'caret-left', camera: 'camera', close: 'x', doc: 'file', dots: 'info', group: 'users-three-fill', channel: 'megaphone-fill', branch: 'buildings-fill', image: 'paperclip', media: 'image', mic: 'microphone', plane: 'arrow-up', plus: 'note-pencil', more: 'plus', reply: 'arrow-bend-up-left', search: 'magnifying-glass', smile: 'smiley', sticker: 'gif', trash: 'trash', wide: 'arrows-out-simple', narrow: 'arrows-in-simple', leave: 'sign-out', copy: 'copy' };
  const svg = (k, cls = '') => desk() && window.DK_ICON && DESK[k] ? window.DK_ICON(DESK[k], 22, cls) : `<svg viewBox="0 0 24 24" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${ICON[k] || ICON[{ branch: 'channel', more: 'plus' }[k]] || ''}</svg>`;
  const notify = text => { if (!onWork && typeof toast === 'function') toast(text); };  // work.js shows its own

  // ───────────── panel
  const panel = document.createElement('aside');
  panel.className = 'side-chat'; panel.setAttribute('aria-label', 'Зурвас');
  panel.innerHTML = `<header class="side-chat-head"><h2>Зурвас</h2><span class="side-chat-total" hidden></span>
      <button type="button" class="side-chat-icon side-chat-widen" data-act="wide" aria-pressed="false" aria-label="Чатыг томруулах" title="Томруулах">${svg('wide')}</button>
      <button type="button" class="side-chat-icon" data-act="new" aria-label="Шинэ яриа эхлүүлэх" title="Шинэ яриа">${svg('plus')}</button></header>
    <div class="side-chat-home">
      <label class="side-chat-search">${svg('search')}<input type="search" placeholder="Хайх" aria-label="Яриа хайх"></label>
      <div class="side-chat-list" role="list"><div class="side-chat-empty">Ачаалж байна…</div></div>
    </div>
    <section class="side-chat-thread" hidden aria-label="Яриа">
      <div class="side-chat-thread-head"><button type="button" class="side-chat-icon" data-act="back" aria-label="Яриануудын жагсаалт руу буцах">${svg('back')}</button><span class="side-chat-thread-who"></span><button type="button" class="side-chat-icon side-chat-members-btn" data-act="members" aria-label="Гишүүд" title="Гишүүд" hidden>${svg('group')}</button><button type="button" class="side-chat-icon" data-act="media" aria-label="Илгээсэн зураг, файл" title="Зураг, файл">${svg('media')}</button><button type="button" class="side-chat-icon side-chat-more-btn" data-act="chatmenu" aria-label="Чатын тохиргоо" title="Устгах, гарах" hidden>${svg('dots')}</button></div>
      <div class="side-chat-msgs" role="log" aria-live="polite"></div>
      <p class="side-chat-note" role="alert" hidden></p>
      <p class="side-chat-progress" role="status" hidden></p>
      <form class="side-chat-compose"><div class="side-chat-pill"><div class="side-chat-tools"></div><textarea rows="1" maxlength="4000" placeholder="Зурвас бичих…" aria-label="Зурвас"></textarea>
        <div class="side-chat-extras"><button type="button" class="side-chat-tool" data-act="voice" aria-label="Дуут зурвас бичих" title="Дуут зурвас">${svg('mic')}</button><button type="button" class="side-chat-tool" data-act="attach" aria-label="Зураг, файл илгээх" title="Зураг, файл">${svg('image')}</button><button type="button" class="side-chat-tool" data-act="gif" aria-label="GIF, стикер илгээх" title="GIF, стикер">${svg('sticker')}</button><input type="file" class="side-chat-pick" multiple hidden><input type="file" class="side-chat-pick-gif" accept="image/gif,image/webp,image/png" hidden></div>
        <button type="submit" class="side-chat-send" aria-label="Илгээх" disabled>${svg('plane')}</button></div>
        <div class="side-chat-rec" hidden><button type="button" class="side-chat-tool" data-act="rec-cancel" aria-label="Дуут зурвасыг цуцлах" title="Цуцлах">${svg('close')}</button><span class="side-chat-rec-dot" aria-hidden="true"></span><span class="side-chat-rec-time" role="timer">0:00</span><span class="side-chat-rec-hint">Бичиж байна…</span><button type="button" class="side-chat-send" data-act="rec-send" aria-label="Дуут зурвас илгээх">${svg('plane')}</button></div></form>
    </section>`;
  host.append(panel);
  const $ = s => panel.querySelector(s);
  const paneBox = document.createElement('div'); paneBox.className = 'side-chat-body';
  paneBox.append(panel.querySelector('.side-chat-home'), panel.querySelector('.side-chat-thread'));
  const blank = document.createElement('div'); blank.className = 'side-chat-blank'; blank.textContent = 'Зүүн талаас яриа сонгоно уу.';
  paneBox.append(blank); panel.append(paneBox);
  const home = $('.side-chat-home'), list = $('.side-chat-list'), search = $('.side-chat-search input'), thread = $('.side-chat-thread');
  const progress = $('.side-chat-progress'), tools = $('.side-chat-tools'), picker = $('.side-chat-pick'), gifPicker = $('.side-chat-pick-gif');
  const msgsBox = $('.side-chat-msgs'), who = $('.side-chat-thread-who'), form = $('.side-chat-compose'), input = form.querySelector('textarea'), sendBtn = form.querySelector('.side-chat-send'), note = $('.side-chat-note');

  // ───────────── state
  const S = { me: null, people: new Map(), convs: [], msgs: new Map(), reads: new Map(), reacts: new Map(), reactsOff: false, gphoto: new Map(), parents: new Map(), cleared: new Map(), gowner: new Map(), replyTo: null, open: null, problem: '' };
  const person = id => S.people.get(id);
  const nameOf = id => short(person(id)?.display_name) || 'Ажилтан';
  const title = c => c.kind === 'direct' ? nameOf(c.other_id) : c.kind === 'all' ? 'Бүх ажилтан' : c.kind === 'branch' ? (c.title || `Салбар ${c.branch_id}`) : (c.title || 'Бүлэг');
  const subtitle = c => c.kind === 'direct' ? (titleOf(person(c.other_id)) || '') : c.kind === 'all' ? 'Байгууллагын суваг' : c.kind === 'branch' ? 'Салбарын суваг' : `${c.members || ''} гишүүн`;
  // a person's photo (staff-avatar.js) where they set one; their initials until it loads or when they have none
  const hue = id => { let h = 0; for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
  const face = (id, cls = '') => `<span class="side-chat-av${cls}" data-face="${esc(id || '')}" style="--h:${hue(id)}" aria-hidden="true">${esc(initials(person(id)?.display_name))}</span>`;
  function faces(root) {
    if (!window.RiseAvatar) return;
    root.querySelectorAll('[data-face]').forEach(async el => {
      const path = person(el.dataset.face)?.avatar_url || (el.dataset.face && RiseAvatar.fallback ? 'preset' : ''); if (!path || el.dataset.shown === path) return;
      el.dataset.shown = path;
      const src = path === 'preset' ? RiseAvatar.fallback(el.dataset.face) : await RiseAvatar.url(path); if (!src || !el.isConnected) { delete el.dataset.shown; return; }
      const img = new Image(); img.alt = ''; img.decoding = 'async';
      img.onload = () => { el.querySelector('img')?.remove(); el.append(img); el.classList.add('pic'); }; img.src = src;
    });
  }
  window.RISE_FACES = root => { if (S.people.size) faces(root); };
  const avatar = (c, small) => c.kind === 'direct'
    ? face(c.other_id, small ? ' s' : '')
    : `<span class="side-chat-av ch${small ? ' s' : ''}" aria-hidden="true"${c.kind === 'group' && S.gphoto.get(c.id) ? ` data-gphoto="${esc(S.gphoto.get(c.id))}"` : ''} data-kind="${c.kind}">${svg(c.kind === 'branch' ? 'branch' : c.kind === 'group' ? 'group' : 'channel')}</span>`;
  // group photos (2026-12-18) live in «chat-files» under the group's folder; loaded like the people's photos
  function groupFaces(root) {
    root.querySelectorAll('[data-gphoto]').forEach(async el => {
      const path = el.dataset.gphoto; if (el.dataset.shown === path) return; el.dataset.shown = path;
      const src = await link(path); if (!src || !el.isConnected) { delete el.dataset.shown; return; }
      const img = new Image(); img.alt = ''; img.decoding = 'async';
      img.onload = () => { el.querySelector('img')?.remove(); el.append(img); el.classList.add('pic'); }; img.src = src;
    });
  }
  async function loadGroupPhotos() {
    const ids = S.convs.filter(c => c.kind === 'group').map(c => c.id); if (!ids.length) return;
    let { data, error } = await RISE.sb.from('conversations').select('id,photo,created_by').in('id', ids);
    if (error) ({ data, error } = await RISE.sb.from('conversations').select('id,photo').in('id', ids));
    if (error) return;
    (data || []).forEach(r => S.gowner.set(r.id, r.created_by || null));
    (data || []).forEach(r => { if (r.photo) S.gphoto.set(r.id, r.photo); else S.gphoto.delete(r.id); });
  }

  async function load() {
    if (!window.RISE) { S.problem = 'offline'; return drawList(); }
    try {
      S.me = await RISE.profile();
      if (!S.me) { S.problem = 'session'; return drawList(); }
      const [people, convs] = await Promise.all([
        RISE.sb.from('profiles').select('id,display_name,role,level,branch_id,active,hidden,avatar_url,position_title'),
        RISE.sb.rpc('my_conversations')
      ]);
      if (convs.error) throw convs.error;
      S.people = new Map((people.data || []).map(p => [p.id, p])); mentionNames = null;
      S.convs = (convs.data || []).slice().sort((a, b) => String(b.last_message_at).localeCompare(String(a.last_message_at)));
      S.problem = '';
      await Promise.all([loadGroupPhotos(), loadCleared()]);
      subscribe();
    } catch (e) { console.error(e); S.problem = 'offline'; }
    drawList(); drawTotal();
    if (S.open) openThread(S.open, true);
  }
  // A query is only sent once something waits for it, hence the then().
  const markRead = cid => RISE.sb.rpc('mark_read', { p_conversation: cid }).then(() => {}, () => {});
  // Live updates do not repeat what arrived while the phone slept or the line was down, so everything is read again then.
  let caught = 0;
  async function catchUp() {
    if (!S.me || Date.now() - caught < 3000) return; caught = Date.now();
    const cid = S.open;
    [...S.msgs.keys()].forEach(id => { if (id !== cid) S.msgs.delete(id); });
    await reloadConvs();
    if (!cid || S.open !== cid) return;
    await loadReads(cid); if (S.open !== cid) return;
    if (S.msgs.get(cid)?.length) { await loadReacts(cid); if (S.open !== cid) return; }
    const items = S.msgs.get(cid) || [], last = items[items.length - 1]?.id;
    paint(cid);
    if (!last) { try { await loadMessages(cid); } catch { return; } return paint(cid, true); }
    const { data } = await RISE.sb.from('messages').select('*').eq('conversation_id', cid).gt('id', last).order('id').limit(200);
    const fresh = (data || []).filter(m => !items.some(x => x.id === m.id));
    if (!fresh.length) return;
    items.push(...fresh); paint(cid); if (document.visibilityState === 'visible') markRead(cid);
  }
  async function reloadConvs() {
    const { data, error } = await RISE.sb.rpc('my_conversations');
    if (error) return;
    const opened = S.open;
    S.convs = (data || []).slice().sort((a, b) => String(b.last_message_at).localeCompare(String(a.last_message_at)));
    if (opened) { const c = S.convs.find(x => x.id === opened); if (c) c.unread = 0; }
    await Promise.all([loadGroupPhotos(), loadCleared()]);
    if (opened && S.open === opened && !S.convs.some(x => x.id === opened)) closeThread();
    drawList(); drawTotal();
  }

  // ───────────── list
  function drawTotal() {
    const n = S.convs.reduce((t, c) => t + (c.id === S.open ? 0 : Number(c.unread) || 0), 0), b = $('.side-chat-total');
    b.textContent = n > 99 ? '99+' : String(n); b.hidden = !n; b.setAttribute('aria-label', n + ' уншаагүй зурвас');
  }
  function drawList() {
    if (S.problem) {
      list.innerHTML = S.problem === 'session'
        ? '<div class="side-chat-empty">Зурвас харахын тулд дахин нэвтэрнэ үү.<br><button type="button" class="library-upload" data-act="signin">Дахин нэвтрэх</button></div>'
        : '<div class="side-chat-empty">Зурвасыг ачаалж чадсангүй.<br><button type="button" class="library-upload" data-act="retry">Дахин оролдох</button></div>';
      return;
    }
    const q = search.value.trim().toLowerCase();
    // 2026-12-18 (owner): a direct chat shows in the list only once someone has written in it (or while it is open)
    const shown = S.convs.filter(c => (c.kind !== 'direct' || c.last_message_preview || c.id === S.open) && (c.id === S.open || !isCleared(c)) && (!q || (title(c) + ' ' + subtitle(c)).toLowerCase().includes(q)));
    list.innerHTML = shown.map(c => `<button type="button" role="listitem" class="side-chat-row${c.id === S.open ? ' on' : ''}${c.unread && c.id !== S.open ? ' unread' : ''}" data-conv="${c.id}">
        ${avatar(c)}<span class="side-chat-copy"><strong>${esc(title(c))}</strong><small>${esc(plain(c.last_message_preview) || subtitle(c))}</small></span>
        <span class="side-chat-meta"><time>${esc(c.last_message_preview ? listTime(c.last_message_at) : '')}</time>${c.unread && c.id !== S.open ? `<span class="side-chat-badge">${c.unread > 99 ? '99+' : c.unread}</span>` : ''}</span>
      </button>`).join('') || `<div class="side-chat-empty">${q ? 'Тохирох яриа олдсонгүй.' : 'Яриа алга. + дарж эхлүүлнэ үү.'}</div>`;
    const extra = q ? peopleHtml(q, shown) : '';
    if (extra) { if (!shown.length) list.innerHTML = ''; list.insertAdjacentHTML('beforeend', extra); }
    faces(list); groupFaces(list); emojify(list.querySelectorAll('.side-chat-copy small'));
  }
  list.addEventListener('click', e => {
    const row = e.target.closest('[data-conv]'); if (row) return openThread(row.dataset.conv);
    const someone = e.target.closest('[data-person]'); if (someone) return chatWith(someone.dataset.person, someone);
    if (e.target.closest('[data-act=retry]')) { list.innerHTML = '<div class="side-chat-empty">Ачаалж байна…</div>'; load(); }
    if (e.target.closest('[data-act=signin]')) { try { localStorage.removeItem('rise-auth'); ['rise-demo-name', 'rise-demo-level', 'rise-demo-new-login'].forEach(k => sessionStorage.removeItem(k)); } catch {} location.href = 'staff'; }
  });
  search.addEventListener('input', drawList);

  // ───────────── thread
  async function loadMessages(cid, before) {
    let q = RISE.sb.from('messages').select('*').eq('conversation_id', cid).order('id', { ascending: false }).limit(60);
    if (before) q = q.lt('id', before);
    if (S.cleared.has(cid)) q = q.gt('created_at', S.cleared.get(cid));
    const { data, error } = await q; if (error) throw error;
    const got = (data || []).slice().reverse(), cur = S.msgs.get(cid) || [];
    S.msgs.set(cid, before ? got.concat(cur) : got);
    return got.length;
  }
  // Messages of one person written close together form a run, like Messenger: the name above the first, the photo
  // beside the last, the time under the last, and the bubbles stacked tightly with rounder outer corners (2026-12-18).
  const RUN = 10 * 60e3;
  const sameRun = (a, b) => !!a && !!b && a.kind !== 'system' && b.kind !== 'system' && a.sender_id === b.sender_id
    && dayOf(a.created_at) === dayOf(b.created_at) && Math.abs(new Date(b.created_at) - new Date(a.created_at)) < RUN;
  // @mentions: the text keeps "@Name"; names of the staff are marked when shown, longest first
  let mentionNames = null;
  function namesForMention() {
    if (mentionNames) return mentionNames;
    mentionNames = [...S.people.values()].map(p => ({ id: p.id, name: short(p.display_name) })).filter(x => x.name).sort((x, y) => y.name.length - x.name.length);
    return mentionNames;
  }
  // 2026-12-18 (owner, like Facebook/Instagram): «@бүгд» calls every member of the chat at once
  const ALL_RE = /(^|[\s(«"])@(бүгд|everyone|all)(?![\p{L}\p{N}_])/iu;
  const mentionsMe = body => { const t = String(body || ''), mine = short(S.me?.display_name); return (!!mine && t.includes('@' + mine)) || ALL_RE.test(t); };
  function richText(body) {
    const text = String(body || ''); let out = '', at = 0;
    if (text.includes('@')) {
      const names = namesForMention();
      for (let i = text.indexOf('@'); i >= 0; i = text.indexOf('@', i + 1)) {
        if (i < at || (i > 0 && !/\s|[(«"]/.test(text[i - 1]))) continue;
        const all = text.slice(i + 1).match(/^(бүгд|everyone|all)(?![\p{L}\p{N}_])/iu);
        if (all) { out += (i > at ? `<span class="t">${esc(text.slice(at, i))}</span>` : '') + `<span class="side-chat-mention me">@${esc(all[1])}</span>`; at = i + 1 + all[1].length; continue; }
        const hit = names.find(x => text.startsWith(x.name, i + 1)); if (!hit) continue;
        out += (i > at ? `<span class="t">${esc(text.slice(at, i))}</span>` : '') + `<span class="side-chat-mention${hit.id === S.me.id ? ' me' : ''}">@${esc(hit.name)}</span>`;
        at = i + 1 + hit.name.length;
      }
    }
    return out + (at < text.length ? `<span class="t">${esc(text.slice(at))}</span>` : '');
  }
  const snippet = m => !m ? 'Зурвас' : m.deleted_at ? 'Устгагдсан зурвас' : plain(m.attachment?.auto ? m.body : String(m.body || '')).slice(0, 90);
  function quoteHtml(m, mine) {
    if (!m.reply_to) return '';
    const items = S.msgs.get(m.conversation_id) || [], parent = items.find(x => x.id === m.reply_to) || S.parents.get(m.reply_to);
    const whom = parent ? (parent.sender_id === S.me.id ? 'танд' : nameOf(parent.sender_id) + '-д') : '';
    const who = desk() ? (parent ? nameOf(parent.sender_id) : '') : mine ? `Та ${whom} хариулсан` : `${nameOf(m.sender_id)} ${whom} хариулсан`;
    return `<button type="button" class="side-chat-quote" data-act="jump" data-to="${m.reply_to}"><small>${svg('reply')}${esc(who.replace(/\s+/g, ' '))}</small><span class="q">${esc(snippet(parent))}</span></button>`;
  }
  function msgHtml(m, prev, next) {
    const sep = !prev || dayOf(prev.created_at) !== dayOf(m.created_at) ? `<div class="side-chat-day">${esc(dayLabel(dayOf(m.created_at)))}</div>` : '';
    // 2026-12-18 (like Instagram): one to three emoji alone are shown large without a bubble
    const onlyEmoji = t => { const x = String(t || '').replace(/\s+/g, ''); if (!x || x.length > 40 || /[\p{L}\p{N}\p{P}]/u.test(x.replace(/[#*0-9]\uFE0F?\u20E3/g, ''))) return false; const n = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(x)].length; return n <= 3 && /\p{Extended_Pictographic}/u.test(x); };
    if (m.kind === 'system' && !m.sender_id && String(m.body).includes('💛')) return sep + `<div class="side-chat-welcome"><p>${richText(m.body)}</p><time>${clock(m.created_at)}</time></div>`;
    if (m.kind === 'system') return sep + `<div class="side-chat-sys">${esc(m.body)} · ${clock(m.created_at)}</div>`;
    const mine = m.sender_id === S.me.id, c = S.convs.find(x => x.id === m.conversation_id);
    const first = !sameRun(prev, m) || !!sep, last = !sameRun(m, next);
    const group = !mine && c && c.kind !== 'direct';
    const showWho = group && (first || m.reply_to);
    const file = !m.deleted_at && m.attachment && m.attachment.path ? m.attachment : null;
    const body = m.deleted_at ? '<i>Устгагдсан зурвас</i>' : m.kind === 'task' ? `<b>Даалгавар</b>${esc(m.body)}` : richText(m.body);
    const gif = !m.deleted_at && m.kind === 'text' && !file ? gifOf(m.body) : null;
    const text = gif ? `<span class="side-chat-photo side-chat-gif ready"${gif.w && gif.h ? ` style="aspect-ratio:${Math.max(0.5, Math.min(2.4, gif.w / gif.h)).toFixed(3)}"` : ''}><img alt="GIF" loading="lazy" referrerpolicy="no-referrer" src="${esc(gif.url)}"></span>`
      : file && file.auto ? '' : `<p${!m.deleted_at && m.kind !== 'task' ? ` class="tx${onlyEmoji(m.body) ? ' big' : ''}"` : ''}>${body}</p>`;
    const can = canReact(m), canReply = m.id != null && !m.deleted_at, canUnsend = canReply && mine && m.kind === 'text';
    const acts = can || canReply ? `<span class="side-chat-acts">${canUnsend ? `<button type="button" class="side-chat-act side-chat-unsend" data-act="unsend" aria-label="Бүгдээс устгах" title="Бүгдээс устгах">${svg('trash')}</button>` : ''}${canReply ? `<button type="button" class="side-chat-act" data-act="reply" aria-label="Хариулах" title="Хариулах">${svg('reply')}</button>` : ''}${can ? `<button type="button" class="side-chat-act side-chat-react-btn" data-act="react" aria-label="Reaction дарах" title="Reaction" aria-haspopup="true" aria-expanded="false">${svg('smile')}</button>` : ''}</span>` : '';
    const cls = `side-chat-msg${mine ? ' mine' : ''}${m.kind === 'task' ? ' task' : ''}${group ? ' grouped' : ''}${first ? ' run-first' : ''}${last ? ' run-last' : ''}${!mine && mentionsMe(m.body) ? ' to-me' : ''}`;
    return sep + `<div class="${cls}" data-id="${m.id}"${can ? ` data-mid="${m.id}"` : ''}>${showWho ? `<span class="who">${esc(nameOf(m.sender_id))}${desk() ? ` <time>${clock(m.created_at)}</time>` : ''}</span>` : ''}${quoteHtml(m, mine)}<div class="side-chat-bubble" title="${clock(m.created_at)}">${group && last ? face(m.sender_id, ' s side-chat-face') : ''}${file ? fileHtml(file) : ''}${text}${acts}</div>${can ? reactsHtml(m) : ''}${last ? `<time>${clock(m.created_at)}${m.edited_at ? ' · засварласан' : ''}</time>` : ''}</div>`;
  }
  // originals of replies that are older than the loaded messages
  async function loadParents(cid) {
    const items = S.msgs.get(cid) || [], have = new Set(items.map(m => m.id));
    const need = [...new Set(items.map(m => m.reply_to).filter(id => id && !have.has(id) && !S.parents.has(id)))].slice(0, 100);
    if (!need.length) return;
    const { data } = await RISE.sb.from('messages').select('id,sender_id,body,kind,attachment,deleted_at').in('id', need);
    (data || []).forEach(m => S.parents.set(m.id, m));
  }
  // Emoji artwork, photos and faces arrive a moment after the text and make the list taller, so an opened conversation
  // keeps to its newest message for a short while (2026-12-18: it used to stop a little above the end); scrolling by
  // hand ends that at once.
  let stickUntil = 0;
  function stickBottom() {
    const first = !stickUntil || Date.now() > stickUntil; stickUntil = Date.now() + 2500;
    msgsBox.scrollTop = msgsBox.scrollHeight;
    if (!first) return;
    const loop = () => { if (!stickUntil || Date.now() > stickUntil) { stickUntil = 0; return; } msgsBox.scrollTop = msgsBox.scrollHeight; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(n => msgsBox.addEventListener(n, () => { stickUntil = 0; }, { passive: true }));
  function paint(cid, toBottom) {
    if (S.open !== cid) return;
    const items = S.msgs.get(cid) || [], atBottom = msgsBox.scrollHeight - msgsBox.scrollTop - msgsBox.clientHeight < 80;
    msgsBox.innerHTML = (items.length >= 60 ? '<button type="button" class="side-chat-older">Өмнөх зурвас</button>' : '')
      + (items.length ? items.map((m, i) => msgHtml(m, items[i - 1], items[i + 1]) + seenHtml(cid, items, i)).join('') : '<div class="side-chat-empty">Анхны зурвасаа бичээрэй.</div>');
    if (toBottom) stickBottom(); else if (atBottom) msgsBox.scrollTop = msgsBox.scrollHeight;
    closeReactPicker(true); faces(msgsBox); emojify(msgsBox.querySelectorAll('p.tx > .t, .side-chat-welcome p > .t, .side-chat-react .e, .side-chat-quote .q')); photos(msgsBox, toBottom || atBottom);
  }
  msgsBox.addEventListener('click', async e => {
    if (unsendClick(e) || replyClick(e) || reactClick(e)) return;
    const shown = e.target.closest('[data-file]'); if (shown) return openFile(shown.dataset.file, shown.dataset.name, shown.classList.contains('side-chat-photo'));
    if (!e.target.closest('.side-chat-older')) return;
    const cid = S.open, items = S.msgs.get(cid) || [], h = msgsBox.scrollHeight;
    try { await loadMessages(cid, items[0]?.id); await Promise.all([loadReacts(cid), loadParents(cid)]); } catch {}
    paint(cid); msgsBox.scrollTop = msgsBox.scrollHeight - h;
  });
  async function openThread(cid, quiet) {
    const c = S.convs.find(x => x.id === cid); if (!c) return;
    if (S.open !== cid) { setReply(null); clearStaged(); }
    S.open = cid; note.hidden = true;
    who.innerHTML = `${avatar(c, true)}<span class="side-chat-copy"><strong>${esc(title(c))}</strong><small>${esc(subtitle(c))}</small></span>`;
    if (c.kind === 'group') who.insertAdjacentHTML('beforeend', `<button type="button" class="side-chat-icon side-chat-gphoto" data-act="gphoto" aria-label="Бүлгийн зураг солих" title="Бүлгийн зураг солих">${svg('camera')}</button>`);
    thread.classList.toggle('is-group', c.kind === 'group');
    panel.querySelector('.side-chat-members-btn').hidden = c.kind === 'direct';
    panel.querySelector('.side-chat-more-btn').hidden = !desk() && c.kind !== 'direct' && c.kind !== 'group';
    faces(who); groupFaces(who); home.hidden = !wide; thread.hidden = false; blank.hidden = true; closeMedia();
    if (wide) drawList();
    input.value = drafts.get(cid) || ''; grow(); typed();
    msgsBox.innerHTML = '<div class="side-chat-empty">Ачаалж байна…</div>';
    try { await Promise.all([S.msgs.has(cid) ? null : loadMessages(cid), loadReads(cid)]); await Promise.all([loadReacts(cid), loadParents(cid)]); } catch (e) { msgsBox.innerHTML = '<div class="side-chat-empty">Зурвасыг ачаалж чадсангүй.</div>'; return; }
    if (S.open !== cid) return;
    paint(cid, true);
    if (c.unread) { c.unread = 0; markRead(cid); }
    drawTotal();
    if (!quiet) input.focus({ preventScroll: true });
  }
  function closeThread() { stopVoice(false); clearStaged(); if (S.open) drafts.set(S.open, input.value); setReply(null); closeMentions(); S.open = null; thread.hidden = true; home.hidden = false; blank.hidden = !wide; closeMedia(); drawList(); drawTotal(); }
  panel.addEventListener('click', e => {
    if (e.target.closest('[data-act=back]')) closeThread();
    if (e.target.closest('[data-act=new]')) newChat();
    if (e.target.closest('[data-act=wide]')) setWide(!wideWanted, true);
    if (e.target.closest('[data-act=media]')) openMedia();
    if (e.target.closest('[data-act=members]')) openMembers();
    if (e.target.closest('[data-act=chatmenu]')) openChatMenu();
    if (e.target.closest('[data-act=gphoto]')) gPicker.click();
  });
  panel.addEventListener('keydown', e => { if (e.defaultPrevented) return; const gb = panel.querySelector('.side-chat-gifs:not([hidden])'); if (e.key === 'Escape' && gb) { e.preventDefault(); gb.querySelector('[data-act=gif-close]')?.click(); return; } if (e.key === 'Escape' && reactPicker) { e.preventDefault(); closeReactPicker(); return; } if (e.key === 'Escape' && !thread.hidden && !document.querySelector('dialog[open]')) { e.preventDefault(); closeThread(); } });

  // ───────────── composer
  const drafts = new Map();
  // pasted / dropped files waiting for Send (filled further down, near the file upload)
  const staged = [];
  const tray = document.createElement('div'); tray.className = 'side-chat-staged'; tray.hidden = true; tray.setAttribute('aria-label', 'Илгээх гэж буй зураг, файл');
  form.prepend(tray);
  const grow = () => { const min = document.body.classList.contains('phone-chat-on') ? 22 : 38; input.style.height = min + 'px'; input.style.height = Math.min(120, Math.max(min, input.scrollHeight)) + 'px'; }; // phone full-screen chat: one 22px line in a 44px bar
  const typed = () => { const has = !!input.value.trim(), files = staged.length > 0; sendBtn.disabled = !has && !files; form.classList.toggle('typing', has); form.classList.toggle('has-files', files); };
  input.addEventListener('input', () => { grow(); typed(); if (S.open) drafts.set(S.open, input.value); });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!sendBtn.disabled) form.requestSubmit(); } });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const body = input.value.trim(), cid = S.open; if ((!body && !staged.length) || !cid) return;
    sendBtn.disabled = true; note.hidden = true;
    if (staged.length) {
      const files = staged.splice(0); drawStaged(); sendBtn.disabled = true;
      for (const x of files) { const ok = await sendFile(x.file); if (x.url) URL.revokeObjectURL(x.url); if (!ok || S.open !== cid) { typed(); return; } }
      if (!body) { typed(); return; }
    }
    const reply = S.replyTo?.cid === cid ? S.replyTo.id : null;
    const { data, error } = await RISE.sb.from('messages').insert({ conversation_id: cid, body, ...(reply ? { reply_to: reply } : {}) }).select().single();
    if (error) { note.textContent = /security|permission/i.test(error.message || '') ? 'Энэ ярианд бичих эрх алга.' : 'Илгээгдсэнгүй. Холболтоо шалгаад дахин оролдоно уу.'; note.hidden = false; sendBtn.disabled = false; return; }
    input.value = ''; drafts.delete(cid); grow(); typed(); setReply(null); closeMentions();
    addMessage(data, true);
  });

  function addMessage(m, mineJustSent) {
    const items = S.msgs.get(m.conversation_id);
    if (items && !items.some(x => x.id === m.id)) items.push(m);
    const c = S.convs.find(x => x.id === m.conversation_id);
    if (c) {
      c.last_message_at = m.created_at; c.last_message_preview = m.kind === 'system' ? m.body : String(m.body).slice(0, 140);
      S.convs.sort((a, b) => String(b.last_message_at).localeCompare(String(a.last_message_at)));
    }
    if (S.open === m.conversation_id) {
      paint(m.conversation_id, mineJustSent || m.sender_id === S.me.id);
      if (m.reply_to && !S.parents.has(m.reply_to) && !(items || []).some(x => x.id === m.reply_to)) loadParents(m.conversation_id).then(() => paint(m.conversation_id), () => {});
      if (m.sender_id !== S.me.id && document.visibilityState === 'visible') markRead(m.conversation_id);
    }
    if (thread.hidden || wide) drawList();
    drawTotal();
  }

  // ───────────── who has seen what (2026-12-17, like Messenger): each member's small photo sits under the last message
  // they have read (conversation_members.last_read_at, set by mark_read() when they open the chat).
  async function loadReads(cid) {
    const { data, error } = await RISE.sb.from('conversation_members').select('user_id,last_read_at').eq('conversation_id', cid);
    if (error) return;
    S.reads.set(cid, new Map((data || []).filter(r => r.user_id !== S.me.id).map(r => [r.user_id, r.last_read_at])));
  }
  const readIndex = (items, at) => { if (!at || at === '-infinity') return -1; let k = -1; for (let i = 0; i < items.length; i++) if (items[i].kind !== 'system' && String(items[i].created_at) <= String(at)) k = i; return k; };
  // 2026-12-18 (owner): only the newest message carries the seen marks, showing who has read up to it, as small round
  // photos overlapping one another; people who stopped earlier are not shown further up.
  function seenHtml(cid, items, i) {
    const reads = S.reads.get(cid), m = items[i]; if (!reads || m.kind === 'system') return '';
    let lastIdx = items.length - 1; while (lastIdx >= 0 && items[lastIdx].kind === 'system') lastIdx--;
    if (i !== lastIdx) return '';
    const who = [...reads].filter(([id, at]) => id !== m.sender_id && readIndex(items, at) >= i).map(([id]) => id);
    const c = S.convs.find(x => x.id === cid), mine = m.sender_id === S.me.id, at = desk() ? `<span>${clock(m.created_at)}</span>` : '';
    if (!who.length) return mine && c?.kind === 'direct' ? `<div class="side-chat-seen mine">${at}<span>Илгээсэн</span></div>` : '';
    const names = who.map(nameOf).join(', '), max = desk() ? 5 : 8;
    return `<div class="side-chat-seen${mine ? ' mine' : ''}" title="Харсан: ${esc(names)}" aria-label="Харсан: ${esc(names)}">${mine || c?.kind === 'direct' ? at : ''}${c?.kind === 'direct' && mine ? '<span>Харсан</span>' : ''}<span class="side-chat-heads">${who.slice(0, max).map(id => face(id, ' xs')).join('')}</span>${who.length > max ? `<span>+${who.length - max}</span>` : ''}</div>`;
  }

  // ───────────── people search (2026-12-18): typing a name in the list's search also shows colleagues one has not
  // written to yet; a tap opens (or starts) the one-to-one conversation with them.
  function peopleHtml(q, shown) {
    if (!S.me) return '';
    const talked = new Set(shown.filter(c => c.kind === 'direct').map(c => c.other_id));
    const found = [...S.people.values()].filter(p => p.id !== S.me.id && p.active && p.hidden === S.me.hidden && !talked.has(p.id)
      && (short(p.display_name) + ' ' + (titleOf(p) || '')).toLowerCase().includes(q)).slice(0, 12);
    if (!found.length) return '';
    return `<div class="side-chat-section">Хүмүүс</div>` + found.map(p => `<button type="button" role="listitem" class="side-chat-row" data-person="${p.id}">${face(p.id)}<span class="side-chat-copy"><strong>${esc(short(p.display_name))}</strong><small>${esc([titleOf(p), p.branch_id ? `Салбар ${p.branch_id}` : ''].filter(Boolean).join(' · '))}</small></span></button>`).join('');
  }
  async function chatWith(id, row) {
    row.disabled = true;
    const res = await RISE.sb.rpc('start_direct', { p_other: id });
    row.disabled = false;
    if (res.error || !res.data) { notify('Яриа эхлүүлж чадсангүй. Дахин оролдоно уу.'); return; }
    search.value = ''; await reloadConvs(); openThread(res.data);
  }

  // ───────────── group photo (2026-12-18): the camera in a group's header; the picture is cut square and made small
  const gPicker = document.createElement('input'); gPicker.type = 'file'; gPicker.accept = 'image/*'; gPicker.hidden = true; panel.append(gPicker);
  gPicker.addEventListener('change', async () => {
    const file = gPicker.files?.[0], cid = S.open; gPicker.value = '';
    if (!file || !cid || !S.me) return;
    let blob;
    try {
      const bm = await createImageBitmap(file), side = Math.min(bm.width, bm.height), size = Math.min(320, side), cv = document.createElement('canvas');
      cv.width = cv.height = size; cv.getContext('2d').drawImage(bm, (bm.width - side) / 2, (bm.height - side) / 2, side, side, 0, 0, size, size); bm.close?.();
      blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.86));
    } catch {}
    if (!blob) { note.textContent = 'Зургийг уншиж чадсангүй.'; note.hidden = false; return; }
    progress.textContent = 'Бүлгийн зургийг хадгалж байна…'; progress.hidden = false;
    const path = `${cid}/${S.me.id}/group-${Date.now().toString(36)}.jpg`;
    const up = await RISE.sb.storage.from('chat-files').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    const res = up.error ? up : await RISE.sb.rpc('set_group_photo', { p_conversation: cid, p_path: path });
    progress.hidden = true;
    if (res.error) { if (!up.error) RISE.sb.storage.from('chat-files').remove([path]).then(() => {}, () => {}); note.textContent = 'Бүлгийн зураг хадгалагдсангүй. Дахин оролдоно уу.'; note.hidden = false; return; }
    S.gphoto.set(cid, path); drawList();
    if (S.open === cid) { const av = who.querySelector('.side-chat-av'); if (av) { av.dataset.gphoto = path; delete av.dataset.shown; groupFaces(who); } }
  });

  // ───────────── wide chat (2026-12-18, owner request): on wide screens the panel doubles in width and shows the
  // conversation list on the left with the open conversation beside it; the arrows button returns to the narrow panel.
  const WIDE_MIN = matchMedia(onWork ? '(min-width: 900px)' : '(min-width: 1200px)');
  // 2026-12-19: without a saved choice the wide chat opens by itself only on screens 1600 px and wider; on a laptop it
  // took ~45% of the width and squeezed the page in the middle. The arrows button still widens it on any screen ≥1200 px.
  // 2026-12-30: in the desk look the enlarged chat lies over the page, so it is opened when wanted and never by itself.
  let wideWanted = onWork && !desk() || !desk() && (() => { try { const v = localStorage.getItem('rise-chat-wide'); return v === null ? innerWidth >= 1600 : v !== '0'; } catch { return innerWidth >= 1600; } })(), wide = false;
  function setWide(want, save) {
    wideWanted = want; if (save && !desk()) { try { localStorage.setItem('rise-chat-wide', want ? '1' : '0'); } catch {} }
    wide = want && WIDE_MIN.matches;
    document.body.classList.toggle('side-chat-wide', wide); panel.classList.toggle('wide', wide);
    const b = panel.querySelector('[data-act=wide]');
    b.hidden = onWork && !desk() || !WIDE_MIN.matches; b.setAttribute('aria-pressed', String(wide));
    b.setAttribute('aria-label', wide ? 'Чатыг жижигрүүлэх' : 'Чатыг томруулах'); b.title = wide ? 'Жижигрүүлэх' : 'Томруулах'; b.innerHTML = svg(wide ? 'narrow' : 'wide');
    home.hidden = !!S.open && !wide; blank.hidden = !wide || !!S.open;
    drawList();
  }
  WIDE_MIN.addEventListener?.('change', () => setWide(wideWanted));
  window.RISE_CHAT_WIDE = want => { if (desk() && wide !== want) setWide(want); };
  window.RISE_CHAT_WITH = (id, button) => chatWith(id, button);

  // ───────────── photos and files of a conversation (2026-12-18): the picture button in the conversation's header
  // lists everything sent there, newest first; a tap opens it like in the messages.
  const media = document.createElement('section');
  media.className = 'side-chat-media'; media.hidden = true; media.setAttribute('aria-label', 'Илгээсэн зураг, файл');
  thread.append(media);
  let mediaTab = 'photo';
  function closeMedia() { media.hidden = true; media.innerHTML = ''; }
  async function openMedia() {
    const cid = S.open; if (!cid) return;
    media.hidden = false;
    media.innerHTML = `<header><button type="button" class="side-chat-icon" data-act="media-close" aria-label="Буцах">${svg('back')}</button><strong>Зураг, файл</strong></header>
      <div class="side-chat-tabs" role="tablist"><button type="button" role="tab" data-tab="photo">Зураг</button><button type="button" role="tab" data-tab="file">Файл</button></div>
      <div class="side-chat-media-list"><div class="side-chat-empty">Ачаалж байна…</div></div>`;
    const { data, error } = await RISE.sb.from('messages').select('id,sender_id,attachment,created_at').eq('conversation_id', cid)
      .not('attachment', 'is', null).is('deleted_at', null).order('id', { ascending: false }).limit(200);
    if (S.open !== cid || media.hidden) return;
    const all = (data || []).filter(m => m.attachment?.path);
    const box = media.querySelector('.side-chat-media-list');
    const draw = () => {
      media.querySelectorAll('[data-tab]').forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === mediaTab)));
      if (error) { box.innerHTML = '<div class="side-chat-empty">Ачаалж чадсангүй.</div>'; return; }
      const shown = all.filter(m => isPhoto(m.attachment) === (mediaTab === 'photo'));
      box.className = 'side-chat-media-list ' + mediaTab;
      box.innerHTML = shown.length ? shown.map(m => {
        const f = m.attachment;
        return mediaTab === 'photo'
          ? `<button type="button" class="side-chat-photo ready-later" data-file="${esc(f.path)}" data-name="${esc(f.name)}" aria-label="Зураг томруулах · ${esc(nameOf(m.sender_id))}"><img alt="" data-path="${esc(f.path)}"></button>`
          : `<button type="button" class="side-chat-file" data-file="${esc(f.path)}" data-name="${esc(f.name)}" aria-label="Файл нээх: ${esc(f.name)}"><span class="ico">${svg('doc')}</span><span class="side-chat-copy"><strong>${esc(f.name)}</strong><small>${esc(nameOf(m.sender_id))} · ${esc(listTime(m.created_at))} · ${esc(kb(Number(f.size) || 0))}</small></span></button>`;
      }).join('') : `<div class="side-chat-empty">${mediaTab === 'photo' ? 'Энэ ярианд зураг илгээгээгүй байна.' : 'Энэ ярианд файл илгээгээгүй байна.'}</div>`;
      photos(box, false);
    };
    media.onclick = e => {
      if (e.target.closest('[data-act=media-close]')) return closeMedia();
      const tab = e.target.closest('[data-tab]'); if (tab) { mediaTab = tab.dataset.tab; return draw(); }
      const f = e.target.closest('[data-file]'); if (f) openFile(f.dataset.file, f.dataset.name, f.classList.contains('side-chat-photo'));
    };
    draw();
  }

  // ───────────── deleting a chat (2026-12-18, owner, like Messenger): a direct chat or group can be deleted for me (it comes
  // back with the next message, without the old ones); a group can be left; its creator or the general director can
  // delete it for everyone. The three channels cannot be deleted.
  const isCleared = c => { const at = S.cleared.get(c.id); return !!at && String(c.last_message_at) <= String(at); };
  async function loadCleared() {
    if (!S.me) return;
    let data, error; try { ({ data, error } = await RISE.sb.from('conversation_members').select('conversation_id,cleared_at').eq('user_id', S.me.id).not('cleared_at', 'is', null)); } catch { return; }
    if (error) return;
    S.cleared = new Map((data || []).map(r => [r.conversation_id, r.cleared_at]));
  }
  function openChatMenu() {
    const cid = S.open, c = S.convs.find(x => x.id === cid); if (!c || (!desk() && c.kind !== 'direct' && c.kind !== 'group')) return;
    const owner = c.kind === 'group' && (S.gowner.get(cid) === S.me.id || S.me.role === 'general_director');
    const opts = c.kind !== 'direct' && c.kind !== 'group' ? [] : [['clear', 'trash', 'Чатыг устгах', c.kind === 'direct' ? 'Зөвхөн танд устна. Шинэ зурвас ирвэл чат дахин гарна.' : 'Хуучин зурвасууд зөвхөн танд устна. Бүлэгт үлдэнэ.']];
    // the group's own things live here too, so its name keeps the whole head when the chat is narrow
    const go = c.kind === 'group' ? [['members', 'group', 'Гишүүд', subtitle(c)], ['media', 'media', 'Зураг, файл', 'Энэ бүлэгт илгээсэн бүх зураг, файл.'], ['gphoto', 'camera', 'Бүлгийн зураг солих', 'Шинэ зураг бүх гишүүнд харагдана.']]
      : desk() ? [...(c.kind === 'direct' ? [] : [['members', 'group', 'Гишүүд', 'Энд байгаа бүх ажилтан']]), ['media', 'media', 'Зураг, файл', 'Энд илгээсэн бүх зураг, файл']] : [];
    if (c.kind === 'group') opts.push(['leave', 'leave', 'Бүлгээс гарах', 'Бүлгийн зурвас танд ирэхээ болино. Бусад нь «гарлаа» гэж харна.']);
    if (owner) opts.push(['delete', 'trash', 'Бүлгийг бүгдэд устгах', 'Бүлэг болон бүх зурвас бүх гишүүнд устна. Буцаах боломжгүй.']);
    media.hidden = false;
    media.innerHTML = `<header><button type="button" class="side-chat-icon" data-act="media-close" aria-label="Буцах">${svg('back')}</button><strong>${esc(title(c))}</strong></header><div class="side-chat-media-list file side-chat-chatmenu">${go.map(([act, icon, label, help]) => `<button type="button" class="side-chat-row" data-act="${act}"><span class="side-chat-av s ch" aria-hidden="true">${svg(icon)}</span><span class="side-chat-copy"><strong>${label}</strong><small>${esc(help)}</small></span></button>`).join('')}${opts.map(([act, icon, label, help]) => `<button type="button" class="side-chat-row${act === 'delete' ? ' danger' : ''}" data-do="${act}"><span class="side-chat-av s ch" aria-hidden="true">${svg(icon)}</span><span class="side-chat-copy"><strong>${label}</strong><small>${help}</small></span></button>`).join('')}</div>`;
    media.onclick = async e => {
      if (e.target.closest('[data-act=media-close]')) return closeMedia();
      const b = e.target.closest('[data-do]'); if (!b || b.disabled) return;
      if (!b.classList.contains('sure')) { media.querySelectorAll('.sure').forEach(x => { x.classList.remove('sure'); x.querySelector('strong').textContent = x.dataset.label; }); b.dataset.label = b.querySelector('strong').textContent; b.classList.add('sure'); b.querySelector('strong').textContent = 'Дахин дарж баталгаажуулна уу'; return; }
      b.disabled = true;
      const act = b.dataset.do, fn = { clear: 'clear_chat', leave: 'leave_group', delete: 'delete_group' }[act];
      const { error } = await RISE.sb.rpc(fn, { p_conversation: cid });
      if (error) { b.disabled = false; notify(error.message && /[А-Яа-яӨөҮү]/.test(error.message) ? error.message : 'Амжилтгүй боллоо. Дахин оролдоно уу.'); return; }
      closeMedia();
      if (act === 'clear') { S.cleared.set(cid, new Date().toISOString()); S.msgs.delete(cid); c.unread = 0; }
      else { S.convs = S.convs.filter(x => x.id !== cid); S.msgs.delete(cid); }
      closeThread(); drawTotal();
    };
  }

  // ───────────── members (2026-12-18, owner): who is in a group or channel; tap someone to write to them directly
  async function openMembers() {
    const cid = S.open; if (!cid) return;
    media.hidden = false;
    media.innerHTML = `<header><button type="button" class="side-chat-icon" data-act="media-close" aria-label="Буцах">${svg('back')}</button><strong>Гишүүд</strong></header><div class="side-chat-media-list file side-chat-members"><div class="side-chat-empty">Ачаалж байна…</div></div>`;
    if (!S.reads.has(cid)) await loadReads(cid);
    if (S.open !== cid || media.hidden) return;
    const ids = [S.me.id, ...(S.reads.get(cid)?.keys() || [])];
    const sorted = ids.map(id => ({ id, p: person(id) })).sort((a, b) => (a.id === S.me.id ? -1 : b.id === S.me.id ? 1 : short(a.p?.display_name || '').localeCompare(short(b.p?.display_name || ''), 'mn')));
    media.querySelector('strong').textContent = `Гишүүд · ${ids.length}`;
    const box = media.querySelector('.side-chat-members');
    box.innerHTML = sorted.map(({ id, p }) => `<button type="button" class="side-chat-row"${id === S.me.id ? ' disabled' : ` data-person="${esc(id)}"`}>${face(id)}<span class="side-chat-copy"><strong>${esc(short(p?.display_name) || 'Ажилтан')}${id === S.me.id ? ' (Та)' : ''}</strong><small>${esc([titleOf(p), p?.branch_id ? `Салбар ${p.branch_id}` : ''].filter(Boolean).join(' · '))}</small></span></button>`).join('');
    faces(box);
    media.onclick = e => {
      if (e.target.closest('[data-act=media-close]')) return closeMedia();
      const r = e.target.closest('[data-person]'); if (r) { closeMedia(); chatWith(r.dataset.person, r); }
    };
  }

  // ───────────── replying (2026-12-18): «Хариулах» beside a message (or in the held-finger menu on phones) puts a quote
  // above the typing box; the reply shows the original on top and a tap there scrolls to it.
  const replyBar = document.createElement('div');
  replyBar.className = 'side-chat-replying'; replyBar.hidden = true;
  form.before(replyBar);
  function setReply(m) {
    S.replyTo = m ? { id: m.id, cid: m.conversation_id } : null;
    replyBar.hidden = !m; if (!m) { replyBar.innerHTML = ''; return; }
    replyBar.innerHTML = `<span class="side-chat-copy"><small>${svg('reply')}${m.sender_id === S.me.id ? 'Өөртөө хариулж байна' : esc(nameOf(m.sender_id)) + '-д хариулж байна'}</small><span class="q">${esc(snippet(m))}</span></span><button type="button" class="side-chat-icon" data-act="unreply" aria-label="Хариулахаа болих">${svg('close')}</button>`;
    emojify(replyBar.querySelectorAll('.q'));
    replyBar.querySelector('[data-act=unreply]').onclick = () => { setReply(null); input.focus(); };
  }
  // 2026-12-21 (owner request): unsend. The sender's trash button marks the message deleted for everyone; the first press
  // only arms it (turns red, «Дахин дарвал…»), a second press within 4 s deletes, so a slip of the finger deletes nothing.
  function unsendClick(e) {
    const el = e.target.closest('[data-act=unsend]'); if (!el) return false;
    unsend(el); return true;
  }
  async function unsend(el) {
    const row = el.closest('.side-chat-msg'), id = Number(row?.dataset.id), cid = S.open;
    const m = (S.msgs.get(cid) || []).find(x => x.id === id);
    if (!m || m.deleted_at || m.sender_id !== S.me?.id) return true;
    if (!el.classList.contains('sure')) {
      el.classList.add('sure'); el.title = 'Дахин дарвал бүгдэд устгана'; el.setAttribute('aria-label', 'Дахин дарвал бүгдэд устгана');
      if (el.closest('.side-chat-menu')) { el.querySelector('span').textContent = 'Дахин дарж устгана'; clearTimeout(el._t); return true; }
      note.textContent = 'Дахин дарвал зурвас бүх хүнд устгагдана.'; note.hidden = false;
      clearTimeout(el._t); el._t = setTimeout(() => { el.classList.remove('sure'); el.title = 'Бүгдээс устгах'; el.setAttribute('aria-label', 'Бүгдээс устгах'); note.hidden = true; }, 4000);
      return true;
    }
    clearTimeout(el._t); note.hidden = true; closeReactPicker(true);
    const { data, error } = await RISE.sb.from('messages').update({ deleted_at: new Date().toISOString(), attachment: null }).eq('id', id).eq('sender_id', S.me.id).select().single();
    if (error || !data) { note.textContent = 'Устгаж чадсангүй. Дахин оролдоно уу.'; note.hidden = false; return true; }
    const items = S.msgs.get(cid), i = items ? items.findIndex(x => x.id === id) : -1;
    if (i >= 0) items[i] = data;
    unsentPreview(data); if (S.replyTo?.id === id) setReply(null);
    paint(cid); return true;
  }
  // the conversation list shows the last message; once that one is unsent it says so instead
  function unsentPreview(m) {
    const c = S.convs.find(x => x.id === m.conversation_id);
    if (c && m.deleted_at && String(c.last_message_at) === String(m.created_at)) { c.last_message_preview = 'Устгасан зурвас'; drawList(); }
  }
  function replyClick(e) {
    const el = e.target.closest('[data-act=reply],[data-act=jump]'); if (!el) return false;
    const row = el.closest('.side-chat-msg');
    if (el.dataset.act === 'reply') {
      const id = Number(row?.dataset.id), m = (S.msgs.get(S.open) || []).find(x => x.id === id);
      closeReactPicker(true); if (m) { setReply(m); input.focus(); }
      return true;
    }
    const target = msgsBox.querySelector(`.side-chat-msg[data-id="${el.dataset.to}"]`);
    if (target) { target.scrollIntoView({ block: 'center', behavior: 'smooth' }); target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash'); }
    else { note.textContent = 'Энэ зурвас хуучин тул доор ачаалагдаагүй байна. «Өмнөх зурвас»-аар дээш гүйлгэнэ үү.'; note.hidden = false; setTimeout(() => { note.hidden = true; }, 3500); }
    return true;
  }

  // ───────────── @mentions (2026-12-18): typing @ in the box lists the conversation's people; picking one writes @Name.
  // The person named sees it marked in the chat and gets a notice even when the conversation is not open.
  const mentionBox = document.createElement('div');
  mentionBox.className = 'side-chat-mentions'; mentionBox.setAttribute('role', 'listbox'); mentionBox.setAttribute('aria-label', 'Хүн дурдах'); mentionBox.hidden = true;
  form.append(mentionBox);
  let mention = null;
  function closeMentions() { mention = null; mentionBox.hidden = true; mentionBox.innerHTML = ''; input.removeAttribute('aria-activedescendant'); }
  function findMention() {
    const pos = input.selectionStart, before = input.value.slice(0, pos), at = before.lastIndexOf('@');
    if (at < 0 || (at > 0 && !/\s/.test(before[at - 1]))) return null;
    const q = before.slice(at + 1); if (q.length > 30 || /\n/.test(q)) return null;
    return { at, q };
  }
  function drawMentions() {
    const found = S.open && findMention(); if (!found) return closeMentions();
    const reads = S.reads.get(S.open), q = found.q.toLowerCase();
    const ids = reads ? [...reads.keys()] : [];
    const list = ids.map(id => ({ id, name: short(person(id)?.display_name) })).filter(x => x.name && x.name.toLowerCase().includes(q))
      .sort((a, b) => (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name, 'mn')).slice(0, 6);
    const conv = S.convs.find(x => x.id === S.open);
    if (conv && conv.kind !== 'direct' && ids.length && ('бүгд'.startsWith(q) || 'everyone'.startsWith(q) || 'all'.startsWith(q))) list.unshift({ id: '', name: 'бүгд', all: ids.length });
    if (!list.length) return closeMentions();
    mention = { ...found, list, pick: Math.min(mention?.pick || 0, list.length - 1) };
    mentionBox.innerHTML = list.map((x, i) => `<button type="button" role="option" id="side-chat-mention-${i}" data-pick="${i}" aria-selected="${i === mention.pick}">${x.all ? `<span class="side-chat-av s ch" aria-hidden="true">${svg('group')}</span>` : face(x.id, ' s')}<span class="side-chat-copy"><strong>${esc(x.all ? '@бүгд' : x.name)}</strong><small>${x.all ? `Бүх ${x.all + 1} гишүүнийг дурдах` : esc(titleOf(person(x.id)) || '')}</small></span></button>`).join('');
    mentionBox.hidden = false; input.setAttribute('aria-activedescendant', 'side-chat-mention-' + mention.pick); faces(mentionBox);
  }
  function pickMention(i) {
    if (!mention) return; const x = mention.list[i]; if (!x) return;
    const end = input.selectionStart, text = '@' + x.name + ' ';
    input.setRangeText(text, mention.at, end, 'end'); closeMentions();
    input.dispatchEvent(new Event('input', { bubbles: true })); input.focus();
  }
  mentionBox.addEventListener('pointerdown', e => e.preventDefault());
  mentionBox.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (b) pickMention(Number(b.dataset.pick)); });
  input.addEventListener('input', drawMentions);
  input.addEventListener('click', drawMentions);
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) closeMentions(); }, 120));
  input.addEventListener('keydown', e => {
    if (!mention) { if (e.key === 'Escape' && S.replyTo) { e.preventDefault(); e.stopPropagation(); setReply(null); } return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mention.pick = (mention.pick + (e.key === 'ArrowDown' ? 1 : -1) + mention.list.length) % mention.list.length; drawMentions(); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); pickMention(mention.pick); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMentions(); }
  }, true);

  // ───────────── emoji reactions (2026-12-18, like Messenger): one emoji per person per message, changed or taken back
  // with another tap; everyone in the conversation sees them live (supabase/migrations/2026-12-18-chat-reactions-replies.sql).
  const QUICK = [['❤️', 'Зүрх'], ['👍', 'Таалагдлаа'], ['😂', 'Инээх'], ['😮', 'Гайхах'], ['😢', 'Гуниглах'], ['🙏', 'Баярлалаа']];
  const canReact = m => !S.reactsOff && m.id != null && m.kind !== 'system' && !m.deleted_at;
  async function loadReacts(cid) {
    const items = S.msgs.get(cid) || [], first = items[0]?.id; if (first == null || S.reactsOff) return;
    const { data, error } = await RISE.sb.from('message_reactions').select('message_id,user_id,emoji,created_at')
      .eq('conversation_id', cid).gte('message_id', first).order('created_at');
    if (error) { if (/message_reactions|relation|schema cache/i.test(error.message || '')) S.reactsOff = true; return; }
    items.forEach(m => S.reacts.delete(m.id));
    (data || []).forEach(r => { if (!S.reacts.has(r.message_id)) S.reacts.set(r.message_id, new Map()); S.reacts.get(r.message_id).set(r.user_id, r.emoji); });
  }
  function reactsHtml(m) {
    const all = S.reacts.get(m.id); if (!all || !all.size) return '';
    const groups = new Map();
    all.forEach((emoji, uid) => { if (!groups.has(emoji)) groups.set(emoji, []); groups.get(emoji).push(uid); });
    const mineEmoji = all.get(S.me.id);
    return `<div class="side-chat-reacts">${[...groups].map(([emoji, ids]) => {
      const names = ids.map(id => id === S.me.id ? 'Та' : nameOf(id)).join(', ');
      return `<button type="button" class="side-chat-react${emoji === mineEmoji ? ' on' : ''}" data-act="react-chip" data-emoji="${esc(emoji)}" title="${esc(names)}" aria-label="${esc(emoji + ' ' + ids.length + ': ' + names + (emoji === mineEmoji ? '. Дарж буцаана.' : ''))}"><span class="e">${esc(emoji)}</span>${ids.length > 1 ? `<span class="n">${ids.length}</span>` : ''}</button>`;
    }).join('')}</div>`;
  }
  let reactPicker = null;
  function closeReactPicker(quiet) {
    if (!reactPicker) return;
    const btn = reactPicker.closest('.side-chat-msg')?.querySelector('.side-chat-react-btn');
    reactPicker.remove(); reactPicker = null;
    if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.closest('.side-chat-msg').classList.remove('picking'); if (!quiet) btn.focus(); }
  }
  function openReactPicker(row) {
    const was = reactPicker?.closest('.side-chat-msg') === row; closeReactPicker(true); if (was) return;
    const mid = Number(row.dataset.mid), mineEmoji = S.reacts.get(mid)?.get(S.me.id), btn = row.querySelector('.side-chat-react-btn');
    const tray = document.createElement('div');
    tray.className = 'side-chat-react-picker'; tray.setAttribute('role', 'group'); tray.setAttribute('aria-label', 'Reaction сонгох');
    const mineRow = row.classList.contains('mine') && row.querySelector('[data-act=unsend]');
    tray.innerHTML = (mineRow ? `<button type="button" class="more side-chat-unsend" data-act="unsend" aria-label="Бүгдээс устгах">${svg('trash')}</button>` : '') + `<button type="button" class="more" data-act="reply" aria-label="Хариулах">${svg('reply')}</button>` + QUICK.map(([e, label]) => `<button type="button" data-act="react-pick" data-emoji="${e}" aria-label="${label}" aria-pressed="${e === mineEmoji}"><span class="e">${e}</span></button>`).join('')
      + (typeof RiseEmoji !== 'undefined' ? `<button type="button" class="more" data-act="react-more" aria-label="Өөр emoji сонгох">${svg('more')}</button>` : '');
    if (desk()) {
      const said = (S.msgs.get(S.open) || []).find(m => m.id === mid);
      tray.insertAdjacentHTML('beforeend', `<div class="side-chat-menu"><button type="button" data-act="reply">${svg('reply')}Хариулах</button>${said?.body && !gifOf(said.body) ? `<button type="button" data-act="copy">${svg('copy')}Хуулах</button>` : ''}${mineRow ? `<button type="button" class="side-chat-unsend" data-act="unsend">${svg('trash')}<span>Бүгдээс устгах</span></button>` : ''}</div>`);
      tray.querySelector('[data-act=copy]')?.addEventListener('click', e => { e.stopPropagation(); navigator.clipboard?.writeText(said.body).then(() => notify('Хуулсан'), () => {}); closeReactPicker(true); });
    }
    row.querySelector('.side-chat-bubble').append(tray);
    // below the message when there is no room above it
    if (row.getBoundingClientRect().top - msgsBox.getBoundingClientRect().top < (desk() ? 236 : 52)) tray.classList.add('below');
    if (desk() && tray.classList.contains('below')) setTimeout(() => tray.querySelector('.side-chat-menu')?.scrollIntoView({ block: 'nearest' }), 0);
    row.classList.add('picking'); btn?.setAttribute('aria-expanded', 'true');
    reactPicker = tray; emojify(tray.querySelectorAll('.e'));
    tray.querySelector('button').focus({ preventScroll: true });
  }
  async function react(mid, emoji) {
    const cid = S.open; if (!cid || !S.me) return;
    if (!S.reacts.has(mid)) S.reacts.set(mid, new Map());
    const mine = S.reacts.get(mid), before = mine.get(S.me.id), off = before === emoji;
    if (off) mine.delete(S.me.id); else mine.set(S.me.id, emoji);
    paint(cid); note.hidden = true;
    const { error } = off
      ? await RISE.sb.from('message_reactions').delete().eq('message_id', mid).eq('user_id', S.me.id)
      : await RISE.sb.from('message_reactions').upsert({ message_id: mid, user_id: S.me.id, emoji }, { onConflict: 'message_id,user_id' });
    if (!error) return;
    if (before) mine.set(S.me.id, before); else mine.delete(S.me.id);
    paint(cid); note.textContent = 'Reaction хадгалагдсангүй. Холболтоо шалгаад дахин оролдоно уу.'; note.hidden = false;
  }
  function reactClick(e) {
    const el = e.target.closest('[data-act^=react]'); if (!el) return false;
    const row = el.closest('.side-chat-msg[data-mid]'); if (!row) return true;
    const mid = Number(row.dataset.mid), act = el.dataset.act;
    if (act === 'react') openReactPicker(row);
    else if (act === 'react-pick' || act === 'react-chip') { closeReactPicker(true); react(mid, el.dataset.emoji); }
    else if (act === 'react-more') {
      closeReactPicker(true);
      RiseEmoji.chooseReaction(emoji => react(mid, emoji), () => msgsBox.querySelector(`.side-chat-msg[data-mid="${mid}"] .side-chat-react-btn`)?.focus());
    }
    return true;
  }
  document.addEventListener('pointerdown', e => { if (reactPicker && !e.target.closest('.side-chat-react-picker,.side-chat-react-btn')) closeReactPicker(true); });
  // double tap / double click on a text bubble puts ❤️ on it (or takes it back), like Instagram and Messenger (2026-12-18)
  const LOVE = '❤️';
  function burst(row) {
    const b = row.querySelector('.side-chat-bubble'); if (!b) return;
    const h = document.createElement('span'); h.className = 'side-chat-burst'; h.textContent = LOVE; h.setAttribute('aria-hidden', 'true');
    b.append(h); emojify([h]); setTimeout(() => h.remove(), 700);
  }
  function loveAt(target) {
    const row = target.closest('.side-chat-msg[data-mid]'); if (!row || !target.closest('.side-chat-bubble p.tx, .side-chat-voice')) return false;
    const mid = Number(row.dataset.mid), was = S.reacts.get(mid)?.get(S.me.id);
    closeReactPicker(true);
    react(mid, LOVE);  // repaints at once, so the burst goes on the new row
    const again = msgsBox.querySelector(`.side-chat-msg[data-mid="${mid}"]`); if (again && was !== LOVE) burst(again);
    return true;
  }
  msgsBox.addEventListener('mousedown', e => { if (e.detail > 1 && e.target.closest('.side-chat-bubble p.tx')) e.preventDefault(); });
  msgsBox.addEventListener('dblclick', e => { if (loveAt(e.target)) { e.preventDefault(); getSelection()?.removeAllRanges?.(); } });
  // phones: two taps within 300 ms (dblclick is unreliable on touch screens)
  let lastTap = { t: 0, x: 0, y: 0 };
  msgsBox.addEventListener('touchend', e => {
    const p = e.changedTouches[0], now = Date.now();
    if (now - lastTap.t < 300 && Math.hypot(p.clientX - lastTap.x, p.clientY - lastTap.y) < 30 && loveAt(e.target)) { e.preventDefault(); lastTap = { t: 0, x: 0, y: 0 }; return; }
    lastTap = { t: now, x: p.clientX, y: p.clientY };
  });
  // phones: holding a finger on a message opens the same choice
  let hold;
  msgsBox.addEventListener('touchstart', e => {
    const row = e.target.closest('.side-chat-msg[data-mid]'); if (!row || e.target.closest('button:not(.side-chat-photo)')) return;
    clearTimeout(hold); hold = setTimeout(() => { hold = null; openReactPicker(row); navigator.vibrate?.(10); }, 450);
  }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach(n => msgsBox.addEventListener(n, () => clearTimeout(hold), { passive: true }));
  msgsBox.addEventListener('contextmenu', e => { if (e.target.closest('.side-chat-msg[data-mid]') && matchMedia('(hover: none)').matches) e.preventDefault(); });
  function liveReact({ eventType, new: r, old }) {
    const row = eventType === 'DELETE' ? old : r; if (!row || row.message_id == null) return;
    if (row.user_id === S.me?.id && eventType !== 'DELETE' && S.reacts.get(row.message_id)?.get(row.user_id) === row.emoji) return;
    if (eventType === 'DELETE') S.reacts.get(row.message_id)?.delete(row.user_id);
    else { if (!S.reacts.has(row.message_id)) S.reacts.set(row.message_id, new Map()); S.reacts.get(row.message_id).set(row.user_id, row.emoji); }
    if (S.open && (S.msgs.get(S.open) || []).some(m => m.id === row.message_id)) paint(S.open);
  }

  // ───────────── photos, files and emoji (2026-12-17). Files sit in the private bucket «chat-files» under
  // <conversation>/<sender>/…; only the conversation's members may open them (supabase/schema.sql, chat_file()).
  const MAX = 25 * 1024 * 1024, signed = new Map();
  const isPhoto = f => /^image\/(jpeg|png|webp|gif)$/.test(f.type || '');
  const kb = n => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.0', '') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  function fileHtml(f) {
    if (/^audio\//.test(f.type || '')) return `<div class="side-chat-voice"><span class="ico">${svg('mic')}</span><audio controls preload="none" data-apath="${esc(f.path)}"></audio></div>`;
    if (isPhoto(f)) {
      const ratio = f.w && f.h ? ` style="aspect-ratio:${Math.max(0.5, Math.min(2.4, f.w / f.h)).toFixed(3)}"` : '';
      return `<button type="button" class="side-chat-photo" data-file="${esc(f.path)}" data-name="${esc(f.name)}" aria-label="Зураг томруулах"${ratio}><img alt="" data-path="${esc(f.path)}"></button>`;
    }
    return `<button type="button" class="side-chat-file" data-file="${esc(f.path)}" data-name="${esc(f.name)}" aria-label="Файл нээх: ${esc(f.name)}"><span class="ico">${svg('doc')}</span><span class="side-chat-copy"><strong>${esc(f.name)}</strong><small>${esc(kb(Number(f.size) || 0))}</small></span></button>`;
  }
  function link(path, name) {
    const key = path + (name ? '#dl' : ''), hit = signed.get(key);
    if (hit && hit.until > Date.now()) return Promise.resolve(hit.url);
    return RISE.sb.storage.from('chat-files').createSignedUrl(path, 3600, name ? { download: name } : undefined)
      .then(({ data, error }) => { if (error || !data?.signedUrl) return null; signed.set(key, { url: data.signedUrl, until: Date.now() + 3e6 }); return data.signedUrl; }, () => null);
  }
  function photos(root, stick) {
    root.querySelectorAll('audio[data-apath]:not([src])').forEach(async a => { const src = await link(a.dataset.apath); if (src && a.isConnected) a.src = src; });
    root.querySelectorAll('img[data-path]:not([src])').forEach(async img => {
      const src = await link(img.dataset.path); if (!src || !img.isConnected) return;
      img.onload = () => { img.parentElement.classList.add('ready'); if (stick) msgsBox.scrollTop = msgsBox.scrollHeight; };
      img.src = src;
    });
  }
  const viewer = document.createElement('dialog');
  viewer.className = 'side-chat-viewer'; viewer.setAttribute('aria-label', 'Зураг');
  viewer.innerHTML = '<img alt=""><div class="side-chat-viewer-bar"><a target="_blank" rel="noopener">Татах</a><button type="button" data-close>Хаах</button></div>';
  document.body.append(viewer);
  viewer.addEventListener('click', e => { if (e.target === viewer || e.target.closest('[data-close]')) viewer.close(); });
  async function openFile(path, name, photo) {
    const tab = photo ? null : window.open('', '_blank');
    const url = await link(path, photo ? '' : name);
    if (!url) { tab?.close(); note.textContent = 'Файлыг нээж чадсангүй. Дахин оролдоно уу.'; note.hidden = false; return; }
    if (!photo) { if (tab) tab.location.href = url; else location.href = url; return; }
    const img = viewer.querySelector('img'); img.src = url; img.alt = name || '';
    viewer.querySelector('a').href = (await link(path, name || 'zurag.jpg')) || url;
    viewer.showModal();
  }
  // big photos are made smaller (longest side 1920 px) so the shared space lasts
  async function prepare(file) {
    // GIFs go as they are so they keep moving; only their size is read for the frame
    if (file.type === 'image/gif') { try { const b = await createImageBitmap(file), w = b.width, h = b.height; b.close?.(); return { blob: file, type: file.type, w, h }; } catch { return { blob: file, type: file.type }; } }
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) return { blob: file, type: file.type || 'application/octet-stream' };
    try {
      const bitmap = await createImageBitmap(file), scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
      const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
      if (scale === 1 && file.size < 1.2 * 1048576 && !/heic|heif/.test(file.type)) { bitmap.close?.(); return { blob: file, type: file.type, w, h }; }
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      const g = canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bitmap, 0, 0, w, h); bitmap.close?.();
      const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.85));
      return blob ? { blob, type: 'image/jpeg', w, h, rename: true } : { blob: file, type: file.type };
    } catch { return { blob: file, type: file.type }; }
  }
  form.querySelector('[data-act=attach]').addEventListener('click', () => picker.click());
  form.querySelector('[data-act=gif]').addEventListener('click', () => KLIPY_KEY ? openGifs() : gifPicker.click());
  gifPicker.addEventListener('change', async () => { const f = gifPicker.files?.[0]; gifPicker.value = ''; if (f) await sendFile(f); });
  picker.addEventListener('change', async () => {
    const files = [...picker.files].slice(0, 10); picker.value = '';
    for (const f of files) if (!(await sendFile(f))) break;
  });
  // 2026-12-21 (staff request): a screenshot pasted with Ctrl+V, or files dropped on the conversation, wait above the
  // message box first (× takes one away) and go only when Send is pressed, so a wrong screenshot is never sent by accident
  const clipFiles = list => [...(list || [])].filter(f => f && f.size).map((f, i) =>
    /^image\//.test(f.type) && (!f.name || /^image\.\w+$/i.test(f.name)) ? new File([f], `zurag-${Date.now().toString(36)}${i || ''}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type }) : f);
  function drawStaged() {
    tray.hidden = !staged.length;
    tray.innerHTML = staged.map((x, i) => `<div class="side-chat-stage${x.url ? ' img' : ''}" title="${esc(x.file.name)}">${x.url ? `<img alt="" src="${x.url}">` : `<span class="ico">${svg('doc')}</span><span class="nm">${esc(x.file.name)}</span>`}<button type="button" data-unstage="${i}" aria-label="Хасах: ${esc(x.file.name)}" title="Хасах">${svg('close')}</button></div>`).join('');
    typed();
  }
  function stage(files) {
    const room = 10 - staged.length;
    if (files.length > room) { note.textContent = 'Нэг удаад 10 хүртэл зураг, файл илгээнэ.'; note.hidden = false; }
    files.slice(0, Math.max(0, room)).forEach(file => staged.push({ file, url: isPhoto(file) ? URL.createObjectURL(file) : '' }));
    drawStaged(); input.focus();
  }
  function clearStaged() { staged.splice(0).forEach(x => x.url && URL.revokeObjectURL(x.url)); drawStaged(); }
  tray.addEventListener('click', e => {
    const b = e.target.closest('[data-unstage]'); if (!b) return;
    const [x] = staged.splice(+b.dataset.unstage, 1); if (x?.url) URL.revokeObjectURL(x.url);
    drawStaged(); input.focus();
  });
  input.addEventListener('paste', e => {
    const files = clipFiles(e.clipboardData?.files);
    if (!files.length || !S.open) return;
    e.preventDefault(); stage(files);
  });
  thread.addEventListener('dragover', e => { if (S.open && [...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  thread.addEventListener('drop', e => {
    const files = clipFiles(e.dataTransfer?.files);
    if (!files.length || !S.open) return;
    e.preventDefault(); stage(files);
  });
  async function sendFile(file, extra) {
    const cid = S.open; if (!cid || !S.me) return false;
    note.hidden = true;
    if (file.size > MAX) { note.textContent = `«${file.name}» 25 MB-аас том байна.`; note.hidden = false; return true; }
    progress.textContent = `Илгээж байна: ${file.name}`; progress.hidden = false;
    const ready = await prepare(file);
    const ext = (ready.rename ? 'jpg' : (/\.([a-z0-9]{1,8})$/i.exec(file.name)?.[1] || 'bin')).toLowerCase();
    const name = ready.rename ? file.name.replace(/\.[^.]+$/, '') + '.jpg' : file.name;
    const path = `${cid}/${S.me.id}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const up = await RISE.sb.storage.from('chat-files').upload(path, ready.blob, { contentType: ready.type, upsert: false });
    if (up.error) {
      progress.hidden = true;
      note.textContent = /row-level|security|policy|403/i.test(up.error.message || '') ? 'Чатын файлын зай дүүрсэн эсвэл энэ ярианд илгээх эрх алга.' : 'Файл илгээгдсэнгүй. Холболтоо шалгаад дахин оролдоно уу.';
      note.hidden = false; return false;
    }
    const photo = isPhoto({ type: ready.type });
    const attachment = { path, name, size: ready.blob.size, type: ready.type, auto: true, ...(photo && ready.w ? { w: ready.w, h: ready.h } : {}) };
    const reply = S.replyTo?.cid === cid ? S.replyTo.id : null;
    const voice = /^audio\//.test(ready.type);
    if (voice && extra?.sec) attachment.sec = extra.sec;
    const { data, error } = await RISE.sb.from('messages').insert({ conversation_id: cid, body: photo ? (/gif$/.test(ready.type) ? '🎞️ GIF' : '📷 Зураг') : voice ? '🎤 Дуут зурвас' : '📎 ' + name.slice(0, 200), attachment, ...(reply ? { reply_to: reply } : {}) }).select().single();
    progress.hidden = true;
    if (error) { RISE.sb.storage.from('chat-files').remove([path]).then(() => {}, () => {}); note.textContent = 'Илгээгдсэнгүй. Дахин оролдоно уу.'; note.hidden = false; return false; }
    if (reply) setReply(null);
    addMessage(data, true); return true;
  }
  // ───────────── GIF search (2026-12-18, owner request: «like Messenger / Instagram DMs»). KLIPY's free GIF library
  // (Tenor closed its API in 2026): trending first, a search box, and a tap sends the GIF. The key below is KLIPY's app
  // key for this site; KLIPY keys are meant to be used from the page. Without a key the button picks a GIF file instead.
  const KLIPY_KEY = 'k4dIrtspOkrXuJ0VnipWDW9XJKMFjw2fmiuIUH0OBRoSt43slpwT8UWg8EIQCpN2';  // test key (100 searches an hour) from partner.klipy.com, platform «THE RISE staff chat»
  const gifBox = document.createElement('section');
  gifBox.className = 'side-chat-gifs'; gifBox.hidden = true; gifBox.setAttribute('role', 'dialog'); gifBox.setAttribute('aria-label', 'GIF хайх');
  gifBox.innerHTML = `<header><input type="search" placeholder="GIF хайх…" aria-label="GIF хайх" maxlength="60"><button type="button" class="side-chat-icon" data-act="gif-close" aria-label="Хаах">${svg('close')}</button></header>
    <div class="side-chat-gif-grid" role="list"></div><footer><button type="button" data-act="gif-file">Компьютерээс GIF сонгох</button><span>Powered by KLIPY</span></footer>`;
  form.append(gifBox);
  const gifGrid = gifBox.querySelector('.side-chat-gif-grid'), gifSearch = gifBox.querySelector('input');
  let gifState = { q: '', page: 0, more: true, busy: false, token: 0 };
  const customer = () => { let h = 7; for (const ch of String(S.me?.id || 'x')) h = (h * 33 + ch.charCodeAt(0)) >>> 0; return 'rise-' + h.toString(36); };
  async function gifPage(reset) {
    if (reset) { gifState = { q: gifSearch.value.trim(), page: 0, more: true, busy: false, token: gifState.token + 1 }; gifGrid.innerHTML = '<div class="side-chat-empty">Ачаалж байна…</div>'; }
    if (gifState.busy || !gifState.more) return;
    gifState.busy = true; const token = gifState.token, page = gifState.page + 1;
    const params = new URLSearchParams({ page, per_page: 24, customer_id: customer(), locale: 'mn', content_filter: 'medium', format_filter: 'webp,gif' });
    if (gifState.q) params.set('q', gifState.q);
    let items = [], ok = true;
    try {
      const r = await fetch(`https://api.klipy.com/api/v1/${encodeURIComponent(KLIPY_KEY)}/gifs/${gifState.q ? 'search' : 'trending'}?${params}`);
      const j = await r.json(); ok = r.ok && j.result !== false; items = j?.data?.data || []; gifState.more = !!j?.data?.has_next;
    } catch { ok = false; }
    if (token !== gifState.token) return;
    gifState.busy = false; gifState.page = page;
    if (reset || page === 1) gifGrid.innerHTML = '';
    if (!ok) { gifGrid.innerHTML = '<div class="side-chat-empty">GIF ачаалж чадсангүй. Түр хүлээгээд дахин оролдоно уу.</div>'; gifState.more = false; return; }
    if (!items.length && page === 1) { gifGrid.innerHTML = '<div class="side-chat-empty">GIF олдсонгүй.</div>'; return; }
    gifGrid.insertAdjacentHTML('beforeend', items.map(g => {
      const show = g.file?.sm?.webp || g.file?.sm?.gif, send = g.file?.md?.webp || g.file?.md?.gif || g.file?.hd?.webp || g.file?.hd?.gif;
      if (!show?.url || !send?.url || !/^https:\/\/static\.klipy\.com\//.test(send.url)) return '';
      return `<button type="button" role="listitem" class="side-chat-gif-item" data-send="${esc(send.url)}" data-w="${send.width || 0}" data-h="${send.height || 0}" aria-label="${esc(g.title || 'GIF')}" style="aspect-ratio:${(show.width || 1) / (show.height || 1)}"><img alt="" loading="lazy" referrerpolicy="no-referrer" src="${esc(show.url)}"></button>`;
    }).join(''));
  }
  function openGifs() { if (!S.open) return; gifBox.hidden = false; gifSearch.value = ''; gifSearch.focus(); gifPage(true); }
  function closeGifs() { gifBox.hidden = true; gifGrid.innerHTML = ''; gifState.token++; }
  let gifTimer;
  gifSearch.addEventListener('input', () => { clearTimeout(gifTimer); gifTimer = setTimeout(() => gifPage(true), 400); });
  gifSearch.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(gifTimer); gifPage(true); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeGifs(); input.focus(); } });
  gifGrid.addEventListener('scroll', () => { if (gifGrid.scrollTop + gifGrid.clientHeight > gifGrid.scrollHeight - 200) gifPage(); });
  gifBox.addEventListener('click', async e => {
    if (e.target.closest('[data-act=gif-close]')) { closeGifs(); return input.focus(); }
    if (e.target.closest('[data-act=gif-file]')) { closeGifs(); return gifPicker.click(); }
    const g = e.target.closest('[data-send]'); if (!g) return;
    const cid = S.open; if (!cid) return;
    closeGifs();
    const reply = S.replyTo?.cid === cid ? S.replyTo.id : null;
    const body = `🎞️ GIF ${g.dataset.send}${+g.dataset.w && +g.dataset.h ? `#${g.dataset.w}x${g.dataset.h}` : ''}`;
    const { data, error } = await RISE.sb.from('messages').insert({ conversation_id: cid, body, ...(reply ? { reply_to: reply } : {}) }).select().single();
    if (error) { note.textContent = 'GIF илгээгдсэнгүй. Дахин оролдоно уу.'; note.hidden = false; return; }
    if (reply) setReply(null);
    addMessage(data, true);
  });
  document.addEventListener('pointerdown', e => { if (!gifBox.hidden && !e.target.closest('.side-chat-gifs,[data-act=gif]')) closeGifs(); });

  // ───────────── voice messages (2026-12-18): the microphone records up to two minutes; × throws it away, the arrow
  // sends it as a file of the conversation (bucket chat-files), played back right in the chat.
  const recBar = form.querySelector('.side-chat-rec'), recTime = recBar.querySelector('.side-chat-rec-time'), pill = form.querySelector('.side-chat-pill');
  let rec = null;
  async function startVoice() {
    if (rec || !S.open) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { note.textContent = 'Энэ хөтөч дуу бичихийг дэмжихгүй байна.'; note.hidden = false; return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { note.textContent = 'Микрофон ашиглах зөвшөөрөл өгөөгүй байна. Хөтчийн тохиргооноос зөвшөөрнө үү.'; note.hidden = false; return; }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks = [];
    rec = { r, stream, chunks, start: Date.now(), send: false, cid: S.open };
    r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    r.onstop = async () => {
      const done = rec; rec = null; stream.getTracks().forEach(t => t.stop()); clearInterval(done.tick);
      recBar.hidden = true; pill.hidden = false;
      if (!done.send || !chunks.length || S.open !== done.cid) return;
      const mime = (r.mimeType || 'audio/webm').split(';')[0], ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      await sendFile(new File([new Blob(chunks, { type: mime })], `duu-${Date.now().toString(36)}.${ext}`, { type: mime }), { sec: Math.max(1, Math.round((Date.now() - done.start) / 1000)) });
    };
    r.start(); note.hidden = true; pill.hidden = true; recBar.hidden = false; recTime.textContent = '0:00';
    rec.tick = setInterval(() => {
      const sec = Math.floor((Date.now() - rec.start) / 1000); recTime.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      if (sec >= 120) stopVoice(true);
    }, 250);
    recBar.querySelector('[data-act=rec-send]').focus();
  }
  function stopVoice(send) { if (!rec) return; rec.send = send; if (rec.r.state !== 'inactive') rec.r.stop(); }
  form.addEventListener('click', e => {
    if (e.target.closest('[data-act=voice]')) startVoice();
    if (e.target.closest('[data-act=rec-cancel]')) stopVoice(false);
    if (e.target.closest('[data-act=rec-send]')) stopVoice(true);
  });

  // Apple artwork for emoji in messages (manager-chat-emoji.js); the typing box keeps the device's own emoji
  const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
  function emojify(nodes) { if (typeof RiseEmoji === 'undefined') return; nodes.forEach(n => { if (!n.querySelector('.apple-emoji') && EMOJI.test(n.textContent)) RiseEmoji.render(n); }); }
  if (typeof window.loadLocal !== 'function') window.loadLocal = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  if (typeof window.saveLocal !== 'function') window.saveLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  if (typeof RiseEmoji !== 'undefined') RiseEmoji.attach(tools, input);
  window.addEventListener('rise-avatar-change', e => { const p = person(e.detail.id); if (p) { p.avatar_url = e.detail.path; faces(panel); } });

  // ───────────── live updates
  let live = false, joined = false;
  function subscribe() {
    if (live || !RISE.sb.channel) return; live = true;
    RISE.sb.channel('side-chat')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: m }) => {
        const c = S.convs.find(x => x.id === m.conversation_id);
        if (!c) return reloadConvs();
        const seen = S.open === m.conversation_id && document.visibilityState === 'visible';
        if (!seen && m.sender_id !== S.me.id) c.unread = (Number(c.unread) || 0) + 1;
        if (m.sender_id !== S.me.id && m.kind === 'text' && mentionsMe(m.body)) notify(`${nameOf(m.sender_id)} ${ALL_RE.test(m.body) ? 'бүгдийг' : 'таныг'} дурдлаа: ${plain(m.body).slice(0, 70)}`);
        else if (!seen && m.sender_id !== S.me.id && m.kind !== 'system') notify(`${title(c) === nameOf(m.sender_id) ? '' : title(c) + ' · '}${nameOf(m.sender_id)}: ${plain(m.body).slice(0, 70)}`);
        addMessage(m);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, ({ new: m }) => {
        if (m.deleted_at) unsentPreview(m);
        const items = S.msgs.get(m.conversation_id); if (!items) return;
        const i = items.findIndex(x => x.id === m.id); if (i >= 0) { items[i] = m; paint(m.conversation_id); }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, liveReact)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations' }, ({ new: c }) => {
        if (!c?.id || !S.convs.some(x => x.id === c.id) || (S.gphoto.get(c.id) || null) === (c.photo || null)) return;
        if (c.photo) S.gphoto.set(c.id, c.photo); else S.gphoto.delete(c.id);
        drawList(); if (S.open === c.id) { const av = who.querySelector('.side-chat-av'); if (av && c.photo) { av.dataset.gphoto = c.photo; delete av.dataset.shown; groupFaces(who); } }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversation_members', filter: `user_id=eq.${S.me.id}` }, reloadConvs)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'conversations' }, ({ old: c }) => { if (c?.id && S.convs.some(x => x.id === c.id)) reloadConvs(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_members' }, ({ new: r }) => {
        const reads = S.reads.get(r.conversation_id); if (!reads || r.user_id === S.me.id) return;
        reads.set(r.user_id, r.last_read_at); if (S.open === r.conversation_id) paint(r.conversation_id);
      })
      .subscribe(state => { if (state === 'SUBSCRIBED' && joined) catchUp(); if (state === 'SUBSCRIBED') joined = true; });
    // also without a live line: a quiet look every 30 seconds while the page is in front
    setInterval(() => { if (document.visibilityState === 'visible') catchUp(); }, 30000);
    addEventListener('online', catchUp);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') return; catchUp(); if (S.open) { const c = S.convs.find(x => x.id === S.open); if (c) { c.unread = 0; markRead(S.open); drawTotal(); } } });

  // ───────────── new conversation: one person → direct chat, two or more → a named group
  const dialog = document.createElement('dialog');
  dialog.className = 'side-chat-dialog'; dialog.setAttribute('aria-labelledby', 'side-chat-new-title');
  document.body.append(dialog);
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  function newChat() {
    if (!S.me) return;
    const people = [...S.people.values()].filter(p => p.id !== S.me.id && p.active && p.hidden === S.me.hidden)
      .sort((a, b) => (a.branch_id || 0) - (b.branch_id || 0) || b.level - a.level || String(a.display_name).localeCompare(String(b.display_name), 'mn'));
    const picked = new Set();
    dialog.innerHTML = `<button class="dialog-close" type="button" aria-label="Хаах">×</button><h2 id="side-chat-new-title">Шинэ яриа</h2>
      <p class="crm-dialog-meta">Нэг хүн сонговол хувийн яриа, олныг сонговол бүлэг үүснэ.</p>
      <form novalidate><label class="side-chat-search">${svg('search')}<input type="search" placeholder="Нэр, албан тушаалаар хайх" aria-label="Хүн хайх"></label>
      <div class="side-chat-people" role="group" aria-label="Хүмүүс"></div>
      <label class="side-chat-title" hidden>Бүлгийн нэр<input name="group" maxlength="80" placeholder="Бүлгийн нэр"></label>
      <p class="crm-error" role="alert" hidden></p>
      <button type="submit" class="save-button" disabled>Эхлүүлэх</button></form>`;
    const f = dialog.querySelector('form'), q = f.querySelector('input[type=search]'), box = f.querySelector('.side-chat-people'), go = f.querySelector('.save-button'), err = f.querySelector('.crm-error'), titleWrap = f.querySelector('.side-chat-title');
    const role = p => [titleOf(p), p.branch_id ? `Салбар ${p.branch_id}` : ''].filter(Boolean).join(' · ');
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      box.innerHTML = people.filter(p => !s || (p.display_name + ' ' + role(p)).toLowerCase().includes(s)).map(p => `<label class="side-chat-person"><input type="checkbox" value="${p.id}" ${picked.has(p.id) ? 'checked' : ''}>${face(p.id, ' s')}<span class="side-chat-copy"><strong>${esc(short(p.display_name))}</strong><small>${esc(role(p))}</small></span></label>`).join('') || '<div class="side-chat-empty">Олдсонгүй</div>';
      faces(box);
    };
    box.addEventListener('change', e => { const i = e.target; if (!i.matches('input[type=checkbox]')) return; i.checked ? picked.add(i.value) : picked.delete(i.value); titleWrap.hidden = picked.size < 2; go.disabled = !picked.size; go.textContent = picked.size > 1 ? 'Бүлэг үүсгэх' : 'Эхлүүлэх'; });
    q.addEventListener('input', draw); draw();
    dialog.querySelector('.dialog-close').onclick = () => dialog.close();
    f.onsubmit = async e => {
      e.preventDefault(); err.hidden = true;
      const ids = [...picked], group = f.elements.group; if (!ids.length) return;
      if (ids.length > 1 && !group.value.trim()) { err.textContent = 'Бүлгийн нэр оруулна уу.'; err.hidden = false; group.focus(); return; }
      go.disabled = true;
      const res = ids.length === 1 ? await RISE.sb.rpc('start_direct', { p_other: ids[0] }) : await RISE.sb.rpc('create_group', { p_title: group.value.trim(), p_members: ids });
      go.disabled = false;
      if (res.error) { err.textContent = res.error.message || 'Яриа эхлүүлж чадсангүй.'; err.hidden = false; return; }
      dialog.close(); await reloadConvs(); openThread(res.data);
    };
    dialog.showModal(); q.focus();
  }

  // ───────────── older entry points (menu, notifications) now open this panel
  function focusPanel() { panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); (thread.hidden ? search : input).focus({ preventScroll: true }); }
  if (typeof workspaceSelect === 'function') {
    const previous = workspaceSelect;
    workspaceSelect = function (key) { if (key === 'chat') return focusPanel(); return previous.apply(this, arguments); };
    if (typeof selectHub !== 'undefined') selectHub = workspaceSelect;
  }
  document.addEventListener('click', e => {
    const entry = e.target.closest('[data-hub=chat]');
    if (entry && !panel.contains(entry)) { e.preventDefault(); e.stopImmediatePropagation(); focusPanel(); }
  }, true);

  setWide(wideWanted);
  load();
  window.RiseSideChat = { current: () => S.open, open: cid => { if (!cid) return; const go = () => S.convs.some(c => c.id === cid) ? openThread(cid) : reloadConvs().then(() => openThread(cid)); S.me ? go() : setTimeout(() => window.RiseSideChat.open(cid), 400); } };
})();
