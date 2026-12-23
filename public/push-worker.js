async function handleAttendancePush(event) {
  const receivedAt = Date.now();
  let result = 'invalid';
  try {
    const payload = event.data?.json();
    if (!payload?.title || !payload?.body) return;
    const options = {body:payload.body, data:{attendanceNotice:true}};
    result = 'failed';
    try {
      await self.registration.showNotification(payload.title,{
        ...options, icon:new URL('pwa-192x192.png', self.registration.scope).href
      });
    } catch (error) {
      if (error.name === 'NotAllowedError') throw error;
      await self.registration.showNotification(payload.title,options);
    }
    result = 'accepted';
  } finally {
    // Diagnostic metadata only. Never retain notification content or delivery keys.
    try {
      const cache = await caches.open('bujeon-push-diagnostics-v1');
      const key = new URL('last-push',self.registration.scope).href;
      await cache.put(key,new Response(JSON.stringify({receivedAt,result})));
    } catch {
      // Storage restrictions must not prevent showing a notification.
    }
  }
}

self.addEventListener('push', event => {
  event.waitUntil(handleAttendancePush(event));
});

self.addEventListener('notificationclick', event => {
  if (!event.notification.data?.attendanceNotice) return;
  event.notification.close();
  const url = new URL('teacher/attendance', self.registration.scope).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window' });
    const existing = windows.find(client => client.url.startsWith(self.registration.scope));
    if (existing) {
      const navigated = await existing.navigate(url);
      if (navigated) return navigated.focus();
    }
    return self.clients.openWindow(url);
  })());
});
