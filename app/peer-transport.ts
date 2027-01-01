// Each invitation establishes exactly one ordered data channel. A host may keep
// several links, but sends only updates accepted by the workspace controller.
import {
  CHANNEL, BROKEN, INVALID, OVERLOAD, OVERHEAD, FRAME, INVITE_MS, PEER_BYTES, PEER_HASH, SIGNAL_LIMIT,
  encoder, encode, decode, roomKey, encrypt, decrypt,
} from "./peer-crypto.ts";
import { BoundPair, type PairRoute } from "./bound-pair.ts";
import { RoomPipe } from "./room-pipe.ts";
export { PEER_BYTES, PEER_HASH, SIGNAL_LIMIT };

function hostAddress(address: string) {
  if (/^[a-z0-9][a-z0-9-]{0,62}\.local\.?$/i.test(address)) return true;
  if (/^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(address)) return address.split(".").every(octet => +octet <= 255);
  if (!/^[0-9a-f:.]{2,45}$/i.test(address) || !address.includes(":")) return false;
  return URL.canParse("https://[" + address + "]/");
}

function validateOrigin(origin: string) {
  const url = new URL(origin);
  if (origin !== url.origin || (url.protocol !== "https:" &&
    !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) throw new Error(INVALID);
}

function validateSignal(sdp: string, expires: number) {
  if (!Number.isSafeInteger(expires) || expires <= Date.now() || expires > Date.now() + INVITE_MS + 60_000 ||
    sdp.length > SIGNAL_LIMIT || /[^\x20-\x7e\r\n]/.test(sdp)) throw new Error(INVALID);
  const lines = sdp.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  if (lines[0] !== "v=0" || lines.length > 160 || lines.some(line => line.length > 2048 || !/^[a-z]=[^\r\n]*$/.test(line))) throw new Error(INVALID);
  const media = lines.filter(line => line.startsWith("m="));
  if (media.length !== 1 || !/^m=application \d{1,5} UDP\/DTLS\/SCTP webrtc-datachannel$/.test(media[0])) throw new Error(INVALID);
  // Keep the negotiated transport inside the same direct, data-only scope
  // as locally generated offers. Never pass external DNS names or relay
  // candidates supplied in a pasted message to the browser's ICE agent.
  const candidates = lines.filter(line => line.startsWith("a=candidate:"));
  if (candidates.length > 64) throw new Error(INVALID);
  for (const line of candidates) {
    const parts = line.split(" ");
    if (parts.length < 8 || parts[1] !== "1" || !/^(udp|tcp)$/i.test(parts[2]) ||
        !hostAddress(parts[4]) || !/^\d{1,5}$/.test(parts[5]) || +parts[5] < 1 || +parts[5] > 65535 ||
        parts[6] !== "typ" || parts[7] !== "host" || parts.slice(8).some(v => /^(typ|raddr|rport)$/i.test(v))) throw new Error(INVALID);
  }
  for (const line of lines) {
    if (line.startsWith("c=") && (!/^c=IN IP[46] \S+$/.test(line) || !hostAddress(line.split(" ")[2]))) throw new Error(INVALID);
    if (/^a=(?:remote-candidates|ice-server|rtcp:|rtpmap:|ssrc:|crypto:)/i.test(line) ||
        (/^a=\s*candidate/i.test(line) && !line.startsWith("a=candidate:"))) throw new Error(INVALID);
  }
}

async function signal(key: CryptoKey, type: "offer" | "answer", sdp: string, expires: number) {
  validateSignal(sdp, expires);
  return encode(await encrypt(key, type, encoder.encode(expires + "\n" + sdp)));
}

async function openSignal(key: CryptoKey, type: "offer" | "answer", code: string) {
  const text = await decrypt(key, type, decode(code));
  if (!/^\d{13}\n/.test(text)) throw new Error(INVALID);
  const expires = Number(text.slice(0, text.indexOf("\n")));
  const sdp = text.slice(text.indexOf("\n") + 1);
  validateSignal(sdp, expires);
  return { expires, sdp };
}

export async function makeInvite(origin: string, sdp: string, expires: number) {
  validateOrigin(origin);
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const key = await roomKey(secret);
  const link = origin + "/" + PEER_HASH + encode(secret) + "." + await signal(key, "offer", sdp, expires);
  if (link.length > SIGNAL_LIMIT) throw new Error(INVALID);
  return { key, link };
}

export async function readInvite(origin: string, link: string) {
  validateOrigin(origin);
  const prefix = origin + "/" + PEER_HASH;
  if (link.length > SIGNAL_LIMIT || !link.startsWith(prefix)) throw new Error(INVALID);
  const parts = link.slice(prefix.length).split(".");
  if (parts.length !== 2) throw new Error(INVALID);
  const key = await roomKey(decode(parts[0]));
  return { key, ...await openSignal(key, "offer", parts[1]) };
}

// Authenticate the entire transfer, including direction and sequence. The
// receiver never sees a partial update, even if the last frame is interrupted.
export async function pack(key: CryptoKey, host: boolean, sequence: number, text: string) {
  if (!text || text.length > PEER_BYTES) throw new Error(OVERLOAD);
  const bytes = encoder.encode(text);
  if (bytes.length > PEER_BYTES) throw new Error(OVERLOAD);
  return encrypt(key, (host ? "host/" : "guest/") + sequence, bytes);
}

export function unpack(key: CryptoKey, host: boolean, sequence: number, packet: Uint8Array<ArrayBuffer>) {
  if (packet.length > PEER_BYTES + OVERHEAD) throw new Error(OVERLOAD);
  return decrypt(key, (host ? "host/" : "guest/") + sequence, packet);
}

// An ordered channel already has the last message in each direction. Most
// bytes repeat in the immutable revision array even when the backup header,
// active ID, notes and audit tail all changed. Reuse one contiguous run.
// The authenticated sequence identifies the exact preceding transport
// message. The workspace layer still checks the reconstructed backup in full.
const HISTORY = '"revisions":[';
const DELTA = "Δ";
const historyAt = (text: string) => text.slice(0, 4096).indexOf(HISTORY);
export function revisionDelta(previous: string, text: string) {
  if (text.startsWith(DELTA)) throw new Error(INVALID);
  if (!previous) return text;
  const before = historyAt(previous), after = historyAt(text);
  if (before < 0 || after < 0) return text;
  if (text.length > PEER_BYTES || encoder.encode(text).length > PEER_BYTES) throw new Error(OVERLOAD);
  const limit = Math.min(previous.length - before, text.length - after);
  let same = HISTORY.length;
  while (same < limit && previous.charCodeAt(before + same) === text.charCodeAt(after + same)) same++;
  // A pair of different supplementary characters can share a high surrogate.
  const last = text.charCodeAt(after + same - 1);
  if (last >= 0xd800 && last <= 0xdbff) same--;
  if (same < 256) return text;
  return DELTA + String(after).padStart(4, "0") + String(same).padStart(8, "0")
    + text.slice(0, after) + text.slice(after + same);
}

export function expandRevision(previous: string, wire: string, charge?: (decodedBytes: number) => void) {
  if (!wire.startsWith(DELTA)) return wire;
  const start = historyAt(previous);
  if (start < 0 || !/^Δ[0-9]{12}/.test(wire)) throw new Error(INVALID);
  const at = Number(wire.slice(1, 5)), length = Number(wire.slice(5, 13));
  if (at > 4096 || at + 13 > wire.length || length < 256 || start + length > previous.length) throw new Error(INVALID);
  if (length + wire.length - 13 > PEER_BYTES) throw new Error(OVERLOAD);
  const restored = wire.slice(13, 13 + at) + previous.slice(start, start + length) + wire.slice(13 + at);
  const size = encoder.encode(restored).length;
  if (size > PEER_BYTES) throw new Error(OVERLOAD);
  charge?.(size);
  return restored;
}

export class PeerInbox {
  private bytes = new Uint8Array();
  private offset = 0;
  private last = performance.now();
  private permits = 24;
  private budget = PEER_BYTES * 2;

  chargeExpansion(bytes: number) {
    this.budget -= Math.max(0, bytes);
    if (this.budget < 0) throw new Error(OVERLOAD);
  }

  accept(frame: unknown) {
    if (!(frame instanceof ArrayBuffer) || frame.byteLength === 0 || frame.byteLength > FRAME) throw new Error(INVALID);
    if (!this.bytes.length) {
      if (frame.byteLength !== 4) throw new Error(INVALID);
      const size = new DataView(frame).getUint32(0);
      const now = performance.now();
      const seconds = (now - this.last) / 1000;
      this.last = now;
      this.permits = Math.min(24, this.permits + seconds * 2) - 1;
      this.budget = Math.min(PEER_BYTES * 2, this.budget + seconds * 4 * 1024 * 1024) - size + OVERHEAD;
      if (size <= OVERHEAD || size > PEER_BYTES + OVERHEAD || this.permits < 0 || this.budget < 0) throw new Error(OVERLOAD);
      this.bytes = new Uint8Array(size);
      return;
    }
    if (frame.byteLength !== Math.min(FRAME, this.bytes.length - this.offset)) throw new Error(INVALID);
    this.bytes.set(new Uint8Array(frame), this.offset);
    this.offset += frame.byteLength;
    if (this.offset === this.bytes.length) {
      const completed = this.bytes;
      this.bytes = new Uint8Array();
      this.offset = 0;
      return completed;
    }
  }
}

function waitFor(target: EventTarget, event: string, ms: number, complete = () => true) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => finish(false), ms);
    const ready = () => { if (complete()) finish(true); };
    const close = () => finish(false);
    function finish(ok: boolean) {
      clearTimeout(timer);
      target.removeEventListener(event, ready);
      target.removeEventListener("close", close);
      if (ok) resolve();
      else reject(new Error(BROKEN));
    }
    target.addEventListener(event, ready);
    target.addEventListener("close", close);
  });
}

