/* global document, getComputedStyle, requestAnimationFrame */
import assert from "node:assert/strict";
import test from "node:test";
import { engine, start } from "./fixture.mjs";

const nav = (p, label) => p.locator(".primary-nav button").filter({ hasText: label });
const reader = (p, view) => p.getByRole("main", { name: view, exact: true });

// Observe the outgoing and incoming surfaces separately. Looking only at
// transition-duration misses an instant React swap or an interrupted filter.
async function trace(p, act) {
  const stream = await p.evaluateHandle(() => {
    const main = document.querySelector("#main");
    const nav = document.querySelector(".primary-nav") ?? document.querySelector(".app-header");
    const samples = [];
    const done = new Promise((resolve, reject) => {
      const deadline = Date.now() + 5000;
      let start;
      function sample() {
        if (Date.now() > deadline) return reject(new Error("Page did not turn and settle"));
        const style = getComputedStyle(main);
        if (main.inert || start !== undefined) {
          start ??= performance.now();
          const blur = parseFloat(style.filter.match(/[\d.]+/)?.[0] ?? "0");
          const rect = nav.getBoundingClientRect();
          samples.push({ view: main.ariaLabel, inert: main.inert, opacity: Number(style.opacity),
            blur, nav: [rect.x, rect.y, rect.width, getComputedStyle(nav).filter], ms: performance.now() - start });
          if (!main.inert && !blur) return resolve(samples);
        }
        requestAnimationFrame(sample);
      }
      sample();
    });
    return { done };
  });
  try {
    await act();
    return await stream.evaluate(({ done }) => done);
  } finally {
    await stream.dispose();
  }
}

test("the reader turns both ways through opaque type while the navigation stays put", async t => {
  const p = await start(t);
  await p.getByRole("button", { name: "Show sidebar" }).press("Enter");
  for (const [from, to, action] of [
    ["Overview", "Records", () => nav(p, "Records").click()],
    ["Records", "Overview", () => p.goBack()],
    ["Overview", "Records", () => p.getByRole("button", { name: "Forward" }).click()],
  ]) {
    const frames = await trace(p, action);
    const old = frames.filter(f => f.view === from);
    const fresh = frames.filter(f => f.view === to);
    assert.ok(old.length >= 3 && fresh.length >= 3);
    assert.ok(old.every(f => f.inert) && fresh.every(f => !f.inert));
    assert.ok(frames.every(f => f.opacity === 1));
    assert.equal(new Set(frames.map(f => JSON.stringify(f.nav))).size, 1);
    assert.equal(frames[0].nav[3], "none");
    assert.ok(old.some(f => f.blur > 0 && f.blur < 4.8));
    assert.ok(fresh.some(f => f.blur > 0 && f.blur < 4.8));
    assert.ok(Math.max(...old.map(f => f.blur)) > 4.8 && fresh[0].blur > 4.5);
    assert.ok(fresh[0].ms > 350 && fresh.at(-1).ms - fresh[0].ms > 350);
    assert.equal(fresh.at(-1).blur, 0);
    assert.equal(await reader(p, to).evaluate(el => el === document.activeElement), true);
    t.diagnostic(JSON.stringify({ from, to, usable: Math.round(fresh[0].ms), settled: Math.round(fresh.at(-1).ms) }));
  }
});

test("a new sidebar destination supersedes a turn, and returning mid-turn leaves no old timer", async t => {
  const p = await start(t);
  await p.getByRole("button", { name: "Show sidebar" }).press("Enter");
  const frames = await trace(p, async () => {
    await nav(p, "Records").click();
    await p.waitForFunction(() => getComputedStyle(document.querySelector("#main")).filter.includes("blur("));
    await nav(p, "Services").click();
    assert.equal(await nav(p, "Services").getAttribute("aria-current"), "page");
  });
  assert.deepEqual([...new Set(frames.map(f => f.view))], ["Overview", "Services"]);
  assert.equal(new URL(p.url()).search, "?view=services");
  await nav(p, "Reports").click();
  await nav(p, "Services").click();
  await reader(p, "Services").waitFor();
  await p.getByRole("button", { name: "Find", exact: true }).click();
  const input = p.getByRole("combobox", { name: "Find" });
  await input.fill("not in the catalog");
  await p.getByRole("status").filter({ hasText: "No matches" }).waitFor();
  await p.keyboard.press("Escape");
  assert.equal(await p.locator(".window-title").textContent(), "Services");
  assert.equal(await p.locator("main").getAttribute("aria-label"), "Services");
  assert.ok(await p.locator(".jump-toggle").evaluate(el => el === document.activeElement));
});

