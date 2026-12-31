/* global document, requestAnimationFrame */
import assert from "node:assert/strict";
import test from "node:test";
import { start } from "./fixture.mjs";

const button = (p, name) => p.getByRole("button", { name, exact: true });
const disclosure = p => p.locator(".chain-disclosure > summary");
const sample = async p => {
  await button(p, "Explore sample data").click();
  await p.locator("#open-ACL-01").waitFor();
};

async function checkPage(p, sidebar, expanded) {
  const state = await p.evaluate(() => {
    const main = document.querySelector("#main");
    const rect = main.getBoundingClientRect();
    const page = main.querySelector(".overview, .first-use").getBoundingClientRect();
    const queue = main.querySelector(".overview-grid")?.getBoundingClientRect();
    const chain = main.querySelector(".chain-disclosure");
    return {
      sidebar: document.querySelector(".pane-toggle").ariaExpanded, expanded: chain.open,
      dx: page.left + page.width / 2 - rect.left - rect.width / 2,
      dy: page.top + page.height / 2 - rect.top - rect.height / 2,
      top: page.top - rect.top, available: rect.height - page.height,
      reserved: queue ? page.width - queue.width : 0,
      overflow: main.scrollWidth - main.clientWidth,
    };
  });
  const diagnostic = JSON.stringify(state);
  assert.equal(state.sidebar, String(sidebar), diagnostic);
  assert.equal(state.expanded, expanded, diagnostic);
  assert.equal(await p.getByRole("region", { name: "System chain" }).count(), Number(expanded), diagnostic);
  assert.ok(state.overflow <= 1, diagnostic);
  assert.ok(Math.abs(state.dx) <= 1, diagnostic);
  if (!expanded) assert.ok(Math.abs(state.reserved) <= 1, diagnostic);
  if (!sidebar && !expanded && state.available > 80) assert.ok(Math.abs(state.dy) <= 1, diagnostic);
  else assert.ok(state.top >= 0 && state.top <= 46, diagnostic);
}

test("the opening page and issue list center with no reserved rail, independently of either pane", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  for (const loaded of [false, true]) {
    if (loaded) await sample(p);
    await checkPage(p, false, false);
    await button(p, "Show sidebar").click();
    await checkPage(p, true, false);
    await disclosure(p).click();
    await checkPage(p, true, true);
    await button(p, "Hide sidebar").click();
    await checkPage(p, false, true);
    await disclosure(p).click();
    await checkPage(p, false, false);
    if (!loaded) await disclosure(p).click();
  }
  await p.setViewportSize({ width: 1180, height: 445 });
  await p.locator('[data-scope="all"]').click();
  await checkPage(p, false, false);
  await p.locator(".plain-row").last().press("End");
  assert.ok(await p.locator("#main").evaluate(el => el.scrollTop > 0));
});

test("compact navigation overlays either chain state and releases the same reading position", async t => {
  const p = await start(t, { viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" });
  for (const loaded of [false, true]) {
    if (loaded) await sample(p);
    for (const expanded of [false, true]) {
      if (expanded) await disclosure(p).tap();
      await checkPage(p, false, expanded);
      const position = await disclosure(p).boundingBox();
      await button(p, "Workspace menu").tap();
      await p.getByRole("dialog").waitFor();
      assert.deepEqual(await disclosure(p).boundingBox(), position);
      await p.keyboard.press("Escape");
      await checkPage(p, false, expanded);
      assert.deepEqual(await disclosure(p).boundingBox(), position);
    }
  }
});

test("the collapsed queue names its filter, survives a round trip, and can clear it directly", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  await sample(p);
  await disclosure(p).press("Enter");
  await p.locator("#node-auth").press("Enter");
  await disclosure(p).press("Space");
  await button(p, "Clear filter").waitFor();
  await checkPage(p, false, false);
  assert.match(await p.locator("#attention-title").innerText(), /Auth \/ proxy/);
  await p.locator("#open-ACL-01").press("Enter");
  await p.locator(".incident-view").waitFor();
  await p.goBack();
  await p.locator("#open-ACL-01:focus").waitFor();
  await checkPage(p, false, false);
  await button(p, "Clear filter").press("Enter");
  assert.equal(await p.locator("#attention-title:focus").innerText(), "Open issues");
  assert.equal(await p.locator(".plain-row").count(), 12);
  await disclosure(p).press("Enter");
  assert.equal(await p.locator('.chain-node[aria-pressed="true"]').count(), 0);
});

test("keyboard opening enters the current section, Escape returns, and Save follows resize", async t => {
  const p = await start(t);
  await button(p, "Show sidebar").press("Space");
  await p.locator(".primary-nav [aria-current]:focus").waitFor();
  await p.keyboard.press("Escape");
  await p.locator(".pane-toggle:focus").waitFor();
  await button(p, "Show sidebar").press("Enter");
  await p.locator(".app-sidebar .save-status").focus();
  await p.setViewportSize({ width: 850, height: 760 });
  await p.locator(".app-header .save-status:focus").waitFor();
  await p.setViewportSize({ width: 1180, height: 840 });
  await p.locator(".app-sidebar .save-status:focus").waitFor();
});

test("disclosure and list changes ease back to center and keep a sticky summary visible", async t => {
  const p = await start(t);
  await sample(p);
  const positions = await p.evaluate(async () => {
    const summary = document.querySelector(".chain-disclosure > summary");
    const page = document.querySelector(".overview");
    const result = [];
    for (const target of [summary, summary, document.querySelector('[data-scope="all"]')]) {
      const points = [];
      const end = performance.now() + 460;
      target.click();
      while (performance.now() < end) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        const rect = page.getBoundingClientRect();
        points.push([Math.round(rect.width), Math.round(rect.top)]);
      }
      result.push(points);
    }
    return result;
  });
  for (const [i, points] of positions.entries()) {
    const column = i === 2 ? 1 : 0;
    assert.ok(new Set(points.map(point => point[column])).size > 2, JSON.stringify(points));
  }
  await disclosure(p).press("Enter");
  await p.locator(".plain-row").last().press("End");
  await disclosure(p).press("Enter");
  await p.waitForFunction(() => !document.querySelector(".chain-disclosure").open &&
    !document.querySelector(".overview").getAnimations().length && document.getElementById("main").scrollTop === 0);
  assert.ok(await disclosure(p).evaluate(node => node === document.activeElement &&
    node.getBoundingClientRect().top >= document.getElementById("main").getBoundingClientRect().top));
});
