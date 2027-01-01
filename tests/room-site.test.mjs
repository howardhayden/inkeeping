import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import site from "../worker/room-site.ts";

const origin = "https://rooms.inkeep.ing";
const socket = origin + "/__ik_room";
const headers = {
  host: "rooms.inkeep.ing", origin, upgrade: "websocket", "sec-websocket-version": "13",
  "cf-connecting-ip": "192.0.2.3",
};
function fixture(limited = false) {
  const calls = [];
  return {
    calls,
    env: {
      ROOM_ADMISSION: { async limit({ key }) { assert.equal(key, "192.0.2.3"); calls.push("check"); return { success: !limited }; } },
      ROOM_HUB: {
        idFromName(name) { assert.equal(name, "rooms-v1"); return "hub"; },
        get(id) {
          assert.equal(id, "hub");
          return { fetch(req) {
            calls.push("upgrade");
            assert.deepEqual([...req.headers], [["upgrade", "websocket"]]);
            assert.equal(req.url, socket);
            return new Response("accepted");
          } };
        },
      },
      ASSETS: { fetch() { calls.push("asset"); return new Response("static", { headers: { "set-cookie": "unwanted=1" } }); } },
    },
  };
}

test("public rooms reject out-of-scope upgrades before admission and use a single quota-bound hub", async () => {
  const { calls, env } = fixture();
  for (const changes of [
    { origin: "https://inkeep.ing" }, { origin: "null" }, { origin: "" },
    { host: "localhost" }, { "sec-websocket-version": "8" }, { "sec-websocket-protocol": "secret" },
    { authorization: "not allowed" }, { "cf-connecting-ip": "" }, { upgrade: "other" },
  ]) {
    assert.equal((await site.fetch(new Request(socket, { headers: { ...headers, ...changes } }), env)).status, 403);
  }
  for (const url of [socket + "?code=test", origin + "/", "http://rooms.inkeep.ing/__ik_room",
    "https://inkeep.ing/__ik_room", "http://127.0.0.1:3000/__ik_room"]) {
    assert.equal((await site.fetch(new Request(url, { headers }), env)).status, 403);
  }
  assert.equal((await site.fetch(new Request(socket, { method: "POST", headers }), env)).status, 403);
  assert.deepEqual(calls, []);
  const full = fixture(true);
  assert.equal((await site.fetch(new Request(socket, { headers }), full.env)).status, 429);
  assert.deepEqual(full.calls, ["check"]);
  const accepted = await site.fetch(new Request(socket, { headers: { ...headers, cookie: "irrelevant" } }), env);
  assert.equal(await accepted.text(), "accepted");
  assert.deepEqual(calls, ["check", "upgrade"]);
});

test("the public room host permits only the transport worker to open the one secure socket", async () => {
  const { env } = fixture();
  for (const path of ["/", "/assets/index-test.js", "/assets/batch.worker-test.js", "/assets/room.worker-test.js"]) {
    const response = await site.fetch(new Request(origin + path, { headers: { host: headers.host } }), env);
    const policy = response.headers.get("content-security-policy");
    if (path.includes("room.worker")) assert.ok(policy.endsWith("connect-src wss://rooms.inkeep.ing/__ik_room"));
    else assert.match(policy, /connect-src 'none'/);
    assert.equal(response.headers.has("set-cookie"), false);
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
  }
  env.ROOM_ADMISSION.limit = () => { throw new Error("rate checks unavailable"); };
  assert.equal((await site.fetch(new Request(socket, { headers }), env)).status, 503);
});

test("the separate public release has no database binding, analytics, alternate URL or preview", async () => {
  const config = JSON.parse(await readFile("rooms.wrangler.jsonc", "utf8"));
  assert.equal(config.name, "in-keeping-rooms");
  assert.deepEqual(config.routes, [{ pattern: "rooms.inkeep.ing", custom_domain: true }]);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.observability.enabled, false);
  assert.equal(config.assets.run_worker_first, true);
  assert.equal(config.ratelimits[0].name, "ROOM_ADMISSION");
  assert.equal(config.durable_objects.bindings.length, 1);
  for (const name of ["kv_namespaces", "d1_databases", "r2_buckets", "unsafe", "vars", "tail_consumers", "analytics_engine_datasets"]) {
    assert.equal(config[name], undefined);
  }
});