test("reduced motion settles a pending turn immediately, including history", async t => {
  const p = await start(t);
  await p.getByRole("button", { name: "Show sidebar" }).press("Enter");
  await nav(p, "Changes").click();
  await p.locator("main[inert]").waitFor();
  await p.emulateMedia({ reducedMotion: "reduce" });
  await reader(p, "Changes").waitFor();
  await nav(p, "Overview").click();
  assert.equal(await reader(p, "Overview").count(), 1);
  await p.goBack();
  await reader(p, "Changes").waitFor();
  if (engine === "chromium") {
    await p.emulateMedia({ reducedMotion: "no-preference", forcedColors: "active" });
    await nav(p, "Records").click();
    assert.equal(await reader(p, "Records").count(), 1);
  }
  assert.equal(await p.locator("main").evaluate(el => getComputedStyle(el).filter), "none");
});

test("only the changing results move, and keyboard or field input can take over immediately", async t => {
  const p = await start(t);
  await p.getByRole("button", { name: "Show sidebar" }).press("Enter");
  await p.getByRole("button", { name: "Explore sample data" }).click();
  const all = p.locator('[data-scope="all"]');
  await all.click();
  const inMotion = el => el.evaluate(node => node.getAnimations().some(a =>
    a.effect.getKeyframes().some(frame => frame.filter) && a.playState === "running"));
  assert.ok(await inMotion(p.locator(".queue-list")));
  assert.equal(await inMotion(p.locator(".system-chain")), false);
  await nav(p, "Records").press("Enter");
  await reader(p, "Records").waitFor();
  const field = p.getByRole("searchbox");
  await field.fill("Bell");
  assert.equal(await inMotion(p.locator("#main")), false);
  await p.keyboard.press("ArrowDown");
  assert.equal(await p.locator(".record-row:focus").count(), 1);
  await p.keyboard.press("ArrowDown");
  assert.ok(await inMotion(p.locator(".inspector")));
  assert.equal(await inMotion(p.locator(".record-list")), false);
  await p.keyboard.press("ArrowRight");
  assert.equal(await p.locator("#record-detail-title:focus").count(), 1);
  assert.equal(await inMotion(p.locator(".inspector")), false);
});

test("Find releases a resizing list as soon as keyboard navigation starts", async t => {
  const p = await start(t);
  await p.getByRole("button", { name: "Explore sample data" }).click();
  await p.locator("#open-ACL-01").waitFor();
  await p.getByRole("button", { name: "Find", exact: true }).click();
  const input = p.getByRole("combobox", { name: "Find" });
  const list = p.getByRole("listbox", { name: "Destinations" });
  const resizing = () => list.evaluate(node => node.getAnimations().some(a =>
    a.playState === "running" && a.effect.getKeyframes().some(frame => frame.height)));
  await input.fill("ACL-01");
  assert.equal(await list.getByRole("option").count(), 1);
  assert.ok(await resizing());
  await list.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
  await input.fill("");
  assert.ok(await resizing());
  await p.keyboard.press("ArrowDown");
  assert.equal(await resizing(), false);
  assert.equal(await input.getAttribute("aria-activedescendant"), await list.getByRole("option").nth(1).getAttribute("id"));
});

function checkFog(frames, from, to) {
  assert.deepEqual([...new Set(frames.map(frame => frame.view))], [from, to]);
  assert.ok(frames.every(frame => frame.opacity === 1));
  const leaving = frames.filter(frame => frame.view === from);
  const arriving = frames.filter(frame => frame.view === to);
  assert.ok(leaving.some(frame => frame.inert && frame.blur > 0 && frame.blur < 4.8));
  assert.ok(Math.max(...leaving.map(frame => frame.blur)) > 4.5);
  assert.ok(arriving[0].blur > 4.5, to + " should arrive behind the fog");
  assert.ok(arriving.some(frame => !frame.inert && frame.blur > 0 && frame.blur < 4.5));
  assert.equal(arriving.at(-1).blur, 0);
}

