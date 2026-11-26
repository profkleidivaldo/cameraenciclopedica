/* Service worker: deixa o app instalável e abrindo rápido.
   Se você alterar algum arquivo do site, troque o número da versão abaixo
   para os celulares baixarem a versão nova. */
const VERSAO = "camera-enciclopedica-v3";

const ARQUIVOS = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "config.js",
  "manifest.json",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(VERSAO)
      .then((c) => c.addAll(ARQUIVOS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((chaves) => Promise.all(chaves.filter((k) => k !== VERSAO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Só mexe nos arquivos do próprio site. Chamadas ao Apps Script e às
  // miniaturas do Drive passam direto, sem cache.
  if (url.origin !== self.location.origin) return;

  e.respondWith(
    caches.open(VERSAO).then(async (cache) => {
      const guardado = await cache.match(req, { ignoreSearch: true });
      const rede = fetch(req)
        .then((resp) => {
          if (resp && resp.ok) cache.put(req, resp.clone());
          return resp;
        })
        .catch(() => undefined);
      if (guardado) {
        e.waitUntil(rede);
        return guardado;
      }
      const resp = await rede;
      return resp || (await cache.match("index.html")) || Response.error();
    })
  );
});
