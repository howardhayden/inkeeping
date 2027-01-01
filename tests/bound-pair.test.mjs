import test from "node:test";
import assert from "node:assert/strict";
import { BoundPair, invitationRoute } from "../app/bound-pair.ts";
import { pack, unpack } from "../app/peer-transport.ts";
import { startRoomServer } from "../scripts/room-server.mjs";

function emulateSite(t) {
  const mock = { location: new URL("https://private.example"), Worker: class {},
    document: { documentElement: { dataset: { roomBridge: "v1" } } } };
  for (const [key, value] of Object.entries(mock)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old);
      else delete globalThis[key];
    });
  }
  return mock;
}

test("one approved reply binds the two ephemeral keys and excludes a different holder of the same invitation", async t => {
  const mock = emulateSite(t);
  for (const route of ["tabs", "bridge"]) {
    const pair = new BoundPair(route);
    const invitation = await pair.invite(Date.now() + 60_000);
    assert.equal(new URL(invitation).search, "");
    assert.equal(invitationRoute(invitation), route);
    const otherRoute = new BoundPair(route === "tabs" ? "bridge" : "tabs");
    await assert.rejects(otherRoute.reply(invitation));
    const approved = await new BoundPair(route).reply(invitation);
    const other = await new BoundPair(route).reply(invitation);
    const unrelated = await new BoundPair(route).invite(Date.now() + 60_000);
    const wrong = await new BoundPair(route).reply(unrelated);
    await assert.rejects(pair.connect(wrong.code));
    await assert.rejects(pair.connect(approved.code + "X"));
    await assert.rejects(new BoundPair(route).reply(invitation + "X"));
    const host = await pair.connect(approved.code);
    assert.deepEqual(host.tag, approved.tag);
    assert.notDeepEqual(host.tag, other.tag);
    assert.equal(host.key.extractable, false);
    assert.equal(approved.key.extractable, false);
    const packet = await pack(host.key, true, 0, "sample");
    assert.equal(await unpack(approved.key, true, 0, packet), "sample");
    await assert.rejects(unpack(other.key, true, 0, packet));
    await assert.rejects(unpack(approved.key, false, 0, packet));
    await assert.rejects(unpack(approved.key, true, 1, packet));
    await assert.rejects(pair.connect(approved.code));
    await assert.rejects(pair.connect(other.code));
    await assert.rejects(new BoundPair(route).invite(Date.now() - 100));
    await assert.rejects(new BoundPair(route).invite(Date.now() + 3_600_000));
  }
  mock.document.documentElement.dataset = {};
  assert.throws(() => new BoundPair("bridge"));
});

test("only the dedicated room worker can connect, to the exact same-host room path", async t => {
  await assert.rejects(startRoomServer({ address: "0.0.0.0" }));
  const server = await startRoomServer();
  t.after(() => server.close());
  const page = await fetch(server.origin);
  assert.match(page.headers.get("content-security-policy"), /connect-src 'none'/);
  const html = await page.text();
  assert.match(html, /data-room-bridge="v1"/);
  const script = html.match(/src="(\/assets\/index-[\w-]+\.js)"/)[1];
  const app = await fetch(server.origin + script);
  assert.match(app.headers.get("content-security-policy"), /connect-src 'none'/);
  const worker = (await app.text()).match(/\/assets\/room\.worker-[\w-]+\.js/)[0];
  const response = await fetch(server.origin + worker);
  assert.equal(response.headers.get("content-security-policy"),
    "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; connect-src " + server.origin.replace("http:", "ws:") + "/__ik_room");
  for (const name of ["/__ik_room", "/scripts/room-server.mjs", "/_headers", "/../package.json"]) {
    assert.equal((await fetch(server.origin + name)).status, 404);
  }
  assert.equal((await fetch(server.origin + "/__ik_room", { method: "POST" })).status, 403);
});