type Callbacks = {
  opened: () => void;
  received: (payload: string) => void | Promise<void>;
  dropped: (message: string) => void;
};

export class PeerLink {
  readonly host: boolean;
  private pc?: RTCPeerConnection;
  private data: RTCDataChannel | RoomPipe;
  private pair?: BoundPair;
  private key?: CryptoKey;
  private expires = Date.now() + INVITE_MS;
  private timeout?: number;
  private partialTimeout?: number;
  private introductionTimeout?: number;
  private introduced?: Promise<void>;
  private resumeSends?: () => void;
  private inbox = new PeerInbox();
  private inbound = Promise.resolve();
  private outbound = Promise.resolve();
  private receiving = 0;
  private sending = 0;
  private inSequence = 0;
  private outSequence = 0;
  private lastReceived = "";
  private lastSent = "";
  private stopped = false;
  private callbacks: Callbacks;

  constructor(host: boolean, callbacks: Callbacks, route: PairRoute = "direct") {
    this.host = host;
    this.callbacks = callbacks;
    if (route === "direct") {
      const pc = this.pc = new RTCPeerConnection({ iceServers: [] });
      const data = this.data = pc.createDataChannel(CHANNEL, { negotiated: true, id: 0, ordered: true });
      data.binaryType = "arraybuffer";
      data.onerror = () => this.drop();
    } else {
      this.pair = new BoundPair(route);
      this.data = new RoomPipe(host, route === "tabs");
    }
    this.data.bufferedAmountLowThreshold = FRAME * 8;
    this.data.onopen = () => {
      if (!this.key || Date.now() >= this.expires) return this.drop(INVALID);
      clearTimeout(this.timeout);
      this.callbacks.opened();
    };
    this.data.onmessage = ({ data }: { data: unknown }) => this.receive(data);
    this.data.onclose = () => this.drop();
    const pc = this.pc;
    if (pc) pc.onconnectionstatechange = () => {
      if (["closed", "failed"].includes(pc.connectionState)) this.drop();
      if (pc.connectionState === "disconnected" && this.data.readyState === "open") {
        clearTimeout(this.timeout);
        this.timeout = window.setTimeout(() => this.drop(), 15_000);
      }
      if (pc.connectionState === "connected" && this.data.readyState === "open") clearTimeout(this.timeout);
    };
    this.armExpiry();
  }

