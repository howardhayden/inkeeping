import test from "node:test";
import assert from "node:assert/strict";
import { makeInvite, readInvite, pack, unpack, PeerInbox, PEER_BYTES, PEER_HASH, SIGNAL_LIMIT, revisionDelta, expandRevision } from "../app/peer-transport.ts";

const site = "https://example.test";
const sdp = "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
const expiration = () => Date.now() + 60_000;
const header = n => {
  const data = new ArrayBuffer(4);
  new DataView(data).setUint32(0, n);
  return data;
};

test("one-use room links carry encrypted data-channel information in the fragment", async () => {
  const expires = expiration();
  const { link, key } = await makeInvite(site, sdp, expires);
  assert.equal(key.extractable, false);
  assert.ok(link.startsWith(site + "/" + PEER_HASH));
  assert.ok(!link.includes("webrtc"));
  assert.equal(new URL(link).search, "");
  const guest = await readInvite(site, link);
  assert.deepEqual([guest.expires, guest.sdp], [expires, sdp]);
  assert.equal(guest.key.extractable, false);
  const other = await makeInvite(site, sdp, expires);
  assert.notEqual(other.link, link);
  await assert.rejects(readInvite("https://other.test", link));
  await assert.rejects(readInvite(site, link + ".junk"));
  await assert.rejects(readInvite(site, link + "a".repeat(SIGNAL_LIMIT)));
  await assert.rejects(readInvite(site, link.slice(0, -8) + "n3KxE0nX"));
  await assert.rejects(makeInvite(site, sdp + "m=audio 123 GSM", expires));
  await assert.rejects(makeInvite(site, sdp, Date.now() - 5000));
});

test("authenticated updates are bound to the particular pairing, direction and sequence", async () => {
  const { link, key } = await makeInvite(site, sdp, expiration());
  const guest = await readInvite(site, link);
  const other = await makeInvite(site, sdp, expiration());
  const text = JSON.stringify({ title: "Överföring", notes: "中".repeat(70_000) });
  const packet = await pack(key, true, 0, text);
  assert.equal(await unpack(guest.key, true, 0, packet), text);
  await assert.rejects(unpack(guest.key, false, 0, packet));
  await assert.rejects(unpack(guest.key, true, 1, packet));
  await assert.rejects(unpack(other.key, true, 0, packet));
  const inbox = new PeerInbox();
  assert.equal(inbox.accept(header(packet.length)), undefined);
  for (let i = 0; i < packet.length; i += 16384) {
    const result = inbox.accept(packet.slice(i, i + 16384).buffer);
    if (i + 16384 < packet.length) assert.equal(result, undefined);
    else assert.equal(await unpack(guest.key, true, 0, result), text);
  }
  packet[15] ^= 1;
  await assert.rejects(unpack(guest.key, true, 0, packet));
});

test("an encrypted delta reuses the earlier history, preserves UTF-8 and charges the full reconstructed size", async () => {
  const { key } = await makeInvite(site, sdp, expiration());
  const saved = "書籍".repeat(50_000);
  const previous = JSON.stringify({ id: "a", revisions: [saved + "😀"], audit: [1] });
  const update = JSON.stringify({ id: "longer", revisions: [saved + "😁", "new"], audit: [1, 2] });
  assert.equal(revisionDelta("", previous), previous);
  assert.equal(expandRevision("", previous), previous);
  const wire = revisionDelta(previous, update);
  assert.ok(wire.length < 128);
  const box = await pack(key, true, 1, wire);
  const received = await unpack(key, true, 1, box);
  let charged = 0;
  assert.equal(expandRevision(previous, received, count => { charged += count; }), update);
  assert.equal(charged, Buffer.byteLength(update));
  assert.throws(() => expandRevision("", received));
  assert.throws(() => expandRevision(previous, received.slice(0, 12)));
  assert.throws(() => expandRevision(previous, "Δ000099999999"));
  const inbox = new PeerInbox();
  assert.throws(() => inbox.chargeExpansion(PEER_BYTES * 2 + 1));
});

test("bounded assembly rejects invalid sizes, short frames, and bursts before dispatch", async () => {
  const { key } = await makeInvite(site, sdp, expiration());
  await assert.rejects(pack(key, true, 0, ""));
  await assert.rejects(pack(key, true, 0, "a".repeat(PEER_BYTES + 1)));
  const inbox = new PeerInbox();
  for (const value of [null, "ok", new ArrayBuffer(0), header(0), header(PEER_BYTES + 100), new ArrayBuffer(5)]) {
    assert.throws(() => new PeerInbox().accept(value));
  }
  inbox.accept(header(90));
  assert.throws(() => inbox.accept(new ArrayBuffer(31)));
  const flood = new PeerInbox();
  for (let i = 0; i < 24; i++) {
    flood.accept(header(55));
    flood.accept(new ArrayBuffer(55));
  }
  assert.throws(() => flood.accept(header(55)));
});

test("the host refuses unsolicited guest updates and releases incomplete transfers", async t => {
  // Drive only the channel events and timers. The separate browser test
  // exercises real negotiation, direction checks and message exchange.
  const { PeerLink } = await import("../app/peer-transport.ts");
  const channels = [];
  const callbacks = {
    opened() {},
    received() { assert.fail("An incomplete update reached the controller."); },
    dropped(reason) { errors.push(reason); },
  };
  const errors = [];
  const timers = new Map();
  let serial = 0;
  const fakeWindow = {
    setTimeout(handler, ms) {
      timers.set(++serial, { handler, ms });
      return serial;
    },
  };
  const connections = class {
    createDataChannel() {
      const channel = { readyState: "open", close() { this.readyState = "closed"; } };
      channels.push(channel);
      return channel;
    }
    close() {}
  };
  const originals = new Map();
  t.after(() => {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  for (const [name, value] of Object.entries({
    window: fakeWindow, RTCPeerConnection: connections, clearTimeout: id => timers.delete(id),
  })) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
  new PeerLink(true, callbacks);
  channels[0].onmessage({ data: header(55) });
  assert.match(errors[0], /before the first handoff/);
  assert.equal(channels[0].readyState, "closed");
  assert.equal(timers.size, 0);
  new PeerLink(false, callbacks);
  channels[1].onmessage({ data: header(20_000) });
  const stalled = [...timers.values()].find(t => t.ms === 30_000);
  assert.ok(stalled);
  stalled.handler();
  assert.match(errors[1], /transfer stalled/);
  assert.equal(channels[1].readyState, "closed");
  assert.equal(timers.size, 0);
});
