const VERSION_CACHE = "2.2.22";
const CACHE_SHELL = `magodelostours-shell-${VERSION_CACHE}`;
const CACHE_RUNTIME = `magodelostours-runtime-${VERSION_CACHE}`;
const HOME_SHELL = "./index.html";
const GAME_SHELL = "./juegos.html";
const APP_SHELL = HOME_SHELL;

const shellFiles = ["./pwa-offline.js","./pwa-update.js?v=3","./pwa-latest.js?v=1",
    "./",
    "./index.html",
    "./pwa-contact.js?v=1",
    "./juegos.html",
    "./admin.html",
    "./style.css?v=2.2.22",
    "./script.js",
    "./site.js?v=2.2.22",
    "./pwa-update.js?v=4",
    "./pwa-dialogs.js?v=1",
    "./auth-system.js",
    "./reservation-sync.js",
    "./admin.js",
    "./payment-service.js",
    "./catalog-data.js",
    "./list-ui.js",
    "./firebase-config.js",
    "./manifest.json",
    "./share-qr.svg",
    "./Favicon/favicon.ico",
    "./Favicon/favicon-32x32.png",
    "./Favicon/favicon-16x16.png",
    "./Favicon/apple-icon-180x180.png",
    "./Favicon/android-icon-192x192.png",
    "./Favicon/android-icon-512x512.png",
    "./Logos/LogoGemini.png",
    "./Memoria/castagnino.jpg", "./Memoria/catedral.jpg", "./Memoria/escarapela.png", "./Memoria/estevez.jpg", "./Memoria/helado.jpg", "./Memoria/independencia.jpg", "./Memoria/monumento.jpg", "./Memoria/puente.jpg", "./Memoria/urquiza.jpg", "./Memoria/gigante.png", "./Memoria/coloso.jpg", "./Memoria/elcirculo.png",
    "./Fotos%20sobre%20m%C3%AD/photo_2026-06-01_16-43-19.jpg",
    "./Recorridos/carbonero.jpg",
    "./Recorridos/cascohistorico.jpg",
    "./Recorridos/bajada.png",
    "./Recorridos/Villa%20Hortensia%20-%20Barrio%20Alberdi.jpg",
    "./Recorridos/rosariazo.png",
    "./Recorridos/Patria%20Abanderada%20-%20Monumento%20Hist%C3%B3rico%20Nacional%20a%20la%20Bandera.png",
    "./Recorridos/Boulevar%20Oro%C3%B1o.JPG",
    "./Recorridos/ParqueField.jpg",
    "./Recorridos/Paseo%20del%20Siglo%20II.jpeg",
    "./Recorridos/pichincha.jpg",
    "./Recorridos/Rosario%20en%20clave%20femenina.png",
    "./Fotos%20Bario%20Alberdi/Primer%20recorrido/1.jpg",
    "./Fotos%20Bario%20Alberdi/Primer%20recorrido/2.jpg",
    "./Fotos%20Bario%20Alberdi/Segundo%20recorrido/1.webp",
    "./Fotos%20Bario%20Alberdi/Segundo%20recorrido/3.webp",
    "./Fotos%20Bario%20Alberdi/Segundo%20recorrido/4.webp",
    "./Fotos%20sobre%20m%C3%AD/Recibia%20de%20G%C3%BA%C3%ADa%20Tur%C3%ADstico%20de%20la%20provincia%20de%20Santa%20Fe.webp"
];

function isUpdatableResource(request) {
    const url = new URL(request.url);
    const path = url.pathname.toLowerCase();

    return (
        request.destination === "script" ||
        request.destination === "style" ||
        request.destination === "document" ||
        path.endsWith("/index.html") ||
        path.endsWith("/juegos.html") ||
        path.endsWith("/admin.html") ||
        path.endsWith("/script.js") ||
        path.endsWith("/site.js") ||
        path.endsWith("/auth-system.js") ||
        path.endsWith("/admin.js") ||
        path.endsWith("/firebase-config.js") ||
        path.endsWith("/style.css") ||
        path.endsWith("/manifest.json") ||
        path.endsWith("/share-qr.svg")
    );
}

