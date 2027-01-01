// The staff home page on a phone: the same blocks as on a computer (desk-home.js draws them, app-dk.css sets them one under another):
// what to do first, shortcuts, one's place and next star, recent income, this month, tasks. This file keeps the place for them, the
// pill with today's check-in and the sheet behind the plus. employee-phone.js puts it on the screen. Nothing runs on a wide screen.
(() => {
  const A = window.RISE_APP; if (!A) return;
  const el = document.createElement('section'); el.id = 'app-home'; el.hidden = true; el.setAttribute('aria-label', 'Нүүр');
  const ubDay = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }).format(d);
  const hm = iso => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ulaanbaatar', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

  let me = null, clock = null, loading = 0;
  async function load() {
    if (!A.on() || !window.RISE?.sb || Date.now() - loading < 1500) return; loading = Date.now();
    try {
      me = me || await RISE.profile(); if (!me) return;
      const { data, error } = await RISE.sb.from('attendance').select('check_in,check_out').eq('user_id', me.id).eq('day', ubDay()).maybeSingle();
      clock = error ? null : data || {};
    } catch { /* offline: the page shows what is already loaded */ }
    window.RISE_PHONE?.draw(); draw();
  }
  // The pill in the top bar: came at, left at, or not checked in yet.
  const pill = () => clock?.check_out ? { state: 'out', text: 'Тарсан ' + hm(clock.check_out) } : clock?.check_in ? { state: 'in', text: 'Ирсэн ' + hm(clock.check_in) } : { state: 'none', text: 'Ирц' };

  const draw = () => { if (A.on() && !el.hidden) window.RISE_DK_HOME?.draw(); };

  // The same actions as the cards of the wide home page, plus a new task.
  const ACTION = [[/бүртгэл үүсгэх/i, 'user-plus'], [/залгах/i, 0], [/даалгах/i, 'clipboard-text'], [/ажилтан/i, 'identification-card'], [/удирдлага/i, 'gear'], [/хичээл/i, 'video-camera'], [/даалгавар/i, 'clipboard-text'], [/хуваарь/i, 'calendar-plus']];
  function add() {
    const items = [{ icon: 'list-checks', label: 'Ажил төлөвлөх', sub: 'Өөрийн хийх ажил, хугацаа', run: () => window.RISE_PLAN?.add() }];
    document.querySelectorAll('.home-quick-actions .home-registration-card').forEach(b => {
      const label = b.querySelector('strong')?.textContent.trim() || '', i = ACTION.find(a => a[0].test(label))?.[1]; if (i === 0 || b.hidden) return;
      items.push({ icon: i || 'plus', label, sub: b.querySelector('.home-registration-description')?.textContent.trim() || '', run: () => b.click() });
    });
    A.sheet('Шинээр нэмэх', items);
  }
  // what is pressed here opens another page: it starts from its top
  el.addEventListener('click', e => { if (e.target.closest('[data-go],[data-act],[data-lead],[data-course],[data-roll],[data-check],[data-ask]')) scrollTo(0, 0); });

  window.RISE_APP_HOME = { el, draw, load, pill, add };
  let queued = 0; const later = () => { if (!queued) queued = setTimeout(() => { queued = 0; draw(); }, 60); };
  ['rise-data-change', 'rise-calls-change', 'rise-planner-change', 'rise-teacher-render'].forEach(n => addEventListener(n, later));
  addEventListener('rise-app-change', () => { load(); later(); });
  const start = () => setTimeout(load, 300); if (document.readyState === 'complete') start(); else addEventListener('load', start, { once: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
})();