test("Find clicks, a linked issue and Back use the same fog and preserve destination focus", async t => {
  const p = await start(t);
  const button = name => p.getByRole("button", { name, exact: true });
  await button("Explore sample data").click();
  await p.locator("#open-ACL-01").waitFor();
  for (const [query, focus] of [["subscription", "service-register"], ["North Coast journals", "service-entry-title"]]) {
    await button("Find").click();
    await p.getByRole("combobox", { name: "Find" }).fill(query);
    const option = p.getByRole("option").first();
    await option.waitFor();
    checkFog(await trace(p, () => option.click()), "Overview", "Services");
    assert.equal(await p.evaluate(() => document.activeElement.id), focus);
    checkFog(await trace(p, () => button("Back").click()), "Services", "Overview");
  }
  checkFog(await trace(p, () => p.locator("#open-ACL-01").click()), "Overview", "Incidents");
  assert.equal(await p.evaluate(() => document.activeElement.id), "incident-detail-title");
  checkFog(await trace(p, () => p.goBack()), "Incidents", "Overview");
  assert.equal(await p.evaluate(() => document.activeElement.id), "open-ACL-01");
});

test("touch navigation and the register reader reveal both directions, including an already selected service", async t => {
  const p = await start(t, { viewport: { width: 390, height: 820 }, hasTouch: true });
  const button = name => p.getByRole("button", { name, exact: true });
  checkFog(await trace(p, () => p.locator(".first-tasks button").tap()), "Overview", "Services");
  checkFog(await trace(p, () => button("Back").tap()), "Services", "Overview");
  await button("Explore sample data").tap();
  await p.locator("#open-ACL-01").waitFor();
  await button("Workspace menu").tap();
  checkFog(await trace(p, () => nav(p, "Services").tap()), "Overview", "Services");
  const moving = () => p.locator(".service-layout").evaluate(el => el.getAnimations().some(a =>
    a.playState === "running" && a.effect.getKeyframes().some(frame => frame.filter)));
  await p.locator(".service-row.selected").tap();
  await p.locator("#service-entry-title:focus").waitFor();
  assert.ok(await moving());
  await p.locator(".service-editor .return-list").tap();
  await p.locator(".service-row.selected:focus").waitFor();
  assert.ok(await moving());
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.locator(".service-row.selected").tap();
  await p.locator("#service-entry-title:focus").waitFor();
  assert.equal(await moving(), false);
});

test("a second task inside Services clears only its register and yields to the next key", async t => {
  const p = await start(t);
  await p.getByRole("button", { name: "Explore sample data" }).click();
  await p.locator("#open-ACL-01").waitFor();
  const field = p.getByRole("combobox", { name: "Find" });
  const find = async query => {
    await p.getByRole("button", { name: "Find", exact: true }).click();
    await field.fill(query);
  };
  await find("subscription");
  await field.press("Enter");
  assert.equal(await p.evaluate(() => document.activeElement.id), "service-register");
  await find("conservation");
  await p.getByRole("option").first().click();
  const register = p.locator("#service-register:focus");
  assert.equal(await register.inputValue(), "preservation");
  const active = () => p.locator(".service-layout").evaluate(el =>
    el.getAnimations().some(a => a.playState === "running" && a.effect.getKeyframes().some(frame => frame.filter)));
  assert.ok(await active());
  assert.equal(await p.locator("#main").evaluate(node => node.inert), false);
  await register.press("Tab");
  assert.equal(await active(), false);
});

const hasFog = surface => surface.evaluate(el => el.getAnimations().some(animation =>
  animation.playState === "running" && animation.effect.getKeyframes().some(frame => frame.filter)));
const settled = surface => surface.evaluate(el => Promise.allSettled(el.getAnimations().map(a => a.finished)).then(() => true));

