import { INVALID, INVITE_MS, PEER_HASH, encode, decode, roomKey, encrypt, decrypt, encoder } from "./peer-crypto.ts";

export type PairRoute = "direct" | "bridge" | "tabs";
const prefixes = { direct: PEER_HASH, bridge: "#room=ik2.", tabs: "#room=ik3." };
export function invitationRoute(link: string): PairRoute | undefined {
  return (Object.keys(prefixes) as PairRoute[]).find(r => link.startsWith(location.origin + "/" + prefixes[r]));
}

export function bridgeAvailable() {
  return document.documentElement.dataset.roomBridge === "v1" && typeof Worker === "function" &&
    (location.protocol === "https:" || location.origin === "http://127.0.0.1:" + location.port);
}

const curve = { name: "ECDH", namedCurve: "P-256" };
const newKeys = () => crypto.subtle.generateKey(curve, false, ["deriveKey"]);
const exportPublic = async (key: CryptoKey) => encode(new Uint8Array(await crypto.subtle.exportKey("raw", key)));

async function session(privateKey: CryptoKey, remote: string) {
  const raw = decode(remote);
  if (raw.length !== 65 || raw[0] !== 4) throw new Error(INVALID);
  const publicKey = await crypto.subtle.importKey("raw", raw, curve, false, []);
  return crypto.subtle.deriveKey({ name: "ECDH", public: publicKey }, privateKey,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

function checkExpiry(value: number) {
  if (!Number.isSafeInteger(value) || value <= Date.now() || value > Date.now() + INVITE_MS + 60_000)
    throw new Error(INVALID);
}

// The fragment authorizes the offer/reply only. Fresh nonextractable ECDH
// keys bind the encrypted stream to the exact reply approved by the host.
// The random rendezvous tag cannot decrypt any part of the conversation.
export class BoundPair {
  private route: Exclude<PairRoute, "direct">;
  private domain: string;
  private pending?: { secret: CryptoKey; privateKey: CryptoKey; expires: number };

  constructor(route: Exclude<PairRoute, "direct">) {
    if (route === "bridge" && !bridgeAvailable()) throw new Error(INVALID);
    this.route = route;
    this.domain = location.origin + "/" + prefixes[route];
  }

  async invite(expires: number) {
    checkExpiry(expires);
    if (this.pending) throw new Error(INVALID);
    const raw = crypto.getRandomValues(new Uint8Array(32));
    const secret = await roomKey(raw);
    const keys = await newKeys();
    const text = expires + "." + await exportPublic(keys.publicKey);
    const packet = await encrypt(secret, this.domain + "offer", encoder.encode(text));
    this.pending = { secret, privateKey: keys.privateKey, expires };
    return this.domain + encode(raw) + "." + encode(packet);
  }

  async reply(link: string) {
    if (link.length > 512 || invitationRoute(link) !== this.route) throw new Error(INVALID);
    const parts = link.slice(this.domain.length).split(".");
    if (parts.length !== 2) throw new Error(INVALID);
    const secret = await roomKey(decode(parts[0]));
    const offer = await decrypt(secret, this.domain + "offer", decode(parts[1]));
    if (!/^\d{13}\.[A-Za-z0-9_-]{87}$/.test(offer)) throw new Error(INVALID);
    const expires = Number(offer.slice(0, 13));
    checkExpiry(expires);
    const keys = await newKeys();
    const key = await session(keys.privateKey, offer.slice(14));
    const tag = crypto.getRandomValues(new Uint8Array(32));
    const text = expires + "." + await exportPublic(keys.publicKey) + "." + encode(tag);
    const code = encode(await encrypt(secret, this.domain + "answer", encoder.encode(text)));
    return { key, tag, expires, code };
  }

  async connect(reply: string) {
    const pending = this.pending;
    if (!pending || reply.length > 512) throw new Error(INVALID);
    const answer = await decrypt(pending.secret, this.domain + "answer", decode(reply));
    if (!/^\d{13}\.[A-Za-z0-9_-]{87}\.[A-Za-z0-9_-]{43}$/.test(answer)) throw new Error(INVALID);
    const [time, pub, route] = answer.split(".");
    if (Number(time) !== pending.expires) throw new Error(INVALID);
    const tag = decode(route);
    const key = await session(pending.privateKey, pub);
    checkExpiry(pending.expires);
    if (pending !== this.pending) throw new Error(INVALID);
    this.pending = undefined;
    return { key, tag };
  }
}
