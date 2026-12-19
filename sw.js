// Mowzer's Mosaic has moved. This worker replaces the one that copies of the game
// installed from this old address use, and sends them to the new address. It takes over
// just after an old copy opens, and moves it then; the game saves the board as the page
// closes, and the new address reads the same save. Where a browser will not let a worker
// move a page, the next open, reload or Check for updates does it.
//
// Never delete caches here: the new address is on the same origin and shares them.

const NEW_HOME = new URL('/MowzersMosaic/', self.location.origin);
const OLD_INDEX = new URL('index.html', self.location.href).href;
const NEW_INDEX = new URL('index.html', NEW_HOME).href;
const VERSION_PATH = new URL('version.json', self.location.href).pathname;

self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(takeOver()));

self.addEventListener('message', (event) => {
  // Check for updates asks for new files and then reloads: the reload is forwarded.
  if (event.data?.type === 'UPDATE') event.ports[0]?.postMessage({ ok: true });
});

async function newHomeReady() {
  if (await caches.match(NEW_INDEX, { ignoreVary: true })) return true;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 6000);
  try {
    const url = new URL('version.json', NEW_HOME);
    return (await fetch(url, { cache: 'no-store', signal: stop.signal })).ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function newAddress(oldUrl) {
  const target = new URL(NEW_HOME);
  target.search = new URL(oldUrl).search;
  return target.href;
}

async function takeOver() {
  await self.clients.claim();
  if (!(await newHomeReady())) return;
  for (const client of await self.clients.matchAll({ type: 'window' })) {
    try {
      await client.navigate(newAddress(client.url));
    } catch {
      // Not allowed here: the next open or reload is forwarded instead.
    }
  }
}

async function openPage(request) {
  if (!(await newHomeReady())) {
    // Offline before the new address was ever opened: the old copy still plays.
    const saved = await caches.match(OLD_INDEX, { ignoreVary: true });
    if (saved) return saved;
  }
  return Response.redirect(newAddress(request.url), 302);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname === VERSION_PATH) return;
  if (request.mode === 'navigate') {
    event.respondWith(openPage(request));
    return;
  }
  // Seeking in a song asks for part of a file, which a saved whole file cannot answer.
  if (request.headers.has('range')) return;
  event.respondWith(
    caches.match(request, { ignoreVary: true }).then((saved) => saved ?? fetch(request)),
  );
});
