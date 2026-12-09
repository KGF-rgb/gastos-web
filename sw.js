// Guarda la app en el teléfono para que abra sin señal; lo anotado así queda en la cola hasta que
// vuelva la conexión. Las llamadas al puente (otro dominio, POST) no pasan por aquí.
// Al cambiar un archivo de la app se sube VERSION, para que el teléfono baje la nueva.

const VERSION = 'gastos-web-1';
const ARCHIVOS = [
  './', 'index.html', 'estilos.css', 'app.js', 'catalogo.js', 'puente.js', 'manifest.webmanifest',
  'atajos.html', 'iconos/icono.svg', 'iconos/icono-180.png', 'iconos/icono-192.png', 'iconos/icono-512.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(caches.keys()
    .then((claves) => Promise.all(claves.filter((clave) => clave !== VERSION).map((clave) => caches.delete(clave))))
    .then(() => self.clients.claim()));
});

// Primero la red, para tener siempre la última versión; sin señal, lo guardado.
self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  if (pedido.method !== 'GET' || new URL(pedido.url).origin !== self.location.origin) return;
  evento.respondWith(fetch(pedido)
    .then((respuesta) => {
      const copia = respuesta.clone();
      caches.open(VERSION).then((cache) => cache.put(pedido, copia));
      return respuesta;
    })
    .catch(() => caches.match(pedido).then((guardada) => guardada || caches.match('index.html'))));
});
