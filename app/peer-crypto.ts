export const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
export const INVITE_MS = 10 * 60_000;
export const SIGNAL_LIMIT = 32_768;
export const PEER_BYTES = 26 * 1024 * 1024;
const IV = 12;
export const OVERHEAD = IV + 16;
export const FRAME = 16_384;
export const BROKEN = "This connection closed. Try a new invitation on the same site or exchange a backup file.";
export const INVALID = "This invitation or reply is invalid or expired. Ask for a fresh one.";
export const OVERLOAD = "This peer sent more data than the room accepts. Use a smaller workspace or exchange a backup file.";
export const CHANNEL = "in-keeping/v1";
export const PEER_HASH = "#room=ik1.";

export function encode(bytes: Uint8Array) {
  // Only the small, user-mediated signaling packets pass through base64.
  if (bytes.length > SIGNAL_LIMIT / 4 * 3) throw new Error(INVALID);
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decode(code: string) {
  if (!code || code.length > SIGNAL_LIMIT || !/^[A-Za-z0-9_-]+$/.test(code)) throw new Error(INVALID);
  const bytes = Uint8Array.from(atob(code.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
  if (encode(bytes) !== code) throw new Error(INVALID);
  return bytes;
}

export function roomKey(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.length !== 32) throw new Error(INVALID);
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encrypt(key: CryptoKey, label: string, bytes: Uint8Array<ArrayBuffer>) {
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const message = await crypto.subtle.encrypt({
    name: "AES-GCM", iv, additionalData: encoder.encode(CHANNEL + "/" + label),
  }, key, bytes);
  const packet = new Uint8Array(IV + message.byteLength);
  packet.set(iv);
  packet.set(new Uint8Array(message), IV);
  return packet;
}

export async function decrypt(key: CryptoKey, label: string, packet: Uint8Array<ArrayBuffer>) {
  if (packet.length <= OVERHEAD) throw new Error(INVALID);
  const bytes = await crypto.subtle.decrypt({
    name: "AES-GCM", iv: packet.subarray(0, IV), additionalData: encoder.encode(CHANNEL + "/" + label),
  }, key, packet.subarray(IV));
  return decoder.decode(bytes);
}
