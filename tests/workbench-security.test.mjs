import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { readFile } from "node:fs/promises";
import { acquireSharing, verifyOutgoing } from "../app/sharing-lock.ts";
import { createBlankWorkspace, recordWorkspaceAction } from "../app/lab-core.ts";
import { createLocalWorkspace, saveLocalWorkspace, deleteLocalWorkspace } from "../app/lab-storage.ts";
import { batchName } from "../app/batch-store.ts";
import { catalogChannel, validRequest, validReply } from "../app/batch-channel.ts";
import { makeInvite } from "../app/peer-transport.ts";
import { bindAssets, verifyIntegrity } from "../scripts/asset-integrity.mjs";
import { SECURITY_HEADERS } from "../security-headers.ts";

const start = () => ({ kind: "start", file: new File(["id,title\n1,Title"], "books.csv"), name: batchName() });
const search = id => ({ kind: "search", id, text: "Title", gaps: false, offset: 0 });
const ready = { kind: "ready", summary: { recordCount: 1, missing: 0, format: "CSV" }, lastParseMs: 25 };
const result = { offset: 0, count: 1, all: [1], rows: [{ ordinal: 1, title: "Title", reference: "1" }] };

test("the catalog channel rejects unrequested metadata, invalid windows, unknown messages and mismatched IDs", () => {
  assert.ok(validRequest(start(), 0));
  for (const request of [null, {}, { ...start(), name: "foreign" }, { ...start(), other: 1 }, search(1)]) {
    assert.equal(validRequest(request, 0), false);
  }
  assert.ok(validRequest(search(1), 1));
  assert.ok(validRequest({ kind: "select", ordinals: [1] }, 1));
  for (const request of [start(), { ...search(1), text: "a".repeat(129) }, { ...search(1), offset: -1 },
    { kind: "select", ordinals: [1, 1] }, { kind: "select", ordinals: [2] }]) {
    assert.equal(validRequest(request, 1), false);
  }
  const results = { kind: "results", id: 1, result };
  assert.ok(validReply(results, search(1), 1));
  assert.equal(validReply(results, search(2), 1), false);
  assert.equal(validReply({ ...ready, summary: { ...ready.summary, header: "omitted" } }, start(), 0), false);
  for (const r of [{ ...result, all: [2] }, { ...result, count: 2 }, { ...result, rows: [] },
    { ...result, rows: [{ ...result.rows[0], body: "raw" }] }]) {
    assert.equal(validReply({ ...results, result: r }, search(1), 1), false);
  }
});

function channel() {
  const sent = [], received = [];
  const worker = {
    postMessage(m) { sent.push(m); },
    terminate() { this.stopped = true; },
  };
  const job = catalogChannel(worker, data => received.push(data), () => { worker.cleaned = true; });
  job.postMessage(start());
  return { worker, sent, received, job };
}
test("only the latest queued search runs and unsolicited selection terminates a catalog session", () => {
  const { worker, sent, received, job } = channel();
  worker.onmessage({ data: ready });
  for (let n = 1; n < 10; n++) job.postMessage(search(n));
  assert.equal(sent.length, 2);
  worker.onmessage({ data: { kind: "results", result, id: 1 } });
  assert.deepEqual(sent.slice(1).map(m => m.id), [1, 9]);
  worker.onmessage({ data: { kind: "selection", file: start().file } });
  assert.equal(received.at(-1).kind, "error");
  assert.ok(worker.stopped && worker.cleaned);
  job.postMessage(search(10));
  assert.equal(sent.length, 3);
});

test("repeated progress cannot postpone a stuck scan and cancellation discards queued work", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { worker, received } = channel();
  const progress = { kind: "progress", progress: { bytes: 3, records: 0 } };
  worker.onmessage({ data: progress });
  t.mock.timers.tick(44_000);
  worker.onmessage({ data: progress });
  t.mock.timers.tick(1_100);
  assert.ok(worker.cleaned);
  assert.deepEqual(received.map(r => r.kind), ["progress", "error"]);
  const next = channel();
  next.job.stop();
  t.mock.timers.tick(60_000);
  assert.equal(next.received.length, 0);
  assert.ok(next.worker.cleaned);
});

test("automatic sharing rejects contention without queuing and releases the per-desk lock", async () => {
  const held = new Set();
  const locks = { async request(name, options, visit) {
    assert.deepEqual(options, { ifAvailable: true, mode: "exclusive" });
    if (held.has(name)) return visit(null);
    held.add(name);
    try { await visit({ name }); } finally { held.delete(name); }
  } };
  const first = await acquireSharing("desk", locks);
  await assert.rejects(acquireSharing("desk", locks), /Another tab/);
  const other = await acquireSharing("other-desk", locks);
  first.release();
  other.release();
  await Promise.resolve();
  assert.equal(held.size, 0);
  const resumed = await acquireSharing("desk", locks);
  resumed.release();
  await assert.rejects(acquireSharing("desk", null), /manual backup/);
});

test("outgoing handoffs require the exact clean generation, even after a missed tab notification", async () => {
  const w = await createBlankWorkspace("Shared desk");
  const saved = await createLocalWorkspace(w);
  await verifyOutgoing(saved, w);
  const edited = await recordWorkspaceAction(w, "Save local workspace");
  await assert.rejects(verifyOutgoing(saved, edited), /changed/);
  const latest = await saveLocalWorkspace(saved.id, edited, saved.token);
  await assert.rejects(verifyOutgoing(saved, w), /changed/);
  await verifyOutgoing(latest, edited);
  await deleteLocalWorkspace(saved.id, latest.token);
  await assert.rejects(verifyOutgoing(latest, edited));
});

test("only single data-channel descriptions with direct host candidates on a trusted origin are accepted", async () => {
  const base = "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
  const expiry = Date.now() + 60000;
  const candidate = "a=candidate:1 1 udp 100 127.0.0.1 53992 typ host\r\n";
  for (const host of ["127.0.0.1", "abc.local", "2001:db8::1"]) {
    await makeInvite("http://127.0.0.1:43217", base + candidate.replace("127.0.0.1", host), expiry);
  }
  for (const invalid of [base.replace("webrtc-datachannel", "other"), base + "m=audio 9 UDP 0\r\n",
    base + candidate.replace("127.0.0.1", "remote.example"), base + candidate.replace("host", "relay"),
    base + candidate.repeat(65), base + "c=IN IP4 remote.example\r\n", base + "a=ssrc:111\r\n"]) {
    await assert.rejects(makeInvite("https://example.test", invalid, expiry));
  }
  await assert.rejects(makeInvite("http://example.test", base, expiry));
  await assert.rejects(makeInvite("https://example.test/other", base, expiry));
});

test("the packaged app binds styles, entry modules, worker bytes and exact header policy to the source build", async () => {
  assert.match(await verifyIntegrity(), /^[0-9a-f]{96}$/);
  const headers = await readFile(new URL("../dist/client/_headers", import.meta.url), "utf8");
  for (const [name, value] of SECURITY_HEADERS) assert.ok(headers.split("\n").includes("  " + name + ": " + value), name);
  const html = await readFile(new URL("../dist/client/index.html", import.meta.url), "utf8");
  assert.ok((html.match(/integrity="sha384-/g) ?? []).length >= 3);
  assert.throws(() => bindAssets(html, {}), /Missing local code asset/);
  assert.throws(() => bindAssets('<script src="https://example.test/remote.js"></script>', {}), /local code asset/);
});
