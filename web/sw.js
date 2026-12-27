// Uloží aplikaci do telefonu. VERZE se při nasazení doplní sama.
const VERZE = 'dev', C = 'app-' + VERZE;
const S = ['./', 'app.js', 'config.js', 'ikony.js', 'uloziste.js', 'trasa.js', 'navod.js', 'kalendar.js', 'kamera.js', 'style.css', 'manifest.webmanifest', 'ikona.svg', 'ikona-180.png', 'ikona-512.png', 'ikona-192.png', 'ikona-maska.png',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/pmtiles.js', 'vendor/protomaps-leaflet.js', 'vendor/supabase.js',
  ...[400, 600, 700].flatMap(w => ['latin', 'latin-ext'].map(l => `pismo/barlow-${l}-${w}-normal.woff2`))];
addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(S.map(u => new Request(u, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('app-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('.pmtiles')) return;
  e.respondWith(caches.open(C).then(async c => await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true }) || fetch(e.request)));
});
