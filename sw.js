'use strict';

const CACHE = 'super-employee-v93-roster-whatsapp-share';
// Rollback cache version: super-employee-v90-phase1b-employee
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './js/core/boot-theme.js',
  './bundle/app.bundle.css',
  './bundle/app.bundle.js',
];

const scheduledTimers = new Map();

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim()).then(() =>
      self.clients.matchAll({ type: 'window' }).then((windowClients) => {
        windowClients.forEach((client) => {
          client.postMessage({ type: 'SW_ACTIVATED', cache: CACHE });
        });
      })
    )
  );
});

function handleFetch(event) {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Network-first for navigation (HTML), dynamic API routes, Supabase functions, and realtime channels
  if (
    req.mode === 'navigate' ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/') ||
    url.pathname.includes('/rest/v1/') ||
    url.pathname.includes('/realtime/v1/') ||
    url.pathname.includes('/auth/v1/') ||
    url.pathname.includes('/functions/v1/') ||
    (url.origin !== self.location.origin && !url.pathname.match(/\.(png|jpg|jpeg|svg|css|woff2?)$/i))
  ) {
    event.respondWith(
      fetch(req).then((resp) => {
        if (resp && resp.ok && url.origin === self.location.origin && (req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/'))) {
          const clone = resp.clone();
          caches.open(CACHE).then((cache) => cache.put(req, clone));
        }
        return resp;
      }).catch(() =>
        caches.match(req, { ignoreSearch: true }).then((cached) => cached || new Response('{"offline":true}', { status: 503, headers: { 'Content-Type': 'application/json' } }))
      )
    );
    return;
  }

  // Cache-first for static assets; versioned ?v= bundles are immutable so skip redundant SWR re-fetches.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) {
        if (!url.searchParams.has('v')) {
          fetch(req).then((resp) => {
            if (resp && resp.ok) {
              caches.open(CACHE).then((cache) => cache.put(req, resp));
            }
          }).catch(() => {
            /* Background cache update network fallback */
          });
        }
        return cached;
      }
      return fetch(req).then((resp) => {
        if (resp && resp.ok) {
          const clone = resp.clone();
          caches.open(CACHE).then((cache) => cache.put(req, clone));
        }
        return resp;
      });
    })
  );
}

self.addEventListener('fetch', handleFetch);

// Precision Push & Background Alarms for Due Tasks
self.addEventListener('message', (event) => {
  if (!event.data) return;
  const { type, taskId, text, dueTime, msUntilDue } = event.data;

  if (type === 'SCHEDULE_TASK_ALARM') {
    if (scheduledTimers.has(taskId)) {
      clearTimeout(scheduledTimers.get(taskId));
    }
    const timer = setTimeout(() => {
      self.registration.showNotification('⏰ تذكير مهمة شفت الافتتاح', {
        body: `${text} (موعدها: ${dueTime})`,
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
        tag: `task-${taskId}`,
        vibrate: [200, 100, 200],
        data: { taskId }
      });
      scheduledTimers.delete(taskId);
    }, Math.max(0, msUntilDue || 0));
    scheduledTimers.set(taskId, timer);
  } else if (type === 'CANCEL_TASK_ALARM') {
    if (scheduledTimers.has(taskId)) {
      clearTimeout(scheduledTimers.get(taskId));
      scheduledTimers.delete(taskId);
    }
  }
});

// Web Push API: Fires even when PWA and screen are completely closed!
self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (err) {
      /* Fallback for non-JSON push payload */
      data = { body: event.data.text() };
    }
  }
  const title = data.title || '🔔 تنبيه عمليات المطعم (CEEN Operations)';
  const options = {
    body: data.body || 'لديك إشعار تشغيلي مهم في نظام المطعم.',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: data.tag || 'ceen-alert-' + Date.now(),
    renotify: true,
    requireInteraction: true,
    vibrate: [200, 100, 200, 100, 300],
    data: data.data || { url: './' },
    actions: [
      { action: 'open', title: 'عرض التفاصيل (View)' },
      { action: 'dismiss', title: 'تجاهل (Dismiss)' }
    ]
  };
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      ('setAppBadge' in self.navigator) ? self.navigator.setAppBadge(data.badgeCount || 1).catch(() => { /* Badge count API unsupported fallback */ }) : Promise.resolve()
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if ('clearAppBadge' in self.navigator) {
    self.navigator.clearAppBadge().catch(() => { /* Clear badge API unsupported fallback */ });
  }
  if (event.action === 'dismiss') return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('./');
      }
    })
  );
});
