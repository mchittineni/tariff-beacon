// Makes the site work offline. integrations/service-worker.js fills in the two values below when
// the site is built. Pages come from the network first, so a saved page does not replace a newer one.
const VERSION = "__VERSION__";
/** Addresses of the files that every page needs, relative to this file. */
const SHELL = ["__SHELL__"];

// Other sites can share this domain, so only touch caches with our own prefix.
const PREFIX = "tariff-beacon-";
const CACHE = PREFIX + VERSION;
const NETWORK_TIMEOUT_MS = 5000;
// Some hosts say that a file depends on the headers of its request. Ours never do.
const MATCH = { ignoreVary: true };
const scope = new URL("./", self.location.href);

self.addEventListener("install", (event) => {
  event.waitUntil(install());
  self.skipWaiting();
});

async function install() {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL.map((path) => new Request(new URL(path, scope), { cache: "reload" })));

  // Pages saved by an older version need files that are about to go, so save them again.
  for (const name of await getOldCaches()) {
    for (const { url } of await (await caches.open(name)).keys()) {
      if (!url.endsWith("/") || (await cache.match(url, MATCH))) continue;
      try {
        const response = await fetch(url, { cache: "reload" });
        if (response.ok) await cache.put(url, response);
      } catch {
        // The page is saved again on the next visit.
      }
    }
  }
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    getOldCaches()
      .then((names) => Promise.all(names.map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

async function getOldCaches() {
  return (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== CACHE);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Requests to other sites, such as the postcode lookup, are never handled or saved.
  if (request.method !== "GET" || !url.href.startsWith(scope.href)) return;
  if (request.mode === "navigate") event.respondWith(getPage(event, url));
  else event.respondWith(getFile(request));
});

async function getPage(event, url) {
  const cache = await caches.open(CACHE);
  const key = url.origin + url.pathname.replace(/\/?$/, "/");
  const network = fetch(event.request).then(async (response) => {
    if (response.ok) await cache.put(key, response.clone());
    return response;
  });
  // A slow answer is still saved after the timeout.
  event.waitUntil(network.catch(() => {}));

  const saved = await cache.match(key, MATCH);
  try {
    if (!saved) return await network;
    return await Promise.race([network, wait(NETWORK_TIMEOUT_MS).then(() => saved)]);
  } catch {
    return saved ?? (await cache.match(new URL("offline/", scope), MATCH)) ?? Response.error();
  }
}

/** Every file here has its content in its name or is replaced with a new version of this file. */
async function getFile(request) {
  const cache = await caches.open(CACHE);
  return (await cache.match(request, MATCH)) ?? fetch(request);
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
