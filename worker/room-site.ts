import { SECURITY_HEADERS } from "../security-headers.ts";
export { RoomHub } from "./room-hub.ts";

interface Site {
  ASSETS: Fetcher;
  ROOM_HUB: DurableObjectNamespace;
  ROOM_ADMISSION: RateLimit;
  // Injected only by a local wrangler dev process.
  LOCAL_ROOMS?: string;
}
const origin = "https://rooms.inkeep.ing";
const path = "/__ik_room";
function reject(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

async function serve(request: Request, env: Site) {
  const url = new URL(request.url);
  const local = env.LOCAL_ROOMS === "1" && url.hostname === "127.0.0.1" && url.protocol === "http:";
  if ((!local && url.origin !== origin) || request.headers.get("Host") !== url.host) return reject(403);
  const upgrade = request.headers.get("Upgrade")?.toLowerCase();
  if (url.pathname === path || upgrade) {
    // Reject before selecting the object. No user-controlled object names,
    // session codes in URLs, cookies, or forwarded identity headers.
    if (request.method !== "GET" || request.url !== url.origin + path ||
        request.headers.get("Origin") !== url.origin ||
        upgrade !== "websocket" || request.headers.get("Sec-WebSocket-Version") !== "13" ||
        request.headers.has("Sec-WebSocket-Protocol") || request.headers.has("Authorization")) return reject(403);
    const source = request.headers.get("CF-Connecting-IP");
    if (!source && !local) return reject(403);
    const allowed = await env.ROOM_ADMISSION.limit({ key: source ?? "loopback" });
    if (!allowed.success) return reject(429);
    const hub = env.ROOM_HUB.get(env.ROOM_HUB.idFromName("rooms-v1"));
    return hub.fetch(new Request(origin + path, { headers: { Upgrade: "websocket" } }));
  }
  if (request.method !== "GET" && request.method !== "HEAD") return reject(405);
  const asset = await env.ASSETS.fetch(request);
  const headers = new Headers(asset.headers);
  for (const [name, value] of SECURITY_HEADERS) headers.set(name, value);
  headers.delete("Set-Cookie");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Cache-Control", url.pathname.startsWith("/assets/") && asset.ok
    ? "public, max-age=31536000, immutable, no-transform" : "no-store, no-transform");
  // Only the dedicated transport worker can connect. Its sole destination
  // is the exact socket on this origin. The main and catalog policies stay offline.
  if (asset.ok && /^\/assets\/room\.worker-[\w-]+\.js$/.test(url.pathname)) {
    const socket = url.origin.replace(/^http/, "ws") + path;
    headers.set("Content-Security-Policy", "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; connect-src " + socket);
  }
  return new Response(asset.body, { status: asset.status, headers });
}

export default {
  async fetch(request, env) {
    try { return await serve(request, env); }
    catch { return reject(503); }
  },
} satisfies ExportedHandler<Site>;
