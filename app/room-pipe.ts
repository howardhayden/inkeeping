import { BROKEN, INVALID, encode, encrypt, decrypt, encoder } from "./peer-crypto.ts";

// This adapter exposes the same bounded, ordered frame interface as the
// data channel. A matched link is untrusted until both ends prove key possession.
export class RoomPipe extends EventTarget {
  readyState = "connecting";
  bufferedAmount = 0;
  bufferedAmountLowThreshold = 0;
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: unknown }) => void;
  private host: boolean;
  private tabs: boolean;
  private worker?: Worker;
  private channel?: BroadcastChannel;
  private heartbeat?: number;
  private lastBeat = Date.now();
  private matched = false;
  private checking = false;
  private proofTimeout?: number;

  constructor(host: boolean, tabs: boolean) {
    super();
    this.host = host;
    this.tabs = tabs;
  }

  start(key: CryptoKey, tag: Uint8Array) {
    if (this.readyState !== "connecting" || this.channel || this.worker) throw new Error(BROKEN);
    const route = encode(tag);
    const receive = (data: unknown) => {
      if (this.readyState === "closed") return;
      if (data === "matched" && !this.matched) {
        this.matched = true;
        if (this.host) {
          void encrypt(key, "hello", encoder.encode(route)).then(bytes => this.send(bytes)).catch(() => this.fail());
        }
        return;
      }
      if (typeof data === "number" && Number.isSafeInteger(data) && data > 0 && data <= this.bufferedAmount) {
        this.bufferedAmount -= data;
        if (this.bufferedAmount <= this.bufferedAmountLowThreshold) this.dispatchEvent(new Event("bufferedamountlow"));
        return;
      }
      if (!(data instanceof ArrayBuffer) || !this.matched) return this.fail();
      if (this.readyState === "open") return this.onmessage?.({ data });
      if (this.checking || data.byteLength !== 71) return this.fail();
      this.checking = true;
      void this.prove(key, route, data).catch(() => this.fail());
    };
    if (this.tabs) {
      const channel = this.channel = new BroadcastChannel("in-keeping/" + route);
      channel.onmessageerror = () => this.fail();
      channel.onmessage = ({ data }) => {
        if (data === "beat") { this.lastBeat = Date.now(); return; }
        if (!(data instanceof ArrayBuffer)) return this.fail();
        receive(data);
      };
      receive("matched");
    } else {
      const worker = this.worker = new Worker(new URL("./room.worker.ts", import.meta.url), { type: "module" });
      worker.onerror = worker.onmessageerror = () => this.fail();
      worker.onmessage = ({ data }) => receive(data);
      const hello = new Uint8Array(33);
      hello[0] = this.host ? 1 : 2;
      hello.set(tag, 1);
      worker.postMessage(hello.buffer, [hello.buffer]);
    }
    if (this.host) this.proofTimeout = window.setTimeout(() => this.fail(), 15_000);
  }

  private async prove(key: CryptoKey, route: string, packet: ArrayBuffer) {
    const actual = await decrypt(key, this.host ? "ack" : "hello", new Uint8Array(packet));
    if (actual !== route) throw new Error(INVALID);
    if (!this.host) this.send(await encrypt(key, "ack", encoder.encode(route)));
    if (this.readyState !== "connecting") return;
    clearTimeout(this.proofTimeout);
    this.readyState = "open";
    if (this.channel) {
      this.lastBeat = Date.now();
      this.heartbeat = window.setInterval(() => {
        if (Date.now() - this.lastBeat > 150_000) return this.fail();
        this.channel?.postMessage("beat");
      }, 25_000);
    }
    this.onopen?.();
  }

  send(data: ArrayBuffer | Uint8Array) {
    if (this.readyState === "closed" || !this.matched) throw new Error(BROKEN);
    const bytes = data instanceof ArrayBuffer ? data : new Uint8Array(data).buffer;
    this.bufferedAmount += bytes.byteLength;
    if (this.worker) this.worker.postMessage(bytes, [bytes]);
    else if (this.channel) {
      this.channel.postMessage(bytes);
      if (this.bufferedAmount === bytes.byteLength) window.setTimeout(() => {
        this.bufferedAmount = 0;
        this.dispatchEvent(new Event("bufferedamountlow"));
      }, 0);
    } else throw new Error(BROKEN);
  }

  private fail() {
    if (this.readyState === "closed") return;
    this.close();
    this.onclose?.();
  }

  close() {
    if (this.readyState === "closed") return;
    this.readyState = "closed";
    clearTimeout(this.proofTimeout);
    clearInterval(this.heartbeat);
    if (this.channel) {
      this.channel.postMessage("end");
      this.channel.close();
      this.channel = undefined;
    }
    this.worker?.terminate();
    this.worker = undefined;
    this.dispatchEvent(new Event("close"));
  }
}
