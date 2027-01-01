import { createServer as httpServer } from "node:http";
import { createServer as httpsServer } from "node:https";
import { once } from "node:events";
import { readFile, readdir } from "node:fs/promises";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { attachRoomBridge } from "./room-bridge.mjs";

const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".woff2": "font/woff2",
  ".svg": "image/svg+xml", ".png": "image/png",
};
const root = fileURLToPath(new URL("../dist/client/", import.meta.url));
async function assets() {
  const inventory = JSON.parse(await readFile(join(root, "../in-keeping-integrity.json"), "utf8"));
  const files = new Map();
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const path = "/" + relative(root, file).split("\\").join("/");
    const type = types[extname(file)];
    if (!type && path !== "/_headers") continue;
    const bytes = await readFile(file);
    const digest = createHash("sha384").update(bytes).digest("hex");
    if (inventory.files["dist/client" + path] !== digest) throw new Error("Rebuild the client before serving " + path);
    files.set(path, { type, bytes });
  }
  const headers = { "Cache-Control": "no-store" };
  for (const line of files.get("/_headers").bytes.toString().split("\n\n")[0].split("\n")) {
    const field = line.match(/^ {2}([\w-]+): (.+)$/);
    if (field) headers[field[1]] = field[2];
  }
  files.delete("/_headers");
  if (!headers["Content-Security-Policy"]?.includes("connect-src 'none'")) throw new Error("Expected offline policy");
  // Only this explicitly enabled host advertises private rooms. The static
  // release has no bridge marker and does not permit socket connections.
  const index = files.get("/index.html");
  index.bytes = Buffer.from(index.bytes.toString().replace('<html lang="en"', '<html lang="en" data-room-bridge="v1"'));
  return { files, headers };
}

export async function startRoomServer({ port = 0, address = "127.0.0.1", origin, tls } = {}) {
  if (tls) {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" || parsed.origin !== origin || !tls.key || !tls.cert) throw new Error("Expected a canonical HTTPS origin and TLS credentials.");
  } else if (address !== "127.0.0.1" || origin) throw new Error("Plain HTTP is limited to loopback.");
  const { files, headers } = await assets();
  if (!tls) delete headers["Strict-Transport-Security"];
  const server = tls ? httpsServer({ ...tls, minVersion: "TLSv1.2" }) : httpServer();
  server.maxConnections = 160;
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.listen(port, address);
  await once(server, "listening");
  const site = new URL(origin ?? "http://127.0.0.1:" + server.address().port);
  const endpoint = site.origin.replace(/^http/, "ws") + "/__ik_room";
  const detach = attachRoomBridge(server, site.origin);
  server.on("request", (req, res) => {
    if (req.headers.host !== site.host || !["GET", "HEAD"].includes(req.method)) return res.writeHead(403).end();
    const path = req.url.split("?")[0];
    const match = files.get(path === "/" ? "/index.html" : path);
    const file = match ?? files.get("/404.html");
    const policy = { ...headers, "Content-Type": file.type };
    if (match && /^\/assets\/room\.worker-[\w-]+\.js$/.test(path)) {
      policy["Content-Security-Policy"] = "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; connect-src " + endpoint;
    }
    res.writeHead(match ? 200 : 404, policy);
    res.end(req.method === "HEAD" ? undefined : file.bytes);
  });
  return { origin: site.origin, close() {
    detach();
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { ROOM_ORIGIN, ROOM_ADDRESS, ROOM_CERT, ROOM_KEY } = process.env;
  if (!ROOM_ORIGIN || !ROOM_ADDRESS || !ROOM_CERT || !ROOM_KEY) throw new Error("Configure the private TLS listener as described in docs/ROOMS.md.");
  const { port } = new URL(ROOM_ORIGIN);
  await startRoomServer({ origin: ROOM_ORIGIN, address: ROOM_ADDRESS, port: Number(port || 443),
    tls: { cert: await readFile(ROOM_CERT), key: await readFile(ROOM_KEY) } });
  console.log("IN KEEPING private rooms available at " + ROOM_ORIGIN);
}
