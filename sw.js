// L'app si apre sempre dalla copia salvata, anche senza rete. Quando online c'è
// qualcosa di diverso la pagina propone «Aggiorna ora»: i file nuovi vengono messi
// da parte e sostituiti tutti insieme, così non si mescolano versioni diverse.
const CACHE = 'piscina-app';
const NUOVA = 'piscina-nuova';
const FILE = ['./', 'index.html', 'style.css', 'calc.js', 'procedure.js', 'app.js', 'manifest.json',
  'icone/icona-192.png', 'icone/icona-512.png', 'icone/maschera-512.png', 'icone/apple-180.png'];
const indirizzo = f => new URL(f, self.registration.scope).href;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // Se una copia c'è già non si tocca: si aggiorna solo quando lo chiede l'utente.
    if (!await c.match(indirizzo('index.html'))) await c.addAll(FILE.map(f => new Request(indirizzo(f), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  // Solo le cache di questa app: sullo stesso dominio possono essercene altre.
  e.waitUntil(caches.keys()
    .then(n => Promise.all(n.filter(x => x.startsWith('piscina-') && x !== CACHE && x !== NUOVA).map(x => caches.delete(x))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const q = e.request;
  if (q.method !== 'GET' || new URL(q.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const salvata = await c.match(q.url, { ignoreSearch: true });
    if (salvata) return salvata;
    try { return await fetch(q); }
    catch (err) {
      const home = q.mode === 'navigate' && await c.match(indirizzo('index.html'));
      if (home) return home;
      throw err;
    }
  })());
});

async function uguali(a, b) {
  const [x, y] = (await Promise.all([a.arrayBuffer(), b.arrayBuffer()])).map(z => new Uint8Array(z));
  return x.length === y.length && x.every((v, i) => v === y[i]);
}
// true se online c'è una versione diversa, già scaricata e pronta.
async function controlla() {
  const c = await caches.open(CACHE);
  const file = await Promise.all(FILE.map(async f => {
    const url = indirizzo(f), r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(url);
    const vecchio = await c.match(url);
    return { url, r, manca: !vecchio, diverso: !vecchio || !await uguali(vecchio, r.clone()) };
  }));
  if (!file.some(x => x.diverso)) { await caches.delete(NUOVA); return false; }
  // Copia locale cancellata dal browser: si ripristina senza chiedere nulla.
  const vuota = file.every(x => x.manca);
  const dove = vuota ? c : await caches.open(NUOVA);
  await Promise.all(file.map(x => dove.put(x.url, x.r)));
  return !vuota;
}
async function aggiorna() {
  const n = await caches.open(NUOVA), c = await caches.open(CACHE);
  const file = await Promise.all(FILE.map(async f => [indirizzo(f), await n.match(indirizzo(f))]));
  if (file.some(([, r]) => !r)) return false;
  await Promise.all(file.map(([url, r]) => c.put(url, r)));
  await caches.delete(NUOVA);
  return true;
}
self.addEventListener('message', e => {
  const azione = { controlla, aggiorna }[e.data];
  if (azione && e.ports[0]) e.waitUntil(azione().catch(() => false).then(esito => e.ports[0].postMessage(esito)));
});
