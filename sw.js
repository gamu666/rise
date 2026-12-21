// THE RISE service worker (2026-12-19): shows chat and task notifications sent by the Edge Function push-send and
// opens the site when one is tapped. It caches nothing, so every page always comes fresh from the server.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let n = {};
  try { n = e.data ? e.data.json() : {}; } catch { n = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(n.title || 'THE RISE', {
    body: n.body || '', tag: n.tag || undefined, renotify: !!n.tag, icon: '/assets/app/icon-192.png', badge: '/assets/app/icon-192.png',
    data: { url: n.url || '/staff.html' }
  }));
});
// 2026-12-21: a click used to focus whatever usult.mn window came first — the sign-in page, the public site or a frame —
// and the owner saw an empty grey screen. Now it goes to an open staff dashboard (and opens the part the notification is
// about there), or opens a new window that signs in and then opens that part.
const DASH = /\/(manager|senior-manager|branch-director|general-director|teacher|work)\.html$/;
const partOf = tag => /^pay-/.test(tag) ? 'pay' : /^leave-/.test(tag) ? 'leave' : /^absent-/.test(tag) ? 'attendance'
  : /^balance-/.test(tag) ? 'students' : /^task-/.test(tag) ? 'tasks' : '';
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const part = partOf(e.notification.tag || '');
  const url = new URL((e.notification.data && e.notification.data.url) || '/staff.html', self.location.origin);
  if (part) url.hash = 'open=' + part;
  e.waitUntil((async () => {
    const wins = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .filter(c => c.frameType !== 'nested' && new URL(c.url).origin === self.location.origin && DASH.test(new URL(c.url).pathname));
    const dash = wins.find(c => c.focused) || wins.find(c => c.visibilityState === 'visible') || wins[0];
    if (dash) {
      try { await dash.focus(); dash.postMessage({ type: 'rise-open', part }); return; } catch { /* closed meanwhile: open a new one */ }
    }
    await self.clients.openWindow(url.href);
  })());
});
