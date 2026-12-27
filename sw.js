// R37 owner recovery: network-first app shell; retain offline artwork and never alter save data.
const cacheName = "first-xi-v1";
const ok = (url, r) => {
  if (!r?.ok || r.redirected || r.status === 206 || r.headers.get("cache-control")?.includes("no-store")) return false;
  const mime = r.headers.get("content-type") || "";
  if (/\.(webp|png|jpg|svg)$/.test(url.pathname))
    return mime.startsWith("image/");
  if (url.pathname.endsWith(".json")) return mime.includes("json");
  if (url.pathname.endsWith(".js")) return mime.includes("javascript");
  if (url.pathname.endsWith(".css")) return mime.includes("css");
  return true;
};
// First visit is usually uncontrolled. Warm the minimal shell even if the
// player refreshes before a second online visit. Never gate play on cache access.
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      await self.skipWaiting();
      try {
        const c = await caches.open(cacheName);
        const page = await fetch("/", {cache: "reload"});
        if (!page.ok || page.redirected || !page.headers.get("content-type")?.includes("text/html")) return;
        const html = await page.clone().text();
        const urls = Array.from(
          html.matchAll(/(?:href|src)="(\/assets\/[^"]+\.(?:js|css))"/g),
          (m) => m[1],
        );
        if (urls.length < 2) return;
        await Promise.all(
          [...urls, "/players.json", "/traits.json"].map(async (path) => {
            const res = await fetch(path);
            if (!ok(new URL(path, location.origin), res))
              throw Error("Unavailable");
            await c.put(path, res);
          }),
        );
        await c.put("/", page);
      } catch {}
    })(),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// Keep portrait groups compact on disk. Serve the specific ID, including
// on cold offline launches where the image was never viewed individually.
async function packed(cache, path) {
  const m = /^\/(coaches|portraits|legends)\/([a-f0-9]+)\.(jpg|png|webp)$/.exec(
    path,
  );
  if (!m) return;
  const [, family, id] = m;
  const group =
    family === "coaches"
      ? id[0]
      : family === "legends"
        ? id.slice(-1)
        : id.slice(-2).padStart(2, "0");
  const bundle = await cache.match(
    "/match-art/v1/" + family + "-" + group + ".json",
  );
  if (!bundle?.headers.get("x-xi-hash")) return;
  const uri = (await bundle.json())[path];
  if (!uri || !/^data:image\/(jpeg|png|webp);base64,/.test(uri)) return;
  const bytes = Uint8Array.from(atob(uri.split(",")[1]), (ch) =>
    ch.charCodeAt(0),
  );
  return new Response(bytes, {
    headers: { "Content-Type": uri.substring(5, uri.indexOf(";")) },
  });
}
self.addEventListener("fetch", (e) => {
  const req = e.request,
    u = new URL(req.url);
  if (
    req.headers?.has("x-xi-download") || req.headers.has("authorization") || u.pathname.startsWith("/api/") ||
    (u.pathname !== "/" && u.pathname !== "/pro/" &&
      !/^\/(?:assets\/|coaches\/|portraits\/|legends\/|crests\/|grounds\/|match-art\/|weeks\/|ground-credits(?:\.html)?$|(?:players|traits|offline-index)\.json$|manifest\.webmanifest$|icon\.(?:png|svg)$|stadium\.jpg$|(?:cheer|stands)\.mp3$)/.test(
        u.pathname,
      )) ||
    req.method !== "GET" ||
    u.origin !== location.origin
  )
    return;
  e.respondWith(
    (async () => {
      // A previously downloaded app shell is mutable, even if it has a verified
      // offline hash. Do not let an old offline manifest pin the live client.
      // On a real network failure only, preserve the already stored shell.
      if (req.mode === "navigate" && u.pathname === "/") {
        let cache;
        try { cache = await caches.open(cacheName); } catch {}
        try {
          const fresh = await fetch(req, {cache:"reload"});
          if (ok(u,fresh) && fresh.headers.get("content-type")?.includes("text/html")) {
            if(cache) try {await cache.put("/",fresh.clone())} catch {}
            return fresh;
          }
          const fallback=await cache?.match("/");
          return ok(u,fallback)?fallback:fresh;
        } catch {
          const fallback=await cache?.match("/");
          return ok(u,fallback)?fallback:Response.error();
        }
      }
      let c, old;
      const retry = u.searchParams.has("xi_try");
      const canonical = new URL(u);
      canonical.searchParams.delete("xi_try");
      const key = retry ? canonical.pathname + canonical.search : req;
      try {
        c = await caches.open(cacheName);
        if (!retry) {
          const portrait = await packed(c, u.pathname).catch(() => undefined);
          if (portrait) return portrait;
        }
        old = await c.match(key);
        if (!old && !retry && u.search && req.destination === "image")
          old = await c.match(u.pathname);
        if (!old && req.mode === "navigate" && u.pathname === "/")
          old = await c.match("/");
        if (!ok(u, old)) old = undefined;
      } catch {}
      if (
        !retry &&
        old &&
        (req.destination === "image" ||
          u.pathname.startsWith("/assets/") ||
          (old.headers.get("x-xi-hash") &&
            u.pathname !== "/weeks/manifest.json"))
      )
        return old;
      try {
        // A stalled connection should not block a cached game's account switch.
        // The deadline only applies if a validated same-origin copy already exists.
        const timed =
          old && (req.mode === "navigate" || u.pathname.endsWith(".json"));
        const controller = timed ? new AbortController() : null;
        const timeout = controller
          ? setTimeout(() => controller.abort(), 4500)
          : undefined;
        const response = await (
          controller ? fetch(req, { signal: controller.signal }) : fetch(req)
        ).finally(() => clearTimeout(timeout));
        if (!ok(u, response)) return old || response;
        if (c && !(retry && old?.headers.get("x-xi-hash")))
          try {
            await c.put(key, response.clone());
          } catch {}
        return response;
      } catch {
        return old || Response.error();
      }
    })(),
  );
});
