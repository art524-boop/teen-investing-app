// Stage 13: web push for the installed app (loaded into the service worker with importScripts).
// Shows the notification the server sent and opens the right screen when it is tapped.
// Built by vite.config.ts into /push-sw.js, with __APP_NAME__ replaced from app.config.json.
const APP_NAME = '__APP_NAME__'
self.addEventListener('push', (event) => {
  let d = {}
  try { d = event.data ? event.data.json() : {} } catch { d = { title: APP_NAME, body: event.data ? event.data.text() : '' } }
  const title = d.title || APP_NAME
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    tag: d.tag || undefined,
    data: { url: d.url || '/' },
    icon: '/icons/pwa-192.png',
    badge: '/icons/badge-96.png' // one colour on clear, as Android asks,
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  // Only ever open this app's own pages, whatever the notification data says.
  const asked = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin)
  const url = asked.origin === self.location.origin ? asked.href : self.location.origin + '/'
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin) {
        await c.focus()
        if ('navigate' in c) { try { await c.navigate(url) } catch { /* not controlled yet */ } }
        return
      }
    }
    await self.clients.openWindow(url)
  })())
})