function getTargetCache(request) {
    const url = new URL(request.url);
    const path = url.pathname.toLowerCase();

    if (
        request.destination === "script" ||
        request.destination === "style" ||
        request.destination === "document" ||
        path.endsWith("/index.html") ||
        path.endsWith("/juegos.html") ||
        path.endsWith("/admin.html") ||
        path.endsWith("/script.js") ||
        path.endsWith("/site.js") ||
        path.endsWith("/auth-system.js") ||
        path.endsWith("/admin.js") ||
        path.endsWith("/firebase-config.js") ||
        path.endsWith("/style.css") ||
        path.endsWith("/manifest.json") ||
        path.endsWith("/share-qr.svg")
    ) {
        return CACHE_SHELL;
    }

    return CACHE_RUNTIME;
}

function isHttpRequest(request) {
    const url = new URL(request.url);
    return url.protocol === "http:" || url.protocol === "https:";
}

function isCacheableResponse(response) {
    return !!response && (response.ok || response.type === "opaque");
}

async function saveResponse(cacheName, request, response) {
    if (!isCacheableResponse(response)) {
        return response;
    }

    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
    return response;
}

function getNavigationShellKey(request) {
    const url = new URL(request.url);
    const path = url.pathname.toLowerCase();

    if (path.endsWith("/admin.html")) return "./admin.html";
    if (path.endsWith("/juegos.html")) {
        return GAME_SHELL;
    }

    return HOME_SHELL;
}

async function getOfflineShell(request) {
    const preferredShell = request ? getNavigationShellKey(request) : APP_SHELL;

    return (
        await caches.match(preferredShell, { ignoreSearch: true }) ||
        await caches.match(HOME_SHELL, { ignoreSearch: true }) ||
        await caches.match(GAME_SHELL, { ignoreSearch: true }) ||
        await caches.match("./", { ignoreSearch: true })
    );
}

function createOfflineFallback() {
    return new Response(
        `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>El Mago de los Tours sin conexión</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: #fbf4de;
      color: #14324a;
      font-family: "Trebuchet MS", "Gill Sans", "Segoe UI", sans-serif;
      padding: 24px;
      text-align: center;
    }
    main {
      max-width: 30rem;
      padding: 24px;
      border-radius: 20px;
      border: 1px solid rgba(20, 50, 74, 0.12);
      background: rgba(255, 255, 255, 0.92);
      box-shadow: 0 18px 34px rgba(11, 52, 89, 0.12);
    }
    h1 {
      margin: 0 0 12px;
      color: #0b5ea8;
      font-size: 1.6rem;
    }
    p {
      margin: 0;
      line-height: 1.6;
    }
  </style>
</head>
<body>
  <main>
    <h1>El Mago de los Tours</h1>
    <p>No encontramos una copia local completa para abrir esta vez. Volvé a entrar una vez con conexión para guardar los archivos esenciales en este dispositivo.</p>
  </main>
</body>
</html>`,
        {
            headers: {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-store"
            }
        }
    );
}

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_SHELL)
            .then(cache => cache.addAll(shellFiles.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'}))))
    );
});

