// Bu dosya derlemede public dosya listesiyle doldurulur (scripts/build.mjs).
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = `rota-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' }))),
      ),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('rota-') && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
// Yeni sürüm, kullanıcı "Yenile" deyince veya bütün sekmeler kapanınca geçer.
self.addEventListener('message', (event) => {
  if (event.data === 'guncelle') void self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/__/')
  )
    return;
  if (request.mode === 'navigate') {
    // Kabuk önbellekten açılır: internet yokken de, yavaşken de hemen.
    event.respondWith(
      caches
        .match('/', { cacheName: CACHE })
        .then((page) => page || fetch(request)),
    );
    return;
  }
  event.respondWith(
    caches
      .match(request, { cacheName: CACHE, ignoreSearch: true })
      .then((file) => file || fetch(request)),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin)
    .href;
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (windows) => {
        const open = windows[0];
        if (!open) return self.clients.openWindow(url);
        await open.focus();
        return open.navigate ? open.navigate(url) : undefined;
      }),
  );
});

// Uygulama kapalıyken günde bir özet. Kayıtlar yalnızca cihazdan okunur.
const read = (store, key) =>
  new Promise((resolve, reject) => {
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
const openDevice = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open('rota', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('alanlar');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
async function digest() {
  const db = await openDevice();
  const store = db.transaction('alanlar').objectStore('alanlar');
  const id = await read(store, 'son-alan');
  const record = id && (await read(store, id));
  const shown = await read(store, 'son-ozet');
  const now = new Date();
  const part = (options) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Istanbul',
      ...options,
    }).format(now);
  const today = part({ year: 'numeric', month: '2-digit', day: '2-digit' });
  const hour = Number(part({ hour: '2-digit', hourCycle: 'h23' }));
  if (
    !record?.state?.settings?.notifications ||
    shown === today ||
    hour < 7 ||
    hour > 21
  )
    return;
  const due = record.state.items.filter(
    (i) => !i.done && i.date && i.date <= today,
  );
  const plans = due.filter((i) => i.kind === 'task' || i.kind === 'event');
  const payments = due.filter(
    (i) =>
      ['bill', 'subscription'].includes(i.kind) ||
      (i.kind === 'debt' && i.status !== 'receivable'),
  );
  if (!plans.length && !payments.length) return;
  db.transaction('alanlar', 'readwrite')
    .objectStore('alanlar')
    .put(today, 'son-ozet');
  const title = [
    plans.length ? `${plans.length} iş` : '',
    payments.length ? `${payments.length} ödeme` : '',
  ]
    .filter(Boolean)
    .join(', ');
  await self.registration.showNotification(`Bugün ${title} var`, {
    body: [...plans, ...payments]
      .slice(0, 4)
      .map((i) => (i.time ? `${i.time} ${i.title}` : i.title))
      .join('\n'),
    icon: '/icons/icon-192.png',
    badge: '/icons/badge.png',
    tag: 'rota-gun',
    data: { url: '/#/home' },
  });
}
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'rota-gun') event.waitUntil(digest());
});
