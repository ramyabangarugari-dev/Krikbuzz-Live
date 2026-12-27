const key = 'krikbuzz-ui-v24'
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(key)
      .then((c) =>
        c.addAll([
          '/',
          '/app.js',
          '/rules.js',
          '/arena-ui.js',
          '/prob-worker.js',
          '/demo-model.js',
          '/probability.js',
          '/match.js',
          '/fixtures.js',
          '/engine.js',
          '/style.css',
          '/FOUR.gif', '/SIX.gif',
          '/ground.webp',
          '/brand.webp',
          '/icon.svg',
          '/app.webmanifest',
        ]),
      ),
  ),
)
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (
    e.request.method !== 'GET' ||
    u.origin !== location.origin ||
    u.pathname.startsWith('/api/') || u.pathname === '/community' || u.pathname === '/enter'
  )
    return
  e.respondWith((async()=>{
    const c=await caches.open(key);
    const hit=await c.match(e.request.mode==='navigate'?'/':e.request);
    // Serve one installed shell generation; API calls always use the network.
    if(hit)return hit;
    try{return await fetch(e.request)}catch{return new Response('Offline',{status:503})}
  })())
})
self.addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith('krikbuzz-ui-') && name !== key)
            .map((name) => caches.delete(name)),
        ),
      ).then(()=>self.clients.claim()),
  ),
)
self.addEventListener('push', (event) => {
  if (!event.data) return
  const data = event.data.json()
  event.waitUntil(
    self.registration.showNotification('Krikbuzz Live · '+(data.title||'Wicket'), {
      body: data.text,
      tag: 'ball-' + data.match+'-'+data.seq+'-'+data.title,
      data:{match:data.match,game:data.game},
      icon: '/icon.svg',
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    clients
      .matchAll({ type: 'window' })
      .then((windows) =>
        {
        const match=event.notification.data?.match;
        const url=typeof match==='string'&&/^[a-z0-9_]+$/.test(match)?'/?match='+encodeURIComponent(match):'/';
        const target=windows.find(w=>new URL(w.url).searchParams.get('match')===match);
        return target?target.focus():clients.openWindow(url);
      },
      ),
  )
})