  private armExpiry() {
    clearTimeout(this.timeout);
    this.timeout = window.setTimeout(() => this.drop(INVALID), Math.max(0, this.expires - Date.now()));
  }

  private async gather() {
    const pc = this.pc;
    if (!pc) throw new Error(INVALID);
    await pc.setLocalDescription();
    if (pc.iceGatheringState !== "complete") {
      await waitFor(pc, "icegatheringstatechange", 10_000, () => pc.iceGatheringState === "complete");
    }
    const sdp = pc.localDescription?.sdp;
    if (this.stopped || !sdp || !/^a=candidate:/m.test(sdp)) throw new Error(BROKEN);
    return sdp;
  }

  async invite() {
    if (!this.host || this.stopped) throw new Error(INVALID);
    if (this.pair) return this.pair.invite(this.expires);
    const { key, link } = await makeInvite(location.origin, await this.gather(), this.expires);
    if (this.stopped) throw new Error(BROKEN);
    this.key = key;
    return link;
  }

  async reply(link: string) {
    if (this.host || this.stopped) throw new Error(INVALID);
    if (this.pair && this.data instanceof RoomPipe) {
      const { key, expires, tag, code } = await this.pair.reply(link.trim());
      if (this.stopped) throw new Error(BROKEN);
      this.key = key;
      this.expires = expires;
      this.armExpiry();
      this.data.start(key, tag);
      return code;
    }
    if (!this.pc) throw new Error(INVALID);
    const { key, sdp, expires } = await readInvite(location.origin, link.trim());
    if (this.stopped) throw new Error(BROKEN);
    this.key = key;
    this.expires = expires;
    this.armExpiry();
    await this.pc.setRemoteDescription({ type: "offer", sdp });
    return signal(key, "answer", await this.gather(), expires);
  }

