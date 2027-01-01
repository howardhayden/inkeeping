// One bounded, volatile rendezvous point. The edge authenticates the origin
// and limits upgrades before invoking this object. Only the endpoints have
// keys. Nothing here reassembles a record, opens a URL or writes to storage.
const MiB = 1024 * 1024;
const FRAME = 16_384;
const OVERHEAD = 28; // AES-GCM nonce and tag
const HANDOFF = 26 * MiB;
const PROOF = 43 + OVERHEAD; // encrypted base64url rendezvous tag
const MAX_SEATS = 64;
const IDLE = 30 * 60_000;
const MAX_AGE = 4 * 60 * 60_000;
const MAX_BUFFERED = MiB;

function bucket(capacity: number, perSecond: number) {
  let left = capacity, last = Date.now();
  return (now: number, cost = 1) => {
    left = Math.min(capacity, left + Math.max(0, now - last) * perSecond / 1000);
    last = now;
    if (left < cost) return false;
    left -= cost;
    return true;
  };
}

type Seat = {
  socket: WebSocket;
  expires: number;
  side?: number;
  tag?: string;
  pair?: Pair;
  bytes: ReturnType<typeof bucket>;
  frames: ReturnType<typeof bucket>;
  messages: ReturnType<typeof bucket>;
  remaining: number;
  partial: number;
  lifetime: number;
};
type Pair = {
  host: Seat;
  guest: Seat;
  phase: "hello" | "ack" | "snapshot" | "role" | "active";
  deadline: number;
  end: number;
};

export class RoomHub implements DurableObject {
  private seats = new Set<Seat>();
  private routes = new Map<string, Seat>();
  private admission = bucket(MAX_SEATS, 8);
  private frames = bucket(16_384, 2_048);
  // Allow an initial maximum workspace to reach all three guests together.
  private bytes = bucket(160 * MiB, 16 * MiB);
  private sweep?: ReturnType<typeof setInterval>;

  fetch(request: Request): Response {
    if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response(null, { status: 400 });
    const now = Date.now();
    if (this.seats.size >= MAX_SEATS || !this.admission(now)) return new Response(null, { status: 429 });
    const { 0: client, 1: socket } = new WebSocketPair();
    socket.binaryType = "arraybuffer";
    socket.accept();
    const seat: Seat = {
      socket, expires: now + 5_000, bytes: bucket(2 * HANDOFF, 4 * MiB),
      frames: bucket(4_096, 512), messages: bucket(24, 2),
      remaining: 0, partial: 0, lifetime: 512 * MiB,
    };
    this.seats.add(seat);
    // A single timer bounds abandoned connections. Also check every deadline
    // synchronously at use, even if the event loop has deferred the sweep.
    this.sweep ??= setInterval(() => {
      const time = Date.now();
      for (const s of this.seats) if (!this.valid(s, time)) this.end(s);
    }, 5_000);
    socket.addEventListener("message", event => {
      try { this.message(seat, event.data); }
      catch { this.end(seat); }
    });
    socket.addEventListener("error", () => this.end(seat));
    socket.addEventListener("close", event => this.end(seat, event.code === 1000 ? 1000 : 4000));
    return new Response(null, { status: 101, webSocket: client });
  }

  private valid(seat: Seat, now: number) {
    const pair = seat.pair;
    if (!this.seats.has(seat) || seat.socket.readyState !== WebSocket.OPEN) return false;
    if (!pair) return now < seat.expires;
    return now < pair.end && now < pair.deadline &&
      (!pair.host.remaining || now < pair.host.partial) &&
      (!pair.guest.remaining || now < pair.guest.partial);
  }

  private end(seat: Seat, code = 4000) {
    if (!this.seats.delete(seat)) return;
    if (seat.tag && this.routes.get(seat.tag) === seat) this.routes.delete(seat.tag);
    const other = seat.pair && (seat.side === 1 ? seat.pair.guest : seat.pair.host);
    seat.pair = undefined;
    seat.tag = undefined;
    try { seat.socket.close(code); } catch { /* Already disconnected. */ }
    if (other) this.end(other, code);
    if (this.seats.size === 0) {
      clearInterval(this.sweep);
      this.sweep = undefined;
    }
  }

  private forward(to: Seat, data: ArrayBuffer) {
    const socket = to.socket;
    if (socket.readyState !== WebSocket.OPEN || !Number.isFinite(socket.bufferedAmount) ||
        socket.bufferedAmount + data.byteLength > MAX_BUFFERED) return this.end(to);
    socket.send(data);
  }

  private register(seat: Seat, data: ArrayBuffer, now: number) {
    if (data.byteLength !== 33) return this.end(seat);
    const bytes = new Uint8Array(data);
    if (bytes[0] !== 1 && bytes[0] !== 2) return this.end(seat);
    const tag = String.fromCharCode(...bytes.subarray(1));
    const first = this.routes.get(tag);
    seat.side = bytes[0];
    seat.tag = tag;
    if (!first) {
      this.routes.set(tag, seat);
      seat.expires = now + 10 * 60_000;
      return;
    }
    if (!this.valid(first, now)) {
      this.end(first);
      return this.end(seat);
    }
    if (first.pair || first.side === seat.side) return this.end(seat);
    first.pair = seat.pair = {
      host: seat.side === 1 ? seat : first, guest: seat.side === 2 ? seat : first,
      phase: "hello", deadline: now + 15_000, end: now + MAX_AGE,
    };
    this.forward(first, new ArrayBuffer(1));
    if (this.seats.has(seat)) this.forward(seat, new ArrayBuffer(1));
  }

  private message(seat: Seat, data: unknown) {
    const now = Date.now();
    if (!this.valid(seat, now) || !(data instanceof ArrayBuffer) || !data.byteLength ||
        data.byteLength > FRAME || !seat.frames(now) || !this.frames(now) ||
        !this.bytes(now, data.byteLength) || (seat.lifetime -= data.byteLength) < 0) return this.end(seat);
    if (!seat.tag) return this.register(seat, data, now);
    const pair = seat.pair;
    if (!pair) return this.end(seat);
    const host = seat === pair.host;
    const other = host ? pair.guest : pair.host;
    // Track only frame boundaries and ordering. The two browsers verify the
    // encrypted proofs, sequence numbers, role and workspace independently.
    if (pair.phase === "hello" || pair.phase === "ack") {
      if (host !== (pair.phase === "hello") || data.byteLength !== PROOF) return this.end(seat);
      pair.phase = host ? "ack" : "snapshot";
      if (!host) pair.deadline = now + 30_000;
      return this.forward(other, data);
    }
    if ((pair.phase === "snapshot" && !host) || (pair.phase === "role" && host)) return this.end(seat);
    if (!seat.remaining) {
      if (data.byteLength !== 4 || !seat.messages(now)) return this.end(seat);
      const length = new DataView(data).getUint32(0);
      if (length <= OVERHEAD || length > HANDOFF + OVERHEAD ||
          (pair.phase === "role" && length > 1024 + OVERHEAD) ||
          !seat.bytes(now, length - OVERHEAD)) return this.end(seat);
      seat.remaining = length;
    } else {
      if (data.byteLength !== Math.min(FRAME, seat.remaining)) return this.end(seat);
      seat.remaining -= data.byteLength;
      if (!seat.remaining) {
        if (pair.phase === "snapshot") pair.phase = "role";
        else if (pair.phase === "role") pair.phase = "active";
      }
    }
    seat.partial = now + 30_000;
    pair.deadline = now + (pair.phase === "active" ? IDLE : 30_000);
    this.forward(other, data);
  }
}
