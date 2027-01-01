// Optional same-origin transport. An approved browser pair provides an
// unpredictable rendezvous tag, never the invitation, reply or transfer key.
// This process has no workspace protocol, message history or reconnect queue.
import { WebSocket, WebSocketServer } from "ws";

const MiB = 1024 * 1024;
const MAX_SOCKETS = 64;
const FRAME = 16_384;
const HELLO = 5_000;
const PAIRING = 10 * 60_000;
const HEARTBEAT = 30_000;
const IDLE = 30 * 60_000;
const READY = Buffer.from([0]);

function budget(capacity, refill) {
  let left = capacity, last = performance.now();
  return (cost = 1) => {
    const now = performance.now();
    left = Math.min(capacity, left + (now - last) * refill / 1000) - cost;
    last = now;
    return left >= 0;
  };
}

// Attach to the dedicated app server, never a shared upgrade router. Call the
// returned function before server.close() to release upgraded sockets too.
export function attachRoomBridge(server, origin) {
  const site = new URL(origin);
  const local = site.protocol === "http:" && ["127.0.0.1", "[::1]"].includes(site.hostname);
  if (site.origin !== origin || (!local && site.protocol !== "https:"))
    throw new Error("Use a canonical HTTPS origin or an HTTP loopback address.");

  const wss = new WebSocketServer({
    noServer: true, clientTracking: false, perMessageDeflate: false,
    maxPayload: FRAME, maxFragments: 64, maxBufferedChunks: 256,
    closeTimeout: 2_000, maxPendingAutoPongs: 8,
  });
  const connections = new Set();
  const rooms = new Map();
  const admission = budget(MAX_SOCKETS, 8);
  function stop(session, ordinary = false) {
    if (!connections.delete(session)) return;
    clearTimeout(session.timer);
    if (rooms.get(session.tag) === session) rooms.delete(session.tag);
    if (ordinary && session.ws.readyState === WebSocket.OPEN) session.ws.close(1000);
    else session.ws.terminate();
    if (session.peer) stop(session.peer, ordinary);
  }

  function register(session, bytes) {
    if (bytes.length !== 33 || (bytes[0] !== 1 && bytes[0] !== 2)) return stop(session);
    const tag = bytes.toString("hex", 1);
    const waiting = rooms.get(tag);
    clearTimeout(session.timer);
    session.side = bytes[0];
    session.tag = tag;
    if (!waiting) {
      rooms.set(tag, session);
      session.timer = setTimeout(() => stop(session), PAIRING).unref();
      return;
    }
    if (waiting.peer || waiting.side === session.side || waiting.ws.readyState !== WebSocket.OPEN)
      return stop(session);
    clearTimeout(waiting.timer);
    session.peer = waiting;
    waiting.peer = session;
    session.last = waiting.last = performance.now();
    for (const s of [waiting, session]) s.ws.send(READY, err => { if (err) stop(s); });
  }

  function accept(ws) {
    // Two maximum handoffs can arrive back to back. Bound both bytes and
    // message count so empty or tiny transfers cannot evade the rate cap.
    const bytes = budget(2 * (26 * MiB + 32), 4 * MiB);
    const frames = budget(4096, 512);
    const control = budget(10, 2);
    const s = { ws, alive: true, timer: setTimeout(() => stop(s), HELLO).unref() };
    connections.add(s);
    ws.on("close", () => stop(s, true));
    ws.on("error", () => stop(s));
    ws.on("ping", () => { if (!control()) stop(s); });
    ws.on("pong", () => {
      if (!control()) return stop(s);
      s.alive = true;
    });
    ws.on("message", (data, binary) => {
      if (!connections.has(s) || !binary || !data.length || !frames() || !bytes(data.length)) return stop(s);
      if (!s.side) return register(s, data);
      const peer = s.peer;
      if (!peer || peer.ws.readyState !== WebSocket.OPEN || peer.ws.bufferedAmount > MiB) return stop(s);
      s.last = peer.last = performance.now();
      // Pause the source when the destination falls behind. The hard cap
      // above also covers frames already being parsed in this event loop.
      peer.ws.send(data, err => {
        if (err) return stop(s);
        if (ws.isPaused && peer.ws.bufferedAmount < MiB / 4) ws.resume();
      });
      if (peer.ws.bufferedAmount >= MiB / 2) ws.pause();
    });
  }

  function upgrade(req, socket, head) {
    const h = req.headersDistinct;
    const transport = local
      ? ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(socket.remoteAddress)
      : socket.encrypted === true;
    if (!transport || req.method !== "GET" || req.url !== "/__ik_room" ||
        h.host?.length !== 1 || h.host[0] !== site.host ||
        h.origin?.length !== 1 || h.origin[0] !== origin ||
        h["sec-websocket-protocol"] || h["sec-websocket-version"]?.[0] !== "13" ||
        connections.size >= MAX_SOCKETS || !admission()) return socket.destroy();
    wss.handleUpgrade(req, socket, head, accept);
  }
  server.on("upgrade", upgrade);
  const heartbeat = setInterval(() => {
    for (const s of connections) {
      if (!s.alive || (s.peer && performance.now() - s.last >= IDLE)) stop(s);
      else {
        s.alive = false;
        s.ws.ping();
      }
    }
  }, HEARTBEAT).unref();

  function detach() {
    clearInterval(heartbeat);
    server.off("upgrade", upgrade);
    server.off("close", detach);
    for (const s of connections) stop(s);
    wss.close();
  }
  server.once("close", detach);
  return detach;
}
