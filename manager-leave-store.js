// Leave requests (Чөлөөний хүсэлт) live on the server (supabase/schema.sql: public.leave_requests with request_leave()
// and decide_leave()), so a request sent from any device reaches the right director and every decision survives a
// reload. This file keeps only the copy the server returned and writes nothing to the browser, so a signed-out page
// cannot send a request. The server checks every rule again: everyone except the general director may ask; a branch
// director decides the lower ranks of their own branch, the general director everyone below them; a rejection needs
// a reason. Requests that older versions saved only in a browser (rise-leave-requests-v1) are not sent anywhere.
(() => {
  const short = name => String(name || '').replace(/^Салбар\s*\d+\s*·\s*/, '').trim();
  const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const span = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000) + 1;
  const fire = () => window.dispatchEvent(new Event('rise-leave-change'));
  const OFFLINE = 'Сервертэй холбогдож чадсангүй. Интернэт холболтоо шалгаад дахин оролдоно уу.';
  const SIGNED_OUT = 'Нэвтрэх хугацаа дууссан. Дахин нэвтэрсний дараа хүсэлт илгээнэ үү.';
  const fail = error => Error(window.RISE?.message ? window.RISE.message(error) : String(error?.message || error));
  // state: idle (not loaded yet) · loading · ready · session (not signed in) · offline (server not reached)
  const S = { state: 'idle', me: null, people: new Map(), rows: [], running: null, queued: null, live: false, timer: 0 };

  // The person the page shows. The teacher page's other, browser-only features still key their data by it.
  const identity = () => ({ name: document.querySelector('#manager-name')?.textContent?.trim() || document.querySelector('#teacher-name')?.textContent?.trim() || 'Ажилтан', level: Number(window.RISE_CONFIG?.staffLevel ?? 1), branch: window.RISE_CONFIG?.staffBranch || 'Салбар 1' });

  // A server row in the shape the views use.
  function record(row) {
    const who = S.people.get(row.user_id), by = row.decided_by ? S.people.get(row.decided_by) : null;
    return {
      id: row.id, userId: row.user_id, name: short(who?.display_name) || 'Ажилтан', level: who?.level ?? 0,
      branchId: who?.branch_id ?? null, branch: who?.branch_id ? 'Салбар ' + who.branch_id : '',
      start: row.start_day, end: row.end_day, days: span(row.start_day, row.end_day), reason: row.reason,
      status: row.status, note: row.note || '', createdAt: row.created_at, decidedAt: row.decided_at || null,
      decidedBy: by ? short(by.display_name) : ''
    };
  }
  // Mirrors private.can_review_leave(): never one's own; a branch director the lower ranks of their branch; the
  // general director everyone below them.
  function permitted(r) {
    const me = S.me;
    return !!(me && r && r.userId !== me.id && me.level >= 3 && r.level < me.level
      && (me.level >= 4 || (r.branchId != null && r.branchId === me.branch_id)));
  }
  function put(row) { const i = S.rows.findIndex(x => x.id === row.id); if (i < 0) S.rows.unshift(row); else S.rows[i] = row; }

  async function fetchAll() {
    const R = window.RISE;
    // rise-sb.js loads after this file; until the page has finished loading, wait for it instead of giving up
    if (!R?.sb) { if (document.readyState === 'complete' && S.state !== 'ready') S.state = 'offline'; return; }
    if (S.state !== 'ready') S.state = 'loading';
    try {
      const me = await R.profile();
      if (!me) { S.me = null; S.rows = []; S.state = 'session'; return; }
      const [people, rows] = await Promise.all([
        R.sb.from('profiles').select('id,display_name,role,level,branch_id'),
        R.sb.from('leave_requests').select('*').order('created_at', { ascending: false }).limit(500)
      ]);
      if (rows.error) throw rows.error;
      if (people.error) throw people.error;
      S.me = me; S.people = new Map((people.data || []).map(p => [p.id, p])); S.people.set(me.id, me);
      S.rows = rows.data || []; S.state = 'ready';
      subscribe();
    } catch (error) { console.error(error); if (S.state !== 'ready') S.state = 'offline'; }
  }
  // One load at a time. A load asked for while one runs starts right after it and resolves with the newer data, so a
  // caller never gets an answer that began before it asked.
  function load() {
    if (S.running) return S.queued || (S.queued = S.running.then(() => { S.queued = null; return load(); }));
    S.running = fetchAll().finally(() => { S.running = null; fire(); });
    return S.running;
  }
  // New requests and decisions made on other devices arrive here (the table is in the realtime publication).
  function subscribe() {
    const sb = window.RISE?.sb;
    if (S.live || !sb?.channel) return; S.live = true;
    sb.channel('leave-requests').on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, () => {
      clearTimeout(S.timer); S.timer = setTimeout(load, 250);
    }).subscribe();
  }

  async function submit(data) {
    const start = String(data?.start || ''), end = String(data?.end || ''), reason = String(data?.reason || '').trim(), R = window.RISE;
    if (!isDay(start) || !isDay(end) || end < start || !reason) throw Error('Огноо, шалтгаанаа шалгана уу.');
    if (!R?.sb) throw Error(OFFLINE);
    if (S.state !== 'ready') await load();
    if (!S.me) throw Error(S.state === 'session' ? SIGNED_OUT : OFFLINE);
    if (S.me.level >= 4) throw Error('Ерөнхий захирал чөлөөний хүсэлт илгээхгүй.');
    const { data: row, error } = await R.sb.rpc('request_leave', { p_start: start, p_end: end, p_reason: reason });
    if (error || !row?.id) throw fail(error || 'Хүсэлтийг илгээж чадсангүй.');
    put(row); fire(); load();
    return record(row);
  }
  async function decide(id, status, note) {
    const text = String(note || '').trim(), row = S.rows.find(x => x.id === id), R = window.RISE;
    if (!['approved', 'rejected'].includes(status)) throw Error('Шийдвэр буруу байна.');
    if (status === 'rejected' && !text) throw Error('Татгалзсан шалтгаанаа бичнэ үү.');
    if (!row || row.status !== 'pending' || !permitted(record(row))) throw Error('Энэ хүсэлтийг шийдвэрлэх боломжгүй.');
    if (!R?.sb) throw Error(OFFLINE);
    const { data, error } = await R.sb.rpc('decide_leave', { p_id: id, p_status: status, p_note: text || null });
    if (error || !data?.id) throw fail(error || 'Шийдвэрийг хадгалж чадсангүй.');
    put(data); fire(); load();
    return record(data);
  }

  window.RISE_LEAVES = {
    identity, permitted, submit, decide,
    refresh: load,
    status: () => S.state,
    read: () => S.rows.map(record),                                   // newest first: own requests and those to decide
    mine: () => S.me ? S.rows.filter(r => r.user_id === S.me.id).map(record) : []
  };
  const boot = () => { if (S.state === 'idle') load(); };
  document.addEventListener('DOMContentLoaded', boot);
  window.addEventListener('load', boot);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.state !== 'idle') load(); });
})();
