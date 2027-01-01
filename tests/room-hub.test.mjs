import test from "node:test";
import assert from "node:assert/strict";
import { RoomHub } from "../worker/room-hub.ts";
import { FRAME, PEER_BYTES, OVERHEAD } from "../app/peer-crypto.ts";

const minute = 60_000;
const bytes = length => new ArrayBuffer(length);
function hello(side, tag = 1) {
  const data = new Uint8Array(33).fill(tag);
  data[0] = side;
  return data.buffer;
}
function length(size) {
  const header = bytes(4);
  new DataView(header).setUint32(0, size);
  return header;
}

// This boundary needs Workers' 101 Response extension and a paired socket.
// Model only those APIs. All registration, flow and timing code is real.
class Socket extends EventTarget {
  readyState = 0;
  bufferedAmount = 0;
  sent = [];
  accept() { this.readyState = 1; }
  send(data) { this.sent.push(data); }
  receive(data) { this.dispatchEvent(new MessageEvent("message", { data })); }
  close(code = 1000) {
    if (this.readyState === 3) return;
    this.code = code;
    this.readyState = 3;
    this.dispatchEvent(Object.assign(new Event("close"), { code }));
  }
}

function fixture(t) {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: 100_000 });
  const mock = {
    WebSocketPair: class { 0 = new Socket(); 1 = this[0]; },
    Response: class { constructor(_body, init) { Object.assign(this, init); } },
  };
  for (const [key, value] of Object.entries(mock)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  const hub = new RoomHub();
  const upgrade = (method = "GET", headers = { Upgrade: "websocket" }) =>
    hub.fetch({ method, headers: new Headers(headers) });
  function open() {
    const result = upgrade();
    assert.equal(result.status, 101);
    assert.equal(result.webSocket.binaryType, "arraybuffer");
    return result.webSocket;
  }
  function register(tag = 1, guestFirst = false) {
    const host = open(), guest = open();
    const hostHello = () => host.receive(hello(1, tag));
    const guestHello = () => guest.receive(hello(2, tag));
    if (guestFirst) { guestHello(); hostHello(); }
    else { hostHello(); guestHello(); }
    for (const socket of [host, guest]) {
      assert.deepEqual(socket.sent, [bytes(1)]);
      socket.sent = [];
    }
    return [host, guest];
  }
  function pair(tag = 1) {
    const [host, guest] = register(tag);
    host.receive(bytes(71));
    guest.receive(bytes(71));
    return [host, guest];
  }
  function active(tag = 1) {
    const [host, guest] = pair(tag);
    transfer(host, 100);
    transfer(guest, 64);
    host.sent = [];
    guest.sent = [];
    return [host, guest];
  }
  return { upgrade, open, register, pair, active };
}

function transfer(sender, size) {
  sender.receive(length(size));
  const block = bytes(FRAME);
  while (size > 0) {
    sender.receive(size >= FRAME ? block : bytes(size));
    size -= FRAME;
  }
}
const stopped = sockets => sockets.forEach(socket => assert.equal(socket.readyState, 3));

test("hub limits upgrades and releases vacant seats without a persistent store", t => {
  const { upgrade, open } = fixture(t);
  assert.equal(upgrade("POST").status, 400);
  assert.equal(upgrade("GET", {}).status, 400);
  const sockets = Array.from({ length: 64 }, open);
  assert.equal(upgrade().status, 429);
  sockets[0].close();
  assert.equal(upgrade().status, 429);
  t.mock.timers.tick(125);
  const last = open();
  assert.equal(upgrade().status, 429);
  t.mock.timers.tick(4_875);
  stopped(sockets);
  assert.equal(last.readyState, 1);
  last.receive(hello(2));
  t.mock.timers.tick(10 * minute);
  stopped([last]);
  open().close();
});

test("hub requires exactly one binary registration on each side and isolates routes", t => {
  const { open, register } = fixture(t);
  for (const bad of ["text", bytes(32), bytes(34), hello(0), hello(3)]) {
    const socket = open();
    socket.receive(bad);
    stopped([socket]);
  }
  const early = open();
  early.receive(hello(1));
  early.receive(bytes(71));
  stopped([early]);
  const first = open(), duplicate = open();
  first.receive(hello(1));
  duplicate.receive(hello(1));
  stopped([duplicate]);
  assert.equal(first.readyState, 1);
  first.close();
  const [host, guest] = register(1, true);
  const unrelated = register(2);
  const third = open();
  third.receive(hello(2));
  stopped([third]);
  const proof = bytes(71);
  host.receive(proof);
  assert.deepEqual(guest.sent, [proof]);
  assert.deepEqual(unrelated.map(s => s.sent), [[], []]);
  guest.close();
  assert.equal(host.code, 1000);
  stopped([host, guest]);
  assert.ok(unrelated.every(s => s.readyState === 1));
});

