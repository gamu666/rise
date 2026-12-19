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
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/staff.html', self.location.origin).href;
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const same = open.find(c => new URL(c.url).origin === self.location.origin);
    if (same) { await same.focus(); return; }
    await self.clients.openWindow(url);
  })());
});