test("linked record, incident, revision and workspace controls turn the whole page, while history filters reveal only the list", async t => {
  const p = await start(t);
  const button = name => p.getByRole("button", { name, exact: true });
  await button("Explore sample data").click();
  await p.locator("#open-ACL-01").waitFor();
  checkFog(await trace(p, () => p.locator("#open-ACL-01").click()), "Overview", "Incidents");
  checkFog(await trace(p, () => p.locator(".case-source").click()), "Incidents", "Records");
  checkFog(await trace(p, () => p.locator(".related-case").first().click()), "Records", "Incidents");
  checkFog(await trace(p, () => button("Link a change").click()), "Incidents", "Changes");
  await p.getByLabel("History for").selectOption({ label: "Catalog records" });
  assert.ok(await hasFog(p.locator(".revision-pages")));
  assert.equal(await hasFog(p.locator(".revision-list")), false);
  await p.locator(".save-status").click();
  checkFog(await trace(p, () => button("Manage workspaces in Reports").click()), "Changes", "Reports");
  assert.equal(await p.evaluate(() => document.activeElement.id), "local-workspaces-title");
});

test("compact readers reveal their selected entry and return list without blurring the toolbar", async t => {
  const p = await start(t, { viewport: { width: 390, height: 820 }, hasTouch: true });
  await p.getByRole("button", { name: "Explore sample data" }).tap();
  await p.locator("#open-ACL-01").waitFor();
  for (const label of ["Records", "Incidents"]) {
    await p.getByRole("button", { name: "Workspace menu" }).tap();
    await nav(p, label).tap();
    const main = reader(p, label);
    await main.waitFor();
    await settled(main);
    const row = p.locator(".record-row.selected");
    await row.tap();
    await p.locator(".inspector h2:focus").waitFor();
    assert.ok(await hasFog(p.locator(".split-view")), label + " inspector");
    assert.equal(await hasFog(p.locator(".app-header")), false);
    await p.locator(".return-list").tap();
    await p.locator(".record-row.selected:focus").waitFor();
    assert.ok(await hasFog(p.locator(".split-view")), label + " list");
    await p.emulateMedia({ reducedMotion: "reduce" });
    // Media events arrive during rendering, after the protocol reply.
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await hasFog(p.locator(".split-view")), false);
    await p.emulateMedia({ reducedMotion: "no-preference" });
  }
});

test("workspace sheets reveal the changed section and release fields on first focus", async t => {
  const p = await start(t);
  await p.locator(".team-toggle").click();
  const panel = p.locator(".team-panels");
  await p.getByRole("button", { name: "Hold", exact: true }).click();
  assert.ok(await hasFog(panel));
  await p.getByLabel("Workspace hold").focus();
  assert.equal(await hasFog(panel), false);
  await p.getByRole("button", { name: "Send feedback", exact: true }).click();
  assert.ok(await hasFog(panel));
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.getByRole("button", { name: "Team", exact: true }).click();
  assert.equal(await hasFog(panel), false);
});

test("Archives keeps the compact reveal when heading focus lands and when returning to a schema", async t => {
  const p = await start(t, { viewport: { width: 390, height: 820 }, hasTouch: true });
  await p.getByRole("button", { name: "Workspace menu" }).tap();
  checkFog(await trace(p, () => nav(p, "Archives").tap()), "Overview", "Archives");
  await p.getByLabel("Name", { exact: true }).fill("Sample maps");
  await p.getByRole("button", { name: "Create", exact: true }).tap();
  const pane = p.locator(".archive-layout");
  await p.locator("#archive-entry-title:focus").waitFor();
  assert.ok(await hasFog(pane));
  await p.locator(".schema-stage .return-list").tap();
  await p.locator(".schema-row.selected:focus").waitFor();
  assert.ok(await hasFog(pane));
  await p.locator(".schema-row.selected").tap();
  await p.locator("#archive-entry-title:focus").waitFor();
  assert.ok(await hasFog(pane));
});

test("import review and decision panels clear independently of the sheet heading", async t => {
  const p = await start(t);
  await p.locator(".import-toggle").click();
  await p.getByLabel("Choose library data").setInputFiles({
    name: "test.csv", mimeType: "text/csv", buffer: Buffer.from("id,title\nTEST-1,Working harbor\n"),
  });
  const pages = p.locator(".import-pages");
  await p.locator("#continue-review").waitFor();
  assert.ok(await hasFog(p.locator(".import-review")));
  await p.locator("#continue-review").click();
  await p.locator("#import-title:focus").waitFor();
  assert.ok(await hasFog(pages));
  assert.equal(await hasFog(p.locator(".panel-heading")), false);
  await p.getByRole("button", { name: "Back to review" }).click();
  await p.locator("#continue-review:focus").waitFor();
  assert.ok(await hasFog(pages));
});