self.addEventListener("message", event => {
    if (event.data && event.data.type === "SKIP_WAITING") {
        self.skipWaiting();
    }
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
            .then(cacheNames => Promise.all(
                cacheNames.map(cacheName => {
                    const isRosarioCache = (cacheName.startsWith("magodelostours-shell-") || cacheName.startsWith("magodelostours-runtime-"));
                    const isCurrentCache = cacheName === CACHE_SHELL || cacheName === CACHE_RUNTIME;

                    if (isRosarioCache && !isCurrentCache) {
                        return caches.delete(cacheName);
                    }

                    return Promise.resolve(false);
                })
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", event => {if(new URL(event.request.url).pathname===new URL("pwa-release.json",self.registration.scope).pathname)return;
    const { request } = event;

    const url = new URL(request.url);
    if (request.method !== "GET" || !isHttpRequest(request) || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) {
        return;
    }

    if (request.mode === "navigate") {
        event.respondWith((async () => {
            try {
                const networkResponse = await fetch(request);
                await saveResponse(CACHE_SHELL, getNavigationShellKey(request), networkResponse.clone());
                return networkResponse;
            } catch (error) {
                const offlineShell = await getOfflineShell(request);
                return offlineShell || createOfflineFallback();
            }
        })());
        return;
    }

    if (request.headers.has("range")) {
        return;
    }

    event.respondWith((async () => {
        if (isUpdatableResource(request)) {
            try {
                const networkResponse = await fetch(request);
                await saveResponse(getTargetCache(request), request, networkResponse.clone());
                return networkResponse;
            } catch (error) {
                const cachedResponse = await caches.match(request, { ignoreSearch: true });
                return cachedResponse || Response.error();
            }
        }

        const cachedResponse = await caches.match(request, { ignoreSearch: true });
        if (cachedResponse) {
            return cachedResponse;
        }

        const networkResponse = await fetch(request);
        await saveResponse(CACHE_RUNTIME, request, networkResponse.clone());
        return networkResponse;
    })().catch(async () => {
        const cachedResponse = await caches.match(request, { ignoreSearch: true });
        return cachedResponse || Response.error();
    }));
});

// Actualizar estos datos en cada publicación.
self.addEventListener('message',event=>{if(event.data?.type==='PWA_GET_RELEASE_NOTES'&&event.ports[0])event.ports[0].postMessage({"type":"PWA_RELEASE_NOTES","version":"2.2.22","notes":"Reservas locales separadas por identidad y reintentos con referencia única; estado de recepción comprobable. Puntajes y datos de perfil aislados por cuenta, sin borrar copias anteriores.","history":[["2.2.17","El panel de gestión permite descargar un respaldo de reservas desde el servidor, con confirmación explícita y sin alterar los datos."],["2.2.18","La búsqueda comprueba la última publicación, permite saltar versiones intermedias y muestra las novedades acumuladas disponibles antes de instalar. Se conservan los datos."],["2.2.19","Conservamos explícitamente la sesión de Firebase en Mi cuenta, juegos y administración. Si la conexión inicial falla, se vuelve a intentar al regresar a la aplicación o recuperar internet, sin modificar los permisos."],["2.2.20","Aviso comprobable de preparación sin conexión para sitio, juegos y administración; distingue las funciones locales de las que requieren Firebase."],["2.2.21","Pie fijo con versión, compartir y buscar actualización; controles de apariencia, instalación, ayuda y preparación sin conexión quedan en Preferencias. La información de tours y reservas no se modifica."],["2.2.22","Reservas locales separadas por identidad y reintentos con referencia única; estado de recepción comprobable. Puntajes y datos de perfil aislados por cuenta, sin borrar copias anteriores."]]});});

// Protocolo de comprobación de la caché de esta versión.
self.addEventListener('message',event=>{if(event.data?.type!=='PWA_OFFLINE_CHECK'||!event.ports[0])return;
event.waitUntil((async()=>{const port=event.ports[0];try{const missing=[];const cache=await caches.open(CACHE_SHELL);for(const path of shellFiles){const u=new URL(path,self.registration.scope);const response=await cache.match(u.href);if(!response||!response.ok)missing.push(u.origin===self.location.origin?decodeURIComponent(u.pathname.slice(new URL(self.registration.scope).pathname.length))+u.search:u.href);}port.postMessage({version:"2.2.22",missing});}catch{port.postMessage({version:"2.2.22",error:true});}})());});
