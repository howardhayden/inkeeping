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
    const nav = document.querySelector(".primary-nav");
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
