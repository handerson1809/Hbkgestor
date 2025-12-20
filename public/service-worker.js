self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open("admin-hbk-cache").then((cache) => {
      return cache.addAll([
        "login.html",
        "dashboard.html",
        "clientes.html",
        "revendedores.html",
        "planos.html",
        "financeiro.html",
        "manifest.json",
        "icon.png"
      ]);
    })
  );
});

self.addEventListener("fetch", (event) => {
  event.respondWith(
    caches.match(event.request).then((response) => {
      return response || fetch(event.request);
    })
  );
});