  async connect(reply: string) {
    if (!this.host || this.stopped) throw new Error(INVALID);
    if (this.pair && this.data instanceof RoomPipe) {
      const { key, tag } = await this.pair.connect(reply.trim());
      if (this.stopped) throw new Error(BROKEN);
      this.key = key;
      this.data.start(key, tag);
      return;
    }
    if (!this.key || !this.pc) throw new Error(INVALID);
    const { expires, sdp } = await openSignal(this.key, "answer", reply.trim());
    if (expires !== this.expires) throw new Error(INVALID);
    await this.pc.setRemoteDescription({ type: "answer", sdp });
    if (!this.stopped && this.data.readyState !== "open") {
      clearTimeout(this.timeout);
      this.timeout = window.setTimeout(() => this.drop("Direct discovery failed. Use the same browser with Invite another tab, a room server or a reviewed backup."), Math.min(15_000, this.expires - Date.now()));
    }
  }

  private receive(frame: unknown) {
    if (this.stopped) return;
    // Enforce the first-send rule on the receiving host too. A custom
    // client cannot submit a revision before we send the initial snapshot.
    if (this.host && !this.outSequence) return this.drop("Unexpected guest update before the first handoff. " + BROKEN);
    try {
      clearTimeout(this.partialTimeout);
      if (this.receiving >= 4) return this.drop(OVERLOAD);
      const packet = this.inbox.accept(frame);
      if (!packet) {
        this.partialTimeout = window.setTimeout(() => this.drop("A transfer stalled. " + BROKEN), 30_000);
        return;
      }
      this.receiving++;
      this.inbound = this.inbound.then(async () => {
        if (this.stopped || !this.key) return;
        const wire = await unpack(this.key, !this.host, this.inSequence, packet);
        if (this.stopped) return;
        const payload = expandRevision(this.lastReceived, wire, size => this.inbox.chargeExpansion(size - (packet.length - OVERHEAD)));
        if (this.host && !this.inSequence && !payload.startsWith("\u001e")) throw new Error(INVALID);
        if (payload.startsWith("\u001e")) {
          if (payload.length > 2048 || (!this.host && !this.inSequence)) throw new Error(INVALID);
        } else this.lastReceived = payload;
        this.inSequence++;
        if (!this.stopped) await this.callbacks.received(payload);
        if (this.host && this.inSequence === 1) {
          clearTimeout(this.introductionTimeout);
          this.resumeSends?.();
          this.introduced = this.resumeSends = undefined;
        }
      }).catch(() => this.drop("An update failed verification. Reconnect or use a reviewed backup file."))
        .finally(() => { this.receiving--; });
    } catch {
      this.drop("An unexpected or oversized transfer stopped this connection. Use a reviewed backup file.");
    }
  }

