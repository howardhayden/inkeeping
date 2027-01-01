/* global window */
// Isolate WebRTC from IndexedDB so every browser page has an independent
// receiver. All requests go to the in-process fixture, with the app's CSP.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { build } from "vite";
import react from "@vitejs/plugin-react";

const playwright = createRequire(import.meta.url)("playwright-core");
const origin = "http://localhost:4303";
const csp = (await readFile(new URL("../../public/_headers", import.meta.url), "utf8")).match(/Content-Security-Policy: (.+)/)[1];

async function fixture(t) {
  const entry = "tests/browser/peer-fixture.tsx";
  const { output } = await build({
    configFile: false, logLevel: "error",
    plugins: [react(), {
      name: "room-harness",
      resolveId(id) { if (id === entry) return process.cwd() + "/" + id; },
      load(id) {
        if (!id.endsWith(entry)) return;
        return `
          import { PeerRoom, hasPeerInvite } from "../../app/peer-room";
          import { createRoot } from "react-dom/client";
          import { StrictMode } from "react";
          window.invited = hasPeerInvite();
          window.received = [];
          const onConnection = send => { window.send = send; };
          const onReceive = payload => { window.received.push(payload); };
          createRoot(document.getElementById("root")).render(
            <StrictMode><PeerRoom role={window.invited ? "Guest desk" : "Systems"} onRoster={value => { window.roster = value; }} onConnection={onConnection} onReceive={onReceive} /></StrictMode>
          );
        `;
      },
    }],
    build: { write: false, rolldownOptions: { input: entry } },
  });
  const source = output.find(asset => asset.type === "chunk").code;
  const engine = process.env.ENGINE || "chromium";
  const browser = await playwright[engine].launch({ headless: true });
  const context = await browser.newContext();
  const errors = [];
  t.after(async () => {
    await browser.close();
    assert.deepEqual(errors, []);
  });
  return async function page(link = origin) {
    const p = await context.newPage();
    p.setDefaultTimeout(12_000);
    p.on("pageerror", error => errors.push(error.message));
    await p.route("**/*", route => {
      const url = route.request().url();
      if (url === origin + "/room.js") return route.fulfill({ contentType: "text/javascript", body: source });
      if (url === origin + "/") return route.fulfill({
        headers: { "Content-Security-Policy": csp }, contentType: "text/html",
        body: '<main id="root"></main><script src="/room.js" type="module"></script>',
      });
      errors.push(url);
      return route.abort();
    });
    await p.goto(link);
    await p.getByRole("heading", { name: "Live room" }).waitFor();
    return p;
  };
}

test("same-profile room exchanges snapshots with two guests, rejects mixed replies and releases senders on exit", async t => {
  const page = await fixture(t);
  const host = await page();
  const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
  async function pair(second = false) {
    await click(host, process.env.TEST_MDNS === "1" ? (second ? "Invite another guest" : "Create invitation") : "Invite another tab");
    const url = await host.getByLabel("Private invitation").inputValue();
    const guest = await page(url);
    assert.equal(guest.url(), origin + "/");
    assert.equal(await guest.evaluate(() => window.invited), true);
    assert.equal(await guest.getByLabel("Invitation link").inputValue(), url);
    await click(guest, "Prepare reply");
    const reply = await guest.getByLabel("Your reply").inputValue();
    if (second) {
      await host.getByLabel("Guest reply").fill("wrong");
      await click(host, "Connect guest");
      await host.getByRole("alert").waitFor();
    }
    await host.getByLabel("Guest reply").fill(reply);
    await click(host, "Connect guest");
    await guest.getByText("Connected to the host").waitFor();
    await host.getByText(second ? /Hosting · 2/ : /Hosting · 1/).waitFor();
    return guest;
  }
  const a = await pair();
  await assert.rejects(a.evaluate(() => window.send("early")), /Wait for the host/);
  const b = await pair(true);
  await host.evaluate(() => Promise.all([window.send("館".repeat(300_000)), window.send("next")]));
  for (const guest of [a, b]) {
    await guest.waitForFunction(() => window.received.length === 2);
    assert.deepEqual(await guest.evaluate(() => [window.received[0].length, window.received[1]]), [300000, "next"]);
  }
  for (const p of [host, a, b]) {
    await p.waitForFunction(() => window.roster?.roles.length === 3);
    assert.deepEqual(await p.evaluate(() => window.roster.roles), ["Systems", "Guest desk", "Guest desk"]);
  }
  assert.equal(await host.evaluate(() => window.roster.self), 0);
  assert.deepEqual((await Promise.all([a, b].map(p => p.evaluate(() => window.roster.self)))).sort(), [1, 2]);
  await a.evaluate(() => window.send("proposed"));
  await host.waitForFunction(() => window.received.includes("proposed"));
  assert.equal(await b.evaluate(() => window.received.length), 2);
  await click(a, "Leave room");
  await host.getByText(/Hosting · 1/).waitFor();
  await b.waitForFunction(() => window.roster?.roles.length === 2);
  assert.equal(await a.evaluate(() => window.roster), undefined);
  await host.evaluate(() => window.send("accepted"));
  await b.waitForFunction(() => window.received.includes("accepted"));
  await click(host, "Close room");
  await b.waitForFunction(() => window.send === null);
  assert.equal(await host.evaluate(() => window.send), null);
});
