import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { WebSocket } from "ws";
import { attachRoomBridge } from "../scripts/room-bridge.mjs";

const hello = (side, tag) => Buffer.concat([Buffer.from([side]), tag]);
const closed = ws => new Promise(resolve => ws.once("close", resolve));

async function fixture(t, tls = false) {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = "127.0.0.1:" + server.address().port;
  const origin = (tls ? "https://" : "http://") + address;
  const detach = attachRoomBridge(server, origin);
  t.after(() => {
    detach();
    server.close();
  });
  const url = "ws://" + address + "/__ik_room";
  async function open(options = {}, dest = url) {
    const ws = new WebSocket(dest, { origin, handshakeTimeout: 2000, ...options });
    await once(ws, "open");
    assert.equal(ws.extensions, "");
    return ws;
  }
  async function pair(tag = randomBytes(32)) {
    const first = await open(), second = await open();
    const ready = Promise.all([once(first, "message"), once(second, "message")]);
    first.send(hello(2, tag));
    second.send(hello(1, tag));
    for (const [data, binary] of await ready) {
      assert.ok(binary);
      assert.deepEqual(data, Buffer.from([0]));
    }
    return [first, second];
  }
  return { open, pair, url, origin, detach };
}

test("the room bridge accepts only the exact same origin, host, path and secure transport", async t => {
  for (const origin of ["http://example.org", "http://localhost", "https://example.org/",
    "https://user@example.org", "file:///room", "http://127.0.0.1:8080/elsewhere"]) {
    assert.throws(() => attachRoomBridge(createServer(), origin));
  }
  const { open, url, origin } = await fixture(t);
  for (const path of ["?id=3", "/", "/another", "#tag"]) await assert.rejects(open({}, url + path));
  await assert.rejects(open({ origin: undefined }));
  await assert.rejects(open({ origin: "null" }));
  await assert.rejects(open({ origin: origin + ".invalid" }));
  await assert.rejects(open({ headers: { host: "localhost" } }));
  const secure = await fixture(t, true);
  await assert.rejects(secure.open());
});

test("registration requires a binary side and tag and forbids early data or duplicate seats", { timeout: 5000 }, async t => {
  const { open, pair } = await fixture(t);
  const tag = randomBytes(32);
  for (const bad of ["x".repeat(33), Buffer.alloc(32), Buffer.alloc(34), hello(0, tag), hello(3, tag)]) {
    const ws = await open();
    const done = closed(ws);
    ws.send(bad);
    await done;
  }
  const early = await open();
  const ended = closed(early);
  early.send(hello(1, tag));
  early.send(Buffer.from([1]));
  await ended;
  const host = await open();
  host.send(hello(1, tag));
  const duplicate = await open();
  const dropped = closed(duplicate);
  duplicate.send(hello(1, tag));
  await dropped;
  const ready = once(host, "message");
  const guest = await open();
  guest.send(hello(2, tag));
  assert.deepEqual((await ready)[0], Buffer.from([0]));
  const late = await open();
  const refused = closed(late);
  late.send(hello(2, tag));
  await refused;
  const [other] = await pair();
  const reply = once(guest, "message");
  other.send(Buffer.from([99]));
  host.send(Buffer.from([5]));
  assert.deepEqual((await reply)[0], Buffer.from([5]));
  const end = closed(host);
  guest.close();
  await end;
});

test("a maximum-size handoff and following burst reach only the matching peer in order", { timeout: 15_000 }, async t => {
  const { pair } = await fixture(t);
  const [a, b] = await pair();
  const count = 26 * 64 + 64;
  const received = new Promise(resolve => {
    let index = 0;
    b.on("message", (data, binary) => {
      assert.ok(binary);
      assert.equal(data.length, 16_384);
      assert.equal(data.readUInt32BE(), index++);
      if (index === count) resolve();
    });
  });
  for (let i = 0; i < count; i++) {
    const data = Buffer.alloc(16_384);
    data.writeUInt32BE(i);
    a.send(data);
  }
  await received;
  const ack = once(a, "message");
  b.send(Buffer.from([1]));
  assert.deepEqual(await ack, [Buffer.from([1]), true]);
});

test("text, empty messages and oversized frames terminate both ends", { timeout: 5000 }, async t => {
  const { pair } = await fixture(t);
  for (const invalid of ["text", Buffer.alloc(0), Buffer.alloc(16_385)]) {
    const [a, b] = await pair();
    const done = Promise.all([closed(a), closed(b)]);
    b.on("message", () => assert.fail("Unexpected forwarded data"));
    a.send(invalid);
    await done;
  }
});

test("socket admission and control traffic stay bounded", { timeout: 5000 }, async t => {
  const { open, detach } = await fixture(t);
  const clients = await Promise.all(Array.from({ length: 64 }, () => open()));
  await assert.rejects(open());
  const done = Promise.all(clients.map(closed));
  detach();
  await done;

  const { pair } = await fixture(t);
  const [a, b] = await pair();
  const end = Promise.all([closed(a), closed(b)]);
  for (let i = 0; i < 20; i++) a.ping();
  await end;
});

test("missing registration and abandoned pairing free their sockets", { timeout: 5000 }, async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { open } = await fixture(t);
  const silent = await open();
  const expired = closed(silent);
  t.mock.timers.tick(5000);
  await expired;
  const waiting = await open();
  const timeout = closed(waiting);
  waiting.send(hello(2, randomBytes(32)));
  const pong = once(waiting, "pong");
  waiting.ping();
  await pong;
  t.mock.timers.tick(10 * 60_000);
  await timeout;
});

test("missed heartbeats disconnect both peers", { timeout: 5000 }, async t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { pair } = await fixture(t);
  const [a, b] = await pair();
  const end = Promise.all([closed(a), closed(b)]);
  t.mock.timers.tick(30_000);
  t.mock.timers.tick(30_000);
  await end;
});