  send(payload: string) {
    if (!this.host && !this.inSequence) return Promise.reject(new Error("Wait for the host to share a workspace first."));
    if (this.sending >= 4) return Promise.reject(new Error("Wait for the current transfers to finish, then send again."));
    this.sending++;
    const task = this.outbound.then(async () => {
      if (!this.key || this.stopped || this.data.readyState !== "open") throw new Error(BROKEN);
      // Preserve the ordered queue while the first workspace is being
      // received. No second handoff until the roster accepted this guest.
      if (this.introduced) await this.introduced;
      if (!this.key || this.stopped) throw new Error(BROKEN);
      const control = payload.startsWith("\u001e");
      if (control && (payload.length > 2048 || (this.host && !this.outSequence))) throw new Error(OVERLOAD);
      const packet = await pack(this.key, this.host, this.outSequence, control ? payload : revisionDelta(this.lastSent, payload));
      const header = new ArrayBuffer(4);
      new DataView(header).setUint32(0, packet.length);
      try {
        if (this.stopped || this.data.readyState !== "open") throw new Error(BROKEN);
        this.data.send(header);
        for (let i = 0; i < packet.length; i += FRAME) {
          if (this.data.bufferedAmount > FRAME * 16) await waitFor(this.data, "bufferedamountlow", 15_000);
          if (this.stopped || this.data.readyState !== "open") throw new Error(BROKEN);
          this.data.send(packet.slice(i, i + FRAME).buffer);
        }
        if (!control) this.lastSent = payload;
        this.outSequence++;
        if (this.host && this.outSequence === 1 && !this.inSequence) {
          this.introduced = new Promise<void>(resolve => { this.resumeSends = resolve; });
          this.introductionTimeout = window.setTimeout(() => this.drop("The guest did not share a role. " + BROKEN), 30_000);
        }
      } catch {
        this.drop();
        throw new Error(BROKEN);
      }
    }).finally(() => { this.sending--; });
    this.outbound = task.catch(() => undefined);
    return task;
  }

  private drop(message = BROKEN) {
    if (this.stopped) return;
    this.close();
    this.callbacks.dropped(message);
  }

  close() {
    this.stopped = true;
    this.resumeSends?.();
    this.introduced = this.resumeSends = undefined;
    clearTimeout(this.introductionTimeout);
    clearTimeout(this.timeout);
    clearTimeout(this.partialTimeout);
    this.key = undefined;
    this.lastReceived = this.lastSent = "";
    this.inbox = new PeerInbox();
    this.data.close();
    this.pc?.close();
    this.pair = undefined;
  }
}