test("proof sequence, initial snapshot, and bounded guest announcement must precede edits", t => {
  const { register, pair } = fixture(t);
  for (const [side, size] of [[1, 71], [0, 70], [0, 72]]) {
    const sockets = register();
    sockets[side].receive(bytes(size));
    stopped(sockets);
  }
  const duplicateProof = register();
  duplicateProof[0].receive(bytes(71));
  duplicateProof[0].receive(bytes(71));
  stopped(duplicateProof);
  const early = pair();
  early[0].receive(length(38));
  early[1].receive(length(42));
  stopped(early);
  const impatient = pair();
  transfer(impatient[0], 900);
  impatient[0].receive(length(90));
  stopped(impatient);
  const oversized = pair();
  transfer(oversized[0], 900);
  oversized[1].receive(length(1025 + OVERHEAD));
  stopped(oversized);
});

test("opaque maximum-length transfers arrive in order and both sides can send after introduction", t => {
  const { pair } = fixture(t);
  const [host, guest] = pair();
  transfer(host, PEER_BYTES + OVERHEAD);
  assert.equal(guest.sent.length, 2 + Math.ceil((PEER_BYTES + OVERHEAD) / FRAME));
  assert.equal(guest.sent.at(-1).byteLength, OVERHEAD);
  transfer(guest, 80);
  const first = bytes(FRAME), second = bytes(7), back = bytes(100);
  const header = length(FRAME + 7), reply = length(100);
  host.receive(header);
  guest.receive(reply);
  host.receive(first);
  guest.receive(back);
  host.receive(second);
  assert.deepEqual(guest.sent.slice(-3), [header, first, second]);
  assert.deepEqual(host.sent.slice(-2), [reply, back]);
  assert.equal(host.readyState, 1);
});

test("invalid frames, stalled output, socket errors and incomplete messages stop both sides", t => {
  const { active } = fixture(t);
  for (const payload of ["text", bytes(0), bytes(3), bytes(FRAME + 1), length(OVERHEAD), length(PEER_BYTES + OVERHEAD + 1)]) {
    const sockets = active();
    sockets[0].receive(payload);
    stopped(sockets);
  }
  const short = active();
  short[0].receive(length(63));
  short[0].receive(bytes(62));
  stopped(short);
  for (const backlog of [NaN, 1024 * 1024]) {
    const sockets = active();
    sockets[1].bufferedAmount = backlog;
    sockets[0].receive(length(32));
    stopped(sockets);
  }
  const broken = active();
  broken[0].send = () => { throw new Error("Socket closed"); };
  broken[1].receive(length(500));
  stopped(broken);
  const dropped = active();
  dropped[1].dispatchEvent(new Event("error"));
  stopped(dropped);
  const stalled = active();
  stalled[0].receive(length(100));
  t.mock.timers.tick(20_000);
  transfer(stalled[1], 100);
  t.mock.timers.tick(10_000);
  stopped(stalled);
});

test("hub budgets bound bursts of tiny transfers, declared bytes and aggregate throughput", t => {
  const { pair, active } = fixture(t);
  const [a, b] = active();
  for (let i = 0; i < 23; i++) transfer(a, 40);
  assert.equal(a.readyState, 1);
  a.receive(length(50));
  stopped([a, b]);
  const [c, d] = active();
  transfer(c, PEER_BYTES + OVERHEAD);
  c.receive(length(PEER_BYTES + OVERHEAD));
  stopped([c, d]);
  // The aggregate cap supports three guests receiving two maximum-size
  // packets each. The next simultaneous maximum burst must be cut short.
  t.mock.timers.tick(15_000);
  for (let i = 1; i <= 4; i++) {
    const sockets = pair(i);
    transfer(sockets[0], PEER_BYTES + OVERHEAD);
    if (i <= 3) {
      transfer(sockets[1], 71);
      transfer(sockets[0], PEER_BYTES + OVERHEAD);
      assert.equal(sockets[0].readyState, 1);
    } else stopped(sockets);
  }
});

test("hub enforces proof and idle deadlines, active lifetime and stale state on arrival", t => {
  const { register, active, open } = fixture(t);
  const unproved = register();
  t.mock.timers.tick(15_000);
  stopped(unproved);
  const idle = active();
  t.mock.timers.tick(30 * minute);
  stopped(idle);
  const live = active();
  for (let i = 0; i < 11; i++) {
    t.mock.timers.tick(20 * minute);
    transfer(live[0], 70);
    assert.equal(live[0].readyState, 1);
  }
  t.mock.timers.tick(20 * minute);
  stopped(live);
  const stale = open();
  t.mock.timers.setTime(Date.now() + 6_000);
  stale.receive(hello(1));
  stopped([stale]);
});
