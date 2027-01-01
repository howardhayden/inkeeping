/* global window, document, getComputedStyle, DOMMatrix, requestAnimationFrame, IDBDatabase */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { engine, openNavigation, origin, start } from "./fixture.mjs";

const current = (page) => page.evaluate(() => document.activeElement.id);
const click = (page, name) => page.getByRole("button", { name, exact: true }).click();
const nav = async (page, number) => {
  await openNavigation(page);
  const item = page.locator(".primary-nav button").nth(number - 1);
  await item.click();
  // Wait for the live reader before inspecting the result. A declined
  // discard leaves the old reader active immediately.
  await page.locator("main:not([inert])").waitFor();
};
const text = (page, selector) => page.locator(selector).innerText();
const sample = async (page) => {
  await click(page, "Import");
  await click(page, "Sample data");
  await page.locator("#open-ACL-01").waitFor();
};
const openChain = async (page) => {
  const chain = page.locator(".chain-disclosure");
  assert.equal(await chain.getAttribute("open"), null);
  await chain.locator(":scope > summary").click();
  await chain.locator("#node-source").waitFor();
};
const sampleWithChain = async (page) => {
  await sample(page);
  await openChain(page);
};

test("hover, focus, filters, exact destinations, Back and draft cancellation", async (t) => {
  const p = await start(t);
  await openChain(p);
  assert.equal(await p.locator("[data-health=empty]").count(), 6);
  assert.equal(await p.locator(".edge-pulse").count(), 0);
  const [picker] = await Promise.all([p.waitForEvent("filechooser"), click(p, "Import a file")]);
  await picker.setFiles({ name: "test.csv", mimeType: "text/csv", buffer: Buffer.from("id,title\nTEST-1,Working harbor\n") });
  await p.locator('#import-panel[aria-busy="false"] .import-review').waitFor();
  assert.equal(await current(p), "import-title");
  assert.equal(await p.locator(".plain-row").count(), 0);
  await p.keyboard.press("Escape");
  await click(p, "Import");
  assert.equal(await current(p), "import-title");
  await p.keyboard.press("Escape");
  assert.equal(await p.evaluate(() => document.activeElement.textContent.trim()), "Import");
  await sampleWithChain(p);
  assert.equal(await p.locator(".plain-row").count(), 5);
  assert.equal(await p.locator('.queue-switch [aria-pressed="true"]').getAttribute("data-scope"), "blocking");
  assert.equal(await p.locator(".plain-row[data-blocked=true]").count(), 5);
  assert.match(await text(p, "#open-ACL-01 .row-subject"), /Coastal adaptation and working harbors/);
  await p.locator('[data-scope="all"]').click();
  const node = p.locator("#node-auth");
  await node.hover();
  assert.match(await text(p, ".chain-detail"), /2 open incidents · 2 affected records/);
  assert.equal(await p.locator(".plain-row").count(), 12);
  assert.equal(await node.getAttribute("aria-pressed"), "false");
  await node.click();
  assert.equal(await current(p), "node-auth");
  assert.equal(await p.locator(".plain-row").count(), 2);
  assert.equal(await p.locator("[data-downstream=true]").getAttribute("id"), "node-fulfillment");
  await p.keyboard.press("Escape");
  assert.equal(await current(p), "node-auth");
  assert.equal(await p.locator(".plain-row").count(), 12);
  await nav(p, 2);
  await p.getByRole("searchbox").fill("nothing should match");
  await nav(p, 1);
  await p.locator("#node-normalize").focus();
  await p.keyboard.press("Enter");
  assert.equal(await p.locator(".plain-row").count(), 1);
  await p.locator(".plain-row").click();
  await p.locator(".records-view .inspector").waitFor();
  assert.equal(await current(p), "finding-FORMAT_CONFLICT:BIB-102884:1");
  assert.match(await text(p, ".inspector"), /BIB-102884/);
  await p.goBack();
  await p.locator("#attention-title").waitFor();
  assert.equal(await current(p), "open-FORMAT_CONFLICT:BIB-102884:1");
  assert.equal(await p.locator(".plain-row").count(), 1);
  await p.locator("#node-auth").click();
  await p.locator("#open-ACL-06").click();
  await p.locator("#incident-detail-title").waitFor();
  assert.equal(await current(p), "incident-detail-title");
  assert.equal(await p.locator(".record-row").count(), 2);
  await p.getByText("Update incident", { exact: true }).click();
  await p.getByLabel("Add note").fill("Keep this draft");
  p.once("dialog", (dialog) => dialog.dismiss());
  await click(p, "Link a change");
  assert.equal(await p.getByLabel("Add note").inputValue(), "Keep this draft");
  assert.match(await text(p, ".inspector .eyebrow"), /ACL-06/);
  await p.getByLabel("Add note").fill("");
  await p.getByLabel("System stage").selectOption("");
  await p.getByRole("searchbox").fill("ACL-02");
  assert.equal(await p.locator(".record-row").count(), 1);
  assert.match(await text(p, ".inspector .eyebrow"), /ACL-02/);
  await p.goBack();
  await p.goBack();
  await p.goBack();
  await p.locator("#overview-title").waitFor();
  assert.equal(new URL(p.url()).search, "");
});

test("previews identify rows, filters stay put and keyboard navigation remembers the result", async (t) => {
  const p = await start(t, { reducedMotion: "reduce" });
  await sampleWithChain(p);
  const layout = () => p.locator(".queue-switch button").evaluateAll(items => items.map(item => {
    const { x, y, width, height } = item.getBoundingClientRect();
    return [item.dataset.scope, x, y, width, height];
  }));
  const positions = await layout();
  assert.deepEqual(positions.map(([name]) => name), ["all", "blocking", "finding", "incident"]);
  const rows = p.locator(".plain-row");
  const tint = (row) => row.evaluate(el => getComputedStyle(el).backgroundColor);
  await p.mouse.move(0, 0);
  const base = await tint(rows.first());
  await p.locator("#node-auth").hover();
  assert.equal(await rows.count(), 5);
  assert.equal(await tint(rows.first()), base);
  assert.notEqual(await tint(p.locator("#open-ACL-01")), base);
  await p.locator("#node-normalize").click();
  assert.deepEqual(await layout(), positions);
  const action = p.locator(".see-results");
  const location = await action.boundingBox();
  await p.locator("#node-auth").hover();
  assert.deepEqual(await action.boundingBox(), location);
  const blocking = p.locator('[data-scope="blocking"]');
  assert.match(await blocking.innerText(), /Blocking\s*0/);
  await blocking.click();
  assert.match(await text(p, ".queue-empty"), /No blocking issues at this stage/);
  await click(p, "Show all issues");
  assert.equal(await rows.count(), 1);
  await click(p, "Clear filter");
  await blocking.click();
  assert.deepEqual(await layout(), positions);
  const ids = await rows.evaluateAll(items => items.map(item => item.id));
  await rows.first().focus();
  for (const [key, index] of [["ArrowDown", 1], ["End", -1], ["ArrowUp", -2], ["Home", 0]]) {
    await p.keyboard.press(key);
    assert.equal(await current(p), ids.at(index));
  }
  await p.keyboard.press("Enter");
  await p.locator(".inspector").waitFor();
  await p.goBack();
  const returned = p.locator('.plain-row[data-returned="true"]');
  await returned.waitFor();
  assert.equal(await current(p), ids[0]);
  await blocking.focus();
  assert.notEqual(await tint(returned), base);
  await p.locator('[data-scope="all"]').click();
  assert.equal(await returned.count(), 0);
});

test("touch selection keeps the chosen stage and first match in view when both fit", async (t) => {
  const p = await start(t, { hasTouch: true, reducedMotion: "reduce", viewport: { width: 390, height: 690 } });
  await p.getByRole("button", { name: "Explore sample data" }).tap();
  await p.locator(".overview .chain-disclosure > summary").tap();
  const stage = p.locator("#node-auth");
  await stage.tap();
  await p.locator('#node-auth[aria-pressed="true"]').waitFor();
  const main = await p.locator("#main").boundingBox();
  const first = await p.locator(".plain-row").first().boundingBox();
  assert.ok((await stage.boundingBox()).y >= main.y);
  assert.ok(first.y + first.height <= main.y + main.height + 1, JSON.stringify({ main, first }));
  assert.equal(await current(p), "node-auth");
});

test("paths pulse, stall, settle and reverse on the actual controls", async (t) => {
  const p = await start(t);
  await sampleWithChain(p);
  assert.equal(await p.locator(".route .route-mark.blocked").count(), 3);
  assert.equal(await p.locator(".chain-node svg, .plain-row svg, .route circle").count(), 0);
  assert.deepEqual(await p.locator(".station").allTextContents(), ["Blocked", "Review", "Blocked", "Review", "Blocked", "Review"]);
  assert.equal(await p.locator(".flow-edge.broken").count(), 3);
  assert.equal(await p.locator(".broken .edge-pulse").count(), 0);
  const pulse = p.locator(".edge-pulse:visible").first();
  const positions = await pulse.evaluate(async (element) => {
    const animation = element.getAnimations()[0];
    await animation.ready;
    animation.pause();
    const read = (fraction) => {
      // Pulses start out of phase. Compare two points in the same cycle.
      const { duration, delay } = animation.effect.getTiming();
      animation.currentTime = delay + duration * (1 + fraction);
      return parseFloat(getComputedStyle(element).strokeDashoffset);
    };
    const offsets = [read(.22), read(.6)];
    animation.play();
    return offsets;
  });
  assert.ok(positions[1] < positions[0], positions.join(","));
  await click(p, "Pause flow");
  assert.equal(await p.locator(".edge-pulse:visible").count(), 0);
  await click(p, "Resume flow");
  const movement = await p.locator("#node-auth").evaluate(async (node) => {
    node.click();
    await new Promise(requestAnimationFrame);
    const transition = node.getAnimations().find((item) => item.transitionProperty === "transform");
    if (!transition) throw new Error("Missing spring transition");
    await transition.ready;
    transition.pause();
    const read = (fraction) => {
      transition.currentTime = transition.effect.getTiming().duration * fraction;
      return new DOMMatrix(getComputedStyle(node).transform).m42;
    };
    const points = [read(.1), read(.44), read(.88)];
    document.getElementById("node-normalize").click();
    await new Promise(requestAnimationFrame);
    document.getElementById("node-auth").click();
    await new Promise(requestAnimationFrame);
    const animations = Array.from(document.querySelectorAll(".chain-node")).flatMap((item) => item.getAnimations());
    for (const item of animations) if (item.playState === "paused") item.play();
    await Promise.allSettled(animations.map((item) => item.finished));
    return { points, settled: new DOMMatrix(getComputedStyle(node).transform).m42 };
  });
  t.diagnostic(JSON.stringify(movement));
  assert.ok(movement.points[1] < -3 && movement.points[0] > -2 && movement.points[2] > movement.points[1]);
  assert.ok(Math.abs(movement.settled + 3) < .05);
  assert.equal(await p.locator(".chain-node[aria-pressed=true]").getAttribute("id"), "node-auth");
  await p.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await p.locator(".edge-pulse:visible").count(), 0);
  const skips = p.locator(".skip-link");
  assert.equal(await skips.count(), 2);
  for (const link of await skips.all()) {
    const box = await link.boundingBox();
    assert.ok(box.y + box.height <= 0);
  }
  assert.equal(await p.locator("#node-auth").evaluate((item) => getComputedStyle(item).transform), "none");
  await p.locator("#node-discovery").click();
  assert.equal(await p.locator(".plain-row").count(), 5);
});

test("revision → incident → technical timeline survives save, reload and unlink", async (t) => {
  const p = await start(t);
  await sampleWithChain(p);
  await nav(p, 6);
  const nextPrefix = "https://route.example.org/login?url=";
  await p.getByLabel("Proxy prefix").fill(nextPrefix);
  await click(p, "Apply changes");
  await p.locator(".revision-list article").nth(1).waitFor();
  const revision = p.locator(".revision-list article").first();
  const id = await revision.getAttribute("id");
  await revision.locator(".field-changes summary").click();
  assert.deepEqual(await revision.locator(".field-changes dd").allTextContents(), [
    "Beforehttps://proxy.example.org/login?url=",
    "After" + nextPrefix,
  ]);
  await revision.getByRole("button", { name: /Link change/ }).click();
  assert.equal(await p.locator("#link-stage").inputValue(), "auth");
  await p.locator(".link-form select").last().selectOption("ACL-01");
  assert.equal(await p.locator(".report-check input").isChecked(), false);
  await p.locator(".report-check input").check();
  await click(p, "Add link");
  await p.locator(".change-link").waitFor();
  assert.equal(await current(p), id.replace("revision-", "link-"));
  await nav(p, 1);
  await p.locator("#node-auth").click();
  assert.match(await text(p, ".recent-changes"), /Proxy prefix/);
  await p.locator(".recent-changes button").first().click();
  await p.locator(".revision-list").waitFor();
  assert.equal(await current(p), id);
  await p.locator(".change-link button").first().click();
  await p.locator(".incident-path").waitFor();
  assert.deepEqual(await p.locator(".incident-path li").allTextContents(), ["06 Changes", "Auth / proxy"]);
  await click(p, "View in Reports");
  await p.locator(".report-timeline").waitFor();
  assert.match(await current(p), /^report-/);
  assert.equal(await p.locator(".report-timeline li").count(), 1);
  const backup = p.locator("details.workspace-backup");
  assert.equal(await backup.locator("input[type=file]").isVisible(), false);
  await backup.locator("summary").click();
  assert.ok(await backup.locator("input[type=file]").isVisible());
  await backup.locator("summary").click();
  assert.ok(await p.getByRole("button", { name: /Download public notice/ }).isDisabled());
  await p.getByLabel("Workspace name", { exact: true }).fill("Chain test");
  await click(p, "Create workspace");
  await p.locator(".notice-bar").getByText(/Created and saved/).waitFor();
  const [download] = await Promise.all([
    p.waitForEvent("download"), p.getByRole("button", { name: /Download technical report/ }).click(),
  ]);
  const html = await readFile(await download.path(), "utf8");
  assert.ok(html.includes(id.replace("revision-", "")));
  assert.ok(html.includes("06 Changes → Auth / proxy"));
  assert.match(html, /change-timeline-caption/);
  assert.doesNotMatch(html, /<script\b/i);
  const offline = await p.context().newPage();
  await offline.setViewportSize({ width: 320, height: 660 });
  // Load the standalone report without triggering a browser favicon request.
  await offline.setContent(html);
  await offline.getByRole("link", { name: "Incidents and linked changes" }).click();
  await offline.locator("#cell-07-title:focus").waitFor({ timeout: 5000 });
  const timeline = offline.locator(".staff-timeline");
  assert.ok(await timeline.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  assert.equal(await timeline.getByRole("columnheader").count(), 7);
  assert.match(await timeline.getByRole("rowheader").innerText(), /ACL-01/);
  assert.ok(await timeline.locator(".column-label").first().isVisible());
  await offline.emulateMedia({ media: "print" });
  assert.ok(await timeline.locator(".column-label").first().isHidden());
  assert.ok(await offline.locator(".staff-index").isHidden());
  await offline.close();
  await p.reload();
  await p.getByRole("button", { name: /Open saved workspace/ }).click();
  await p.locator(".report-timeline li").waitFor();
  await click(p, "Incident ACL-01");
  assert.match(await text(p, ".inspector .eyebrow"), /ACL-01/);
  await click(p, "View change");
  p.once("dialog", (dialog) => dialog.accept());
  await p.getByRole("button", { name: /^Unlink/ }).click();
  await p.locator(".change-link").waitFor({ state: "detached" });
  await nav(p, 7);
  assert.equal(await p.locator(".report-timeline li").count(), 0);
  await p.getByRole("button", { name: /Save current session/ }).click();
  await p.locator(".notice-bar").getByText(/Changes saved to/).waitFor();
  await p.reload();
  await p.getByRole("button", { name: /Open saved workspace/ }).click();
  await p.locator(".notice-bar").getByText(/External proof is not restored/).waitFor();
  assert.equal(await p.locator(".report-timeline li").count(), 0);
  await p.goto(origin);
  await click(p, "Saved workspaces");
  assert.equal(await current(p), "reading-heading");
  assert.equal(await text(p, "#reading-heading"), "Saved workspaces");
  assert.ok(await p.getByRole("button", { name: /Open saved workspace/ }).isEnabled());
});

test("narrow layout, constrained height, forced colors and touch keep all controls reachable", async (t) => {
  const p = await start(t, { hasTouch: true });
  await sampleWithChain(p);
  for (const width of [320, 390, 519, 521, 680, 681, 920, 921, 935, 937, 960, 1000, 1024, 1151, 1440]) {
    await p.setViewportSize({ width, height: width === 320 ? 256 : 810 });
    const layout = await p.locator(".chain-node").evaluateAll((items) => items.map((node) => {
      const { left, right, height } = node.getBoundingClientRect();
      return { left, right, height, overflow: node.scrollWidth - node.clientWidth };
    }));
    assert.equal(layout.length, 6);
    const headerFits = await p.locator(".app-header").evaluate(el => {
      const commands = [...el.children].map(child => child.getBoundingClientRect()).filter(rect => rect.width);
      // Gecko can round adjacent DOMRect edges differently at fractional widths.
      return el.scrollWidth <= el.clientWidth + 1 && commands.every((rect, i) => !i || commands[i-1].right <= rect.left + 0.001);
    });
    assert.ok(headerFits, `Header overlaps at ${width}px`);
    assert.ok(layout.every(({ left, right, height, overflow }) => left >= 0 && right <= width && height >= 44 && overflow <= 1), JSON.stringify({ width, layout }));
    assert.equal(await p.locator("#main").evaluate((main) => main.scrollWidth - main.clientWidth), 0, String(width));
  }
  await p.setViewportSize({ width: 390, height: 820 });
  if (engine === "chromium") await p.emulateMedia({ forcedColors: "active" });
  await p.getByRole("button", { name: "Workspace menu" }).waitFor();
  const mark = await p.locator(".route-mark.blocked").first().boundingBox();
  assert.equal(await p.evaluate(({ x, y, width, height }) =>
    document.elementFromPoint(x + width / 2, y + height / 2)?.closest(".chain-node")?.id, mark), "node-source");
  await p.touchscreen.tap(mark.x + mark.width / 2, mark.y + mark.height / 2);
  assert.equal(await text(p, "#attention-title"), "Source");
  assert.equal(await current(p), "node-source");
  assert.match(await text(p, ".chain-detail"), /2 affected records/);
  await p.locator(".plain-row").tap();
  await p.locator(".records-view .inspector").waitFor();
  assert.match(await current(p), /^finding-IDENTIFIER_DUPLICATE:/);
  assert.equal(await p.evaluate(() => document.documentElement.scrollTop), 0);
  assert.equal((await p.locator(".app-header").boundingBox()).y, 0);
  await p.goBack();
  await p.locator("#node-auth").tap();
  await p.locator("#open-ACL-01").tap();
  await p.locator("#incident-detail-title").waitFor();
  assert.equal(await current(p), "incident-detail-title");
  // macOS WebKit uses Option-Tab for all controls when keyboard navigation is off.
  await p.keyboard.press(engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab");
  assert.match(await p.evaluate(() => document.activeElement.textContent.trim()), /Coastal adaptation.*Open record BIB-00814/);
  await p.keyboard.press(engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab");
  assert.equal(await p.evaluate(() => document.activeElement.textContent.trim()), "Link a change");
});

test("guided start, linked records and an explicit pause survive input and view changes", async (t) => {
  const p = await start(t);
  assert.equal(await p.locator(".chain-map").isVisible(), false);
  await openChain(p);
  await p.locator("#node-normalize").click();
  await p.locator("#node-normalize").evaluate(async node => {
    await new Promise(requestAnimationFrame);
    await Promise.allSettled(node.getAnimations({ subtree: true }).map(item => item.finished));
  });
  await click(p, "Explore sample data");
  await p.locator(".queue-tools").waitFor();
  assert.equal(await current(p), "main");
  await openChain(p);
  assert.equal(await p.locator(".chain-node[aria-pressed=true], .chain-node[data-downstream=true]").count(), 0);
  assert.equal(await p.locator(".station").evaluateAll(items => items.flatMap(item => item.getAnimations()).length), 0);
  await click(p, "Pause flow");
  await p.locator(".chain-key summary").click();
  await click(p, "Show Source issues");
  assert.equal(await current(p), "node-source");
  for (const [key, target] of [["ArrowRight", "normalize"], ["End", "fulfillment"], ["ArrowUp", "auth"], ["Home", "source"]]) {
    await p.keyboard.press(key);
    assert.equal(await current(p), "node-" + target);
    assert.equal(await text(p, "#attention-title"), "Source");
    assert.equal(await p.locator(".plain-row").count(), 1);
  }
  await p.locator("#node-auth").hover();
  assert.equal(await text(p, "#attention-title"), "Source");
  assert.match(await text(p, ".stage-brief"), /Preview.*Auth \/ proxy/);
  assert.equal(await p.locator(".chain-node[aria-pressed=true]").getAttribute("id"), "node-source");
  assert.equal(await p.locator(".plain-row").count(), 1);
  await click(p, "View results");
  assert.equal(await current(p), "attention-title");
  await p.locator(".plain-row").click();
  await p.locator(".records-view .inspector").waitFor();
  assert.match(await current(p), /^finding-IDENTIFIER_DUPLICATE:/);
  assert.equal(await p.locator(".finding-item:visible").count(), 1);
  await p.getByText("Other findings on this record", { exact: false }).click();
  assert.equal(await p.locator(".finding-item:visible").count(), 4);
  await click(p, "Inspect BIB-004103 · Duplicate stable identifier");
  assert.match(await current(p), /^finding-IDENTIFIER_DUPLICATE:/);
  assert.match(await text(p, ".record-row.selected"), /BIB-004103/);
  await p.goBack();
  await p.locator(".chain-disclosure[open] #node-source").waitFor();
  assert.equal(await p.locator(".edge-pulse:visible").count(), 0);
  await click(p, "Resume flow");
  await click(p, "Clear filter");
  assert.equal(await current(p), "node-source");
  assert.equal(await p.locator(".plain-row").count(), 12);
  await p.locator(".chain-key summary").click();
  assert.match(await text(p, ".chain-key"), /Live services are never contacted/);
  assert.match(await text(p, ".chain-key .summary-line"), /6 catalog records/);
});

test("a real mapping change reaches exactly the chosen incident and the opted-in staff timeline", async (t) => {
  const p = await start(t);
  await sampleWithChain(p);
  await nav(p, 3);
  await p.getByRole("button", { name: /Nightly authority reconciliation/ }).click();
  await p.getByLabel(/Mapping version/).fill("authority-map-4");
  await click(p, "Apply changes");
  await p.locator(".notice-bar").waitFor();
  await nav(p, 1);
  await p.locator("#node-discovery").click();
  await p.locator("#open-ACL-02").click();
  await click(p, "Link a change");
  const revision = p.locator(".revision-list article").first();
  await revision.getByRole("button", { name: /Link change/ }).click();
  assert.match(await revision.locator(".revision-heading strong").innerText(), /Mapping version/);
  assert.equal(await p.locator("#link-stage").inputValue(), "normalize");
  assert.equal(await p.locator(".link-form select").last().inputValue(), "ACL-02");
  assert.match(await text(p, "#link-help"), /came after the incident opened/);
  assert.ok(await p.getByRole("button", { name: "Edit configuration" }).isDisabled());
  await p.locator(".report-check input").check();
  await click(p, "Add link");
  await revision.locator(".change-link").waitFor();
  await revision.locator(".link-form").waitFor({ state: "detached" });
  assert.ok(await p.getByRole("button", { name: "Edit configuration" }).isEnabled());
  await p.locator(".change-link button").first().click();
  await p.locator(".incident-path").waitFor();
  assert.deepEqual(await p.locator(".incident-path li").allTextContents(), ["06 Changes", "Normalize", "Discovery"]);
  assert.match(await text(p, ".incident-trail"), /after the incident opened/);
  assert.match(await text(p, ".change-timeline"), /Mapping version/);
  assert.equal(await p.getByLabel("System stage").inputValue(), "discovery");
  for (const width of [1320, 960, 720, 390, 320]) {
    await p.setViewportSize({ width, height: 840 });
    const positions = await p.locator(".incident-path li > :last-child").evaluateAll((items) =>
      items.map((node) => { const rect = node.getBoundingClientRect(); return [rect.x, rect.y, rect.right]; }));
    assert.ok(positions.every(([x, , right]) => x >= 0 && right <= width));
    assert.ok(positions.every(([x, y]) => Math.abs(x - positions[0][0]) < 1 || Math.abs(y - positions[0][1]) < 1), JSON.stringify(positions));
  }
  await click(p, "View in Reports");
  await p.locator(".report-timeline").waitFor();
  assert.equal(await p.locator(".report-timeline li").count(), 1);
  await click(p, "Incident ACL-02");
  await p.locator(".incident-view .inspector").waitFor();
  assert.equal(await p.locator(".record-browser").isVisible(), false);
  await p.locator(".return-list").click();
  assert.ok(await p.locator(".record-row.selected").evaluate(node => node === document.activeElement));
  await p.getByRole("button", { name: /Full text leaves/ }).click();
  assert.equal(await p.locator(".incident-path").count(), 0);
  assert.match(await text(p, ".incident-trail"), /No changes linked/);
  await click(p, "Link a change");
  await click(p, "Edit configuration");
  assert.equal(await current(p), "config-title");
  assert.ok(await p.getByRole("textbox", { name: "Proxy prefix", exact: true }).isEnabled());
});

test("a failed read immediately after a committed save cannot report a failed write or reuse the prior token", async (t) => {
  const p = await start(t);
  await sample(p);
  await nav(p, 7);
  await p.getByLabel("Workspace name", { exact: true }).fill("Readback test");
  await click(p, "Create workspace");
  await p.locator(".notice-bar").getByText(/Created and saved/).waitFor();
  const revise = async (value) => {
    await nav(p, 6);
    await p.getByRole("textbox", { name: "Member code", exact: true }).fill(value);
    await click(p, "Apply changes");
    await p.locator(".notice-bar").getByText(/Configuration updated/).waitFor();
    await nav(p, 7);
  };
  await revise("NORTH");
  // Fault only the first read after the browser has completed the real transaction.
  await p.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    let committed = false;
    IDBDatabase.prototype.transaction = function (...args) {
      if (committed && args[1] === "readonly") {
        IDBDatabase.prototype.transaction = original;
        throw new Error("Simulated readback failure");
      }
      const transaction = original.apply(this, args);
      if (args[1] === "readwrite") transaction.addEventListener("complete", () => { committed = true; });
      return transaction;
    };
  });
  await p.getByRole("button", { name: /Save current session/ }).click();
  await p.locator(".notice-bar").getByText(/Save committed.*could not be confirmed/).waitFor();
  assert.equal(await p.locator(".workspace-stale").count(), 0);
  assert.ok(await p.getByRole("button", { name: /Save current session/ }).isDisabled());
  assert.ok(await p.getByRole("button", { name: "Reopen saved copy" }).isEnabled());
  assert.doesNotMatch(await text(p, ".local-workspace-manager"), /this lineage cannot be re-anchored/);
  await revise("WEST");
  await p.getByRole("button", { name: /Save current session/ }).click();
  await p.locator(".notice-bar").getByText(/Changes saved to/).waitFor();
  await p.reload();
  await p.getByRole("button", { name: /Open saved workspace/ }).click();
  await p.locator(".notice-bar").getByText(/External proof is not restored/).waitFor();
  await nav(p, 6);
  assert.equal(await p.getByRole("textbox", { name: "Member code", exact: true }).inputValue(), "WEST");
  assert.equal(await p.locator(".revision-list article").count(), 3);
});

test("a real edit from a second tab still raises a conflict and allows a deliberate reload", async (t) => {
  const first = await start(t);
  await sample(first);
  await nav(first, 7);
  await first.getByLabel("Workspace name", { exact: true }).fill("Shared test");
  await click(first, "Create workspace");
  await first.locator(".notice-bar").getByText(/Created and saved/).waitFor();
  assert.equal(await first.locator(".workspace-stale").count(), 0);

  const second = await first.context().newPage();
  second.setDefaultTimeout(7000);
  await second.goto(origin);
  await click(second, "Saved workspaces");
  await second.getByRole("button", { name: /Open saved workspace/ }).click();
  await second.locator(".notice-bar").getByText(/Opened “Shared test”. Save again/).waitFor();
  assert.match(await text(second, ".session-identity"), /Sample/);
  await nav(second, 6);
  await second.getByRole("textbox", { name: "Member code", exact: true }).fill("WEST");
  await click(second, "Apply changes");
  await second.locator(".notice-bar").getByText(/Configuration updated/).waitFor();
  await nav(second, 7);
  await second.getByRole("button", { name: /Save current session/ }).click();
  await second.locator(".notice-bar").getByText(/Changes saved to/).waitFor();
  assert.equal(await second.locator(".workspace-stale").count(), 0);
  await first.bringToFront();
  await first.locator(".workspace-stale").first().waitFor();
  assert.ok(await first.getByRole("button", { name: /Save current session/ }).isDisabled());
  await click(first, "Reload saved version");
  await first.locator(".notice-bar").getByText(/External proof is not restored/).waitFor();
  assert.equal(await first.locator(".workspace-stale").count(), 0);
  await nav(first, 6);
  assert.equal(await first.getByRole("textbox", { name: "Member code", exact: true }).inputValue(), "WEST");
});

test("issue kinds, selected stage, empty results and return target stay coherent", async (t) => {
  const p = await start(t);
  await sampleWithChain(p);
  const scope = (index) => p.locator(`.queue-switch [data-scope="${["all", "finding", "incident"][index]}"]`);
  await scope(1).click();
  assert.equal(await p.locator(".plain-row").count(), 6);
  await p.locator("#node-discovery").click();
  assert.equal(await scope(1).getAttribute("aria-pressed"), "true");
  assert.equal(await p.locator(".plain-row").count(), 2);
  await scope(2).click();
  assert.equal(await p.locator(".plain-row").count(), 3);
  await p.locator("#open-ACL-02").click();
  await click(p, "Back to Discovery");
  await p.locator("#open-ACL-02").waitFor();
  assert.equal(await current(p), "open-ACL-02");
  assert.equal(await scope(2).getAttribute("aria-pressed"), "true");
  await p.locator("#node-source").click();
  assert.equal(await scope(0).getAttribute("aria-pressed"), "true");
  assert.equal(await p.locator(".plain-row").count(), 1);
  await scope(2).click();
  assert.match(await text(p, ".queue-empty"), /No open incidents at this stage/);
  await click(p, "Show all issues");
  assert.equal(await p.locator(".plain-row").count(), 1);
  await click(p, "Clear filter");
  assert.equal(await p.locator(".plain-row").count(), 12);
});

test("compact menu, keyboard escape and touch reach every numbered view", async (t) => {
  const p = await start(t, { viewport: { width: 375, height: 775 }, hasTouch: true });
  await p.getByRole("button", { name: "Explore sample data" }).tap();
  await p.locator("#open-ACL-01").waitFor();
  const menu = p.locator(".menu-toggle");
  await menu.tap();
  await p.keyboard.press("Escape");
  assert.ok(await menu.evaluate(node => node === document.activeElement));
  assert.equal(await menu.getAttribute("aria-expanded"), "false");
  for (const view of ["Records", "Services", "Archives", "Incidents", "Changes", "Reports", "Overview"]) {
    await menu.tap();
    await p.locator(".primary-nav button").filter({ hasText: view }).tap();
    assert.equal(await menu.getAttribute("aria-expanded"), "false");
    await p.locator(`#${view.toLowerCase()}-title`).waitFor();
    assert.equal(await current(p), "main");
  }
});

test("window navigation, history boundaries, split width and selection persist together", async (t) => {
  const p = await start(t);
  await sample(p);
  const command = name => p.getByRole("button", { name, exact: true });
  assert.ok(await command("Back").isDisabled());
  const list = p.locator(".view-item");
  assert.equal(await command("Show sidebar").getAttribute("aria-expanded"), "false");
  assert.ok(await list.first().isHidden());
  await command("Show sidebar").press("Enter");
  assert.ok(await list.first().evaluate(el => el === document.activeElement));
  await p.keyboard.press("ArrowDown");
  assert.match(await text(p, ".primary-nav [aria-current]"), /Overview/);
  await p.keyboard.press("Enter");
  await p.locator(".records-view").waitFor();
  assert.ok(await command("Forward").isDisabled());
  const rows = p.locator(".record-row");
  await rows.first().focus();
  await p.keyboard.press("ArrowDown");
  assert.equal(await rows.nth(1).getAttribute("aria-pressed"), "true");
  const selected = await text(p, "#record-detail-title");
  await p.keyboard.press("ArrowRight");
  assert.equal(await current(p), "record-detail-title");
  await p.keyboard.press("ArrowLeft");
  assert.ok(await rows.nth(1).evaluate(el => el === document.activeElement));
  const divider = p.getByRole("separator", { name: "Records list width" });
  const before = await divider.boundingBox();
  await p.mouse.move(before.x + 6, before.y + 50);
  await p.mouse.down();
  await p.mouse.move(before.x + 74, before.y + 50, { steps: 6 });
  await p.mouse.up();
  assert.ok((await divider.boundingBox()).x > before.x + 40);
  await divider.focus();
  await p.keyboard.press("End");
  assert.equal(await divider.getAttribute("aria-valuenow"), "48");
  await click(p, "Hide sidebar");
  await list.first().waitFor({ state: "hidden" });
  assert.equal(await list.first().isVisible(), false);
  await click(p, "Back");
  await p.locator(".overview-grid").waitFor();
  assert.ok(await command("Back").isDisabled());
  await click(p, "Forward");
  await p.locator(".records-view").waitFor();
  assert.equal(await text(p, "#record-detail-title"), selected);
  assert.equal(await divider.getAttribute("aria-valuenow"), "48");
  await divider.dblclick();
  assert.equal(await divider.getAttribute("aria-valuenow"), "33");
  await click(p, "Show sidebar");
  await nav(p, 3);
  await p.getByRole("button", { name: /Nightly authority reconciliation/ }).click();
  await nav(p, 4);
  await click(p, "Back");
  await p.getByLabel(/Mapping version/).waitFor();
  assert.match(await text(p, ".service-row.selected"), /Nightly authority/);
  await nav(p, 7);
  assert.ok(await command("Forward").isDisabled());
});

test("Find resolves scoped records and protects the active editor, including same-view jumps", async (t) => {
  const p = await start(t);
  await sample(p);
  await nav(p, 2);
  await p.getByRole("searchbox").fill("missing");
  const field = p.getByRole("combobox", { name: "Find" });
  await p.keyboard.press("Meta+k");
  await field.fill("BIB-004102");
  assert.equal(await p.getByRole("listbox").getByRole("option").count(), 1);
  await p.keyboard.press("Enter");
  assert.equal(await current(p), "record-detail-title");
  assert.match(await text(p, "#record-detail-title"), /Tidal records/);
  await click(p, "Find");
  await field.fill("ACL-");
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  assert.equal(await current(p), "incident-detail-title");
  assert.match(await text(p, ".inspector .eyebrow"), /ACL-02/);
  await p.getByText("Update incident", { exact: true }).click();
  await p.getByLabel("Add note").fill("Keep this while looking");
  await p.keyboard.press("Meta+k");
  await field.fill("ACL-01");
  p.once("dialog", prompt => prompt.dismiss());
  await p.keyboard.press("Enter");
  await field.waitFor();
  assert.equal(await field.inputValue(), "ACL-01");
  await p.keyboard.press("Escape");
  assert.equal(await p.getByLabel("Add note").inputValue(), "Keep this while looking");
  assert.ok(await p.getByLabel("Add note").evaluate(el => el === document.activeElement));
  const cancelled = p.waitForEvent("dialog").then(prompt => prompt.dismiss());
  await click(p, "Back");
  await cancelled;
  await p.waitForURL(/view=incidents/);
  assert.equal(await p.getByLabel("Add note").inputValue(), "Keep this while looking");
  await p.getByLabel("Add note").fill("");
  await click(p, "Back");
  await p.locator(".records-view").waitFor();
  await click(p, "Find");
  await field.fill("06");
  await p.keyboard.press("Enter");
  await p.locator("#history-title").waitFor();
  assert.ok(!p.url().includes("ACL") && !p.url().includes("BIB"));
});

test("narrow drawer is modal, restores its opener and yields to the wide sidebar", async (t) => {
  const p = await start(t, { viewport: { width: 390, height: 780 }, hasTouch: true });
  await p.getByRole("button", { name: "Explore sample data" }).tap();
  await p.locator(".menu-toggle").tap();
  assert.equal(await p.getByRole("dialog").count(), 1);
  assert.equal(await p.locator(".view-item.active").evaluate(el => el === document.activeElement), true);
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  await p.locator(".records-view").waitFor();
  assert.equal(await current(p), "main");
  await p.locator(".record-row").nth(1).tap();
  await p.locator("#record-detail-title").waitFor();
  await p.locator(".return-list").tap();
  assert.ok(await p.locator(".record-row").nth(1).evaluate(el => el === document.activeElement));
  await p.locator(".menu-toggle").tap();
  await p.setViewportSize({ width: 1300, height: 800 });
  await p.getByRole("button", { name: "Show sidebar" }).waitFor();
  assert.equal(await p.getByRole("dialog").count(), 0);
  assert.ok(await p.locator(".pane-toggle").evaluate(el => el === document.activeElement));
});

test("file drop stages one review and protects the unfinished decision on Back, replacement and close", async t => {
  const p = await start(t);
  const drop = (target, names) => p.locator(target).evaluate((area, filenames) => {
    const dt = new window.DataTransfer();
    filenames.forEach(name => dt.items.add(new window.File(["id,title\nTEST-1,Working harbor\n"], name, { type: "text/csv" })));
    for (const type of ["dragover", "drop"]) {
      area.dispatchEvent(new window.DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
    }
    return area.hasAttribute("data-drop");
  }, names);
  assert.equal(await drop("#main", ["a.csv", "b.csv"]), false);
  await p.locator("#import-panel").getByText("Choose a single file to review.").waitFor();
  assert.equal(await p.locator(".import-review").count(), 0);
  await p.keyboard.press("Escape");
  await drop("#main", ["source.csv"]);
  await p.locator('#import-panel[aria-busy="false"] .import-review').waitFor();
  assert.match(await text(p, ".import-review"), /source\.csv/);
  await click(p, "Continue");
  const custody = p.getByLabel("Custody note");
  await custody.fill("Copied by the cataloger");
  await custody.press("Meta+Enter");
  assert.ok(await custody.isVisible());
  await click(p, "Back to review");
  assert.equal(await current(p), "continue-review");
  p.once("dialog", dialog => dialog.dismiss());
  await drop(".import-source", ["different.csv"]);
  assert.match(await text(p, ".import-review"), /source\.csv/);
  await click(p, "Continue");
  assert.equal(await custody.inputValue(), "Copied by the cataloger");
  p.once("dialog", dialog => dialog.dismiss());
  await click(p, "Close import panel");
  assert.equal(await custody.inputValue(), "Copied by the cataloger");
  p.once("dialog", dialog => dialog.accept());
  await p.keyboard.press("Escape");
  await p.locator("#import-panel").waitFor({ state: "detached" });
  assert.equal(await p.locator(".plain-row").count(), 0);
});

test("Jost, segmented controls and record correction keep selection, focus and keyboard validation", async t => {
  const p = await start(t);
  await sampleWithChain(p);
  await openNavigation(p);
  const scopes = p.locator(".queue-switch button");
  await scopes.nth(1).focus();
  await p.keyboard.press("ArrowRight");
  assert.equal(await scopes.nth(2).getAttribute("aria-pressed"), "true");
  await p.locator("#node-source").click();
  await p.locator(".plain-row").first().click();
  const row = await text(p, ".record-row.selected");
  await p.getByRole("button", { name: "Findings", exact: true }).focus();
  await p.keyboard.press("ArrowRight");
  await p.locator(".record-comparison").waitFor();
  await p.keyboard.press("End");
  assert.ok(await p.locator(".record-tools button").isEnabled());
  assert.ok(await p.locator(".inspector .verified-actions button").isDisabled());
  await click(p, "Edit record");
  const title = p.getByLabel("Title", { exact: true });
  assert.ok(await title.evaluate(el => document.activeElement === el));
  for (const selector of [".view-item", "#record-detail-title", ".correction-form input", ".correction-form select", ".edit-actions button"]) {
    const [family, weight] = await p.locator(selector).first().evaluate(el => [getComputedStyle(el).fontFamily, getComputedStyle(el).fontWeight]);
    assert.match(family, /^"?Jost/);
    assert.ok(Number(weight) < 460, selector);
  }
  await title.press("Escape");
  assert.equal(await p.evaluate(() => document.activeElement.textContent), "Edit record");
  await click(p, "Edit record");
  await title.fill("Temporary");
  await title.press("Meta+k");
  const search = p.getByRole("combobox", { name: "Find" });
  await search.fill("BIB-004102");
  await search.press("Enter");
  assert.equal(await title.inputValue(), "Temporary");
  await click(p, "Cancel");
  assert.equal(await text(p, ".record-row.selected"), row);
  await click(p, "Edit record");
  assert.match(await text(p, "#access-warning"), /Publicly visible/);
  assert.ok(await p.getByRole("button", { name: "Apply changes" }).isDisabled());
  await click(p, "Review access settings");
  assert.equal(await current(p), "access-visibility");
  await p.getByLabel("Publicly visible").uncheck();
  assert.equal(await p.locator("#access-warning").count(), 0);
  await title.fill("");
  await title.press("Meta+Enter");
  assert.ok(await title.evaluate(el => el.validity.valueMissing));
  await title.fill("Tidal records of the inland sea, revised");
  await title.press("Meta+Enter");
  await p.locator(".correction-form").waitFor({ state: "detached" });
  assert.match(await text(p, "#record-detail-title"), /revised/);
  assert.match(await text(p, ".record-row.selected"), /revised/);
  assert.ok(await p.locator(".record-tools").isVisible());
});

test("incident editor switches resolution requirements, saves a note and returns to the current incident", async t => {
  const p = await start(t);
  await sample(p);
  await p.locator("#open-ACL-01").click();
  await click(p, "Update incident");
  const status = p.getByRole("combobox", { name: "Status", exact: true });
  const state = await status.inputValue();
  await status.selectOption("resolved");
  assert.ok(await p.getByLabel(/Resolution evidence/).evaluate(el => el.required));
  await status.press("Control+Enter");
  assert.ok(await p.locator(".note-form").isVisible());
  await status.selectOption(state);
  await p.getByLabel("Add note").fill("Checked the saved route with the access team.");
  await p.getByLabel("Add note").press("Control+Enter");
  await p.locator(".note-form").waitFor({ state: "detached" });
  assert.equal(await p.evaluate(() => document.activeElement.textContent), "Update incident");
  await p.getByRole("button", { name: /^Notes/ }).click();
  assert.match(await text(p, ".inspector-content"), /Checked the saved route/);
  await click(p, "Evidence");
  assert.match(await text(p, ".inspector .eyebrow"), /ACL-01/);
  await p.locator(".record-comparison").waitFor();
});

test("service property edits and configuration revert without losing the inspected register", async t => {
  const p = await start(t);
  await sample(p);
  await nav(p, 3);
  await p.getByRole("button", { name: /Nightly authority reconciliation/ }).click();
  assert.equal(await p.locator(".service-editor [data-edited]").count(), 0);
  const mapping = p.getByLabel(/Mapping version/);
  const initial = await mapping.inputValue();
  await mapping.fill("preview-v5");
  assert.equal(await p.locator(".service-editor [data-edited]").count(), 1);
  p.once("dialog", dialog => dialog.accept());
  await click(p, "Revert");
  assert.equal(await mapping.inputValue(), initial);
  await mapping.fill("verified-v6");
  await mapping.press("Meta+Enter");
  await p.locator(".notice-bar").getByText(/Service record updated/).waitFor();
  assert.equal(await mapping.inputValue(), "verified-v6");
  await nav(p, 6);
  const proxy = p.getByLabel("Proxy prefix");
  const prefix = await proxy.inputValue();
  await proxy.fill("https://library.example.org/go/");
  await click(p, "Revert");
  assert.equal(await proxy.inputValue(), prefix);
  assert.ok(await p.getByRole("button", { name: "Apply changes" }).isDisabled());
  await p.locator(".revision-list article").first().getByRole("button", { name: /Link change/ }).click();
  assert.equal(await current(p), "link-stage");
  await p.keyboard.press("Escape");
  assert.match(await current(p), /^link-/);
});

test("archive creation and keyboard editing work across panes and narrow screens", async t => {
  const p = await start(t);
  await sample(p);
  await nav(p, 4);
  const name = p.getByLabel("Name", { exact: true });
  await name.fill("Harbor planning records");
  await name.press("Meta+Enter");
  await p.locator(".schema-definition").waitFor();
  await click(p, "New record");
  await p.getByLabel("Record ID").fill("HBR-001");
  await p.getByLabel(/^Reference code/).fill("MS 208");
  const title = p.getByLabel(/^Title/).first();
  await title.fill("Coast survey field notes");
  const publication = p.getByText(/^Language and publication/);
  const language = p.getByLabel(/^Description language/);
  await publication.click();
  await language.fill("!");
  await publication.click();
  // Dismissal is immediate. The native content box takes a moment to fold.
  assert.equal(await language.evaluate(el => el.closest("details").open), false);
  await language.waitFor({ state: "hidden" });
  await title.press("Meta+Enter");
  await p.locator(".archive-unit-editor input:invalid:focus").waitFor();
  assert.ok(await language.evaluate(el => el.validity.patternMismatch));
  await language.fill("en");
  await p.setViewportSize({ width: 320, height: 720 });
  await p.getByRole("button", { name: "Workspace menu" }).waitFor();
  assert.equal(await language.inputValue(), "en");
  assert.ok(await title.evaluate(el => el.form.matches(":valid")));
  await title.press("Control+Enter");
  await p.locator(".archive-unit.selected").waitFor({ state: "attached" });
  await p.locator(".return-list").click();
  assert.match(await text(p, ".archive-unit.selected"), /Coast survey field notes/);
  await click(p, "New record");
  await p.getByLabel("Record ID").fill("HBR-001");
  await p.locator("#duplicate-record-id").waitFor();
  assert.ok(await p.getByRole("button", { name: "Add record" }).isDisabled());
  assert.equal(await p.locator("#main").evaluate(el => el.scrollWidth - el.clientWidth), 0);
});

test("inline proxy edits finish with Return, restore the staged value with Escape and save once with Command-Return", async t => {
  const p = await start(t, { hasTouch: true, reducedMotion: "reduce" });
  await sample(p);
  await nav(p, 6);
  const proxy = p.getByLabel("Proxy prefix").and(p.locator(".inline-value input"));
  const history = p.locator(".revision-list article");
  const revisions = await history.count();
  const staged = "https://access.example.org/route/";
  await proxy.tap();
  assert.ok(await proxy.evaluate(field => field === document.activeElement));
  await proxy.fill(staged);
  await p.keyboard.press("Enter");
  assert.ok(await proxy.evaluate(field => field === document.activeElement));
  assert.equal(await proxy.inputValue(), staged);
  assert.equal(await history.count(), revisions);
  await p.keyboard.press("End");
  await p.keyboard.type("temporary/");
  assert.equal(await proxy.inputValue(), staged + "temporary/");
  await p.keyboard.press("Escape");
  assert.ok(await proxy.evaluate(field => field === document.activeElement));
  assert.equal(await proxy.inputValue(), staged);
  assert.equal(await history.count(), revisions);
  assert.ok(await p.getByRole("button", { name: "Apply changes" }).isEnabled());
  await p.keyboard.press("Meta+Enter");
  await p.locator(".notice-bar").getByText(/Configuration updated/).waitFor();
  assert.equal(await history.count(), revisions + 1);
  assert.equal(await proxy.inputValue(), staged);
});

test("inline service Escape restores only the current edit and guarded navigation keeps the draft", async t => {
  const p = await start(t);
  await sample(p);
  await nav(p, 3);
  await p.getByRole("button", { name: /Nightly authority reconciliation/ }).click();
  const mapping = p.getByLabel(/Mapping version/).and(p.locator(".inline-value input"));
  const edits = p.locator(".service-editor [data-edited]");
  const original = await mapping.inputValue();
  await mapping.click();
  await mapping.fill("temporary-map");
  await mapping.press("Escape");
  assert.equal(await mapping.inputValue(), original);
  assert.equal(await edits.count(), 0);
  assert.ok(await p.getByRole("button", { name: "Apply changes" }).isDisabled());
  await mapping.fill("authority-map-8");
  await mapping.press("Enter");
  await mapping.fill("authority-map-9");
  await mapping.press("Escape");
  assert.equal(await mapping.inputValue(), "authority-map-8");
  assert.equal(await edits.count(), 1);
  await mapping.fill("authority-map-10");
  const canceled = p.waitForEvent("dialog").then(dialog => dialog.dismiss());
  await nav(p, 6);
  await canceled;
  assert.equal(await mapping.inputValue(), "authority-map-10");
  assert.equal(await edits.count(), 1);
});

test("Return in inline Creators inserts a line and Escape preserves edits to the title", async t => {
  const p = await start(t);
  await sampleWithChain(p);
  await p.locator("#node-source").click();
  await p.locator(".plain-row").first().click();
  await click(p, "Edit record");
  const title = p.getByLabel("Title", { exact: true });
  const creators = p.getByLabel(/^Creators/).and(p.locator(".inline-value textarea"));
  const original = await creators.inputValue();
  await title.fill("Working title");
  await creators.click();
  await creators.fill("M. Bell");
  await creators.press("Enter");
  await p.keyboard.insertText("R. Lee");
  assert.equal(await creators.inputValue(), "M. Bell\nR. Lee");
  await creators.press("Escape");
  assert.equal(await creators.inputValue(), original);
  assert.equal(await title.inputValue(), "Working title");
  assert.ok(await p.locator(".correction-form").isVisible());
});

test("titles and timeline values open directly, with optional detail and cancellation in place", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  await sampleWithChain(p);
  await p.locator("#node-source").click();
  await p.locator(".plain-row").first().click();
  const heading = p.getByRole("button", { name: /^Edit title,/ });
  assert.ok(await heading.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  const titleY = (await heading.boundingBox()).y;
  await heading.click();
  const title = p.getByRole("textbox", { name: "Title", exact: true });
  assert.ok(await title.evaluate(el => document.activeElement === el));
  assert.ok(Math.abs((await title.boundingBox()).y - titleY) < 8);
  const edition = p.getByLabel("Edition", { exact: true });
  assert.ok(await edition.isHidden());
  await p.locator(".correction-form .more-values summary").click();
  assert.ok(await edition.isVisible());
  await click(p, "Cancel");
  assert.ok(await heading.evaluate(el => document.activeElement === el));

  await nav(p, 1);
  await p.locator("#node-discovery").click();
  await p.locator("#open-ACL-02").click();
  const next = p.getByRole("textbox", { name: "Next action", exact: true });
  const original = await next.inputValue();
  const actionY = (await next.boundingBox()).y;
  assert.ok(await p.getByLabel("Add note").isHidden());
  await next.click();
  assert.ok(await next.evaluate(el => document.activeElement === el));
  assert.ok(Math.abs((await next.boundingBox()).y - actionY) < 2);
  assert.ok(await p.getByLabel("Add note").isVisible());
  await next.fill("A draft without a save");
  await click(p, "Evidence");
  assert.equal(await next.inputValue(), "A draft without a save");
  await click(p, "Timeline");
  await click(p, "Cancel");
  assert.equal(await next.inputValue(), original);
  await p.getByLabel(/^Owner role/).click();
  assert.ok(await p.getByLabel(/^Owner role/).evaluate(el => document.activeElement === el));
});

test("a single service trace follows the pointer, yields to selection and returns on typing", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  await sample(p);
  await nav(p, 3);
  await p.getByRole("button", { name: /Nightly authority reconciliation/ }).click();
  const mapping = p.getByLabel(/Mapping version/);
  const source = p.getByLabel(/^Source format/);
  const owner = p.getByLabel(/^Owner role/);
  assert.ok(await owner.isHidden());
  const traced = p.locator(".service-editor [data-trace]");
  await mapping.hover();
  assert.equal(await traced.count(), 1);
  assert.match(await traced.textContent(), /Mapping version/);
  const cursor = traced.locator(".value-line");
  assert.equal(await cursor.evaluate(el => getComputedStyle(el, "::after").animationName), "none");
  await mapping.fill("trial");
  await source.hover();
  assert.equal(await traced.count(), 1);
  assert.match(await traced.textContent(), /Source format/);
  assert.ok(await mapping.evaluate(el => document.activeElement === el));
  await p.keyboard.insertText("2");
  assert.match(await traced.textContent(), /Mapping version/);
  await p.locator(".inline-value[data-end] input:focus").waitFor();
  await mapping.dispatchEvent("compositionstart");
  assert.equal(await p.locator(".inline-value[data-end]").count(), 0);
  await mapping.dispatchEvent("compositionend");
  await p.locator(".inline-value[data-end] input:focus").waitFor();
  await mapping.press("Shift+ArrowLeft");
  await p.waitForFunction(() => !document.querySelector(".inline-value[data-end]"));
  assert.ok(await mapping.evaluate(el => el.selectionStart < el.selectionEnd));
  await mapping.press("Escape");
  await p.locator(".service-editor .more-values summary").click();
  await owner.fill("Catalog QA");
  await owner.press("Meta+Enter");
  await p.locator(".notice-bar").waitFor();
  await p.locator('.more-values[open] input[name="ownerRole"]:focus').waitFor();
  assert.equal(await owner.inputValue(), "Catalog QA");
});

// OS-managed menus do not expose their popup rows to browser automation.
// Check the page controls and their effects on every engine independently.
test("native fields preserve the draft and expose labeled, grouped choices at 320px", async t => {
  const p = await start(t, { hasTouch: true, reducedMotion: "reduce" });
  await sample(p);
  await nav(p, 2);
  await click(p, "Edit record");
  const title = p.getByRole("textbox", { name: "Title", exact: true });
  const type = p.getByRole("combobox", { name: "Resource type", exact: true });
  await title.fill("Unfinished title");
  await type.focus();
  await type.selectOption({ index: 1 });
  assert.equal(await type.inputValue(), await type.evaluate(el => el.options[1].value));
  assert.ok(await type.evaluate(el => el === document.activeElement));
  assert.equal(await title.inputValue(), "Unfinished title");
  await click(p, "Cancel");
  await p.setViewportSize({ width: 320, height: 630 });
  // The media-query callback replaces the desktop navigation with a drawer.
  // Wait for its trigger before attempting to use the compact navigation.
  await p.getByRole("button", { name: "Workspace menu", exact: true }).waitFor();
  await nav(p, 3);
  const area = p.getByRole("combobox", { name: "Service register" });
  async function checkBounds(trigger) {
    const box = await trigger.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 320 && box.height >= 24, JSON.stringify(box));
  }
  await checkBounds(area);
  await area.selectOption({ index: 2 });
  assert.equal(await area.inputValue(), await area.evaluate(el => el.options[2].value));
  await p.getByRole("button", { name: "New record", exact: true }).tap();
  const kind = p.getByRole("combobox", { name: "Record type" });
  await kind.waitFor();
  assert.ok(await kind.locator("optgroup").count() > 1);
  assert.ok(await kind.evaluate(el => [...el.querySelectorAll("optgroup")].every(group => group.label && group.children.length)));
  await checkBounds(kind);
});

test("native menu dismissal returns to its field, preserving the open editor and draft", async t => {
  const p = await start(t);
  await sample(p);
  await nav(p, 2);
  await click(p, "Edit record");
  const title = p.getByRole("textbox", { name: "Title", exact: true });
  await title.fill("Unfinished title");
  const type = p.getByRole("combobox", { name: "Resource type", exact: true });
  if (!await type.evaluate(el => getComputedStyle(el).appearance === "base-select")) return t.skip("OS-managed menu dismissal");
  const before = await type.inputValue();
  const menu = p.locator(".correction-form select:open");
  const origin = await type.boundingBox();
  await type.click();
  await menu.waitFor();
  assert.deepEqual(await type.boundingBox(), origin);
  await p.keyboard.press("End");
  assert.equal(await type.inputValue(), before);
  await p.keyboard.press("Escape");
  await menu.waitFor({ state: "hidden" });
  assert.ok(await type.evaluate(el => el === document.activeElement));
  assert.equal(await type.inputValue(), before);
  assert.equal(await title.inputValue(), "Unfinished title");
  await type.click();
  await menu.waitFor();
  await p.keyboard.press("Home");
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  await menu.waitFor({ state: "hidden" });
  assert.equal(await type.inputValue(), await type.evaluate(el => el.options[1].value));
  assert.equal(await title.inputValue(), "Unfinished title");
  await click(p, "Cancel");
  assert.ok(await p.locator("#record-detail-title button").isVisible());
});

test("narrow branch menus fit, respond to touch and retain native optgroups", async t => {
  const p = await start(t, { hasTouch: true, reducedMotion: "reduce", viewport: { width: 320, height: 630 } });
  await sample(p);
  await nav(p, 3);
  const area = p.getByRole("combobox", { name: "Service register" });
  if (!await area.evaluate(el => getComputedStyle(el).appearance === "base-select")) return t.skip("OS-managed option geometry");
  await area.tap();
  await p.locator("select:open").waitFor();
  const rows = await area.evaluate(el => [...el.options].map(item => {
    const { x, right, height } = item.getBoundingClientRect();
    return { x, right, height };
  }));
  assert.ok(rows.every(({x, right, height}) => x >= 0 && right <= 320 && height >= 44), JSON.stringify(rows));
  const choice = area.locator("option").nth(2);
  const value = await choice.evaluate(el => el.value);
  await choice.tap();
  assert.equal(await area.inputValue(), value);
  await click(p, "New record");
  const kind = p.getByRole("combobox", { name: "Record type" });
  await kind.tap();
  await p.locator("select:open").waitFor();
  assert.ok(await kind.locator("optgroup").count() > 1);
  assert.ok(await kind.evaluate(el => [...el.options].every(o => o.getBoundingClientRect().right <= 320)));
  await p.keyboard.press("Escape");
  assert.ok(await kind.evaluate(el => el === document.activeElement));
});

test("first-visit guidance recedes, with the same guide reachable by keyboard and touch", async t => {
  const p = await start(t);
  assert.match(await text(p, ".first-use"), /subscriptions or preservation/);
  await click(p, "Explore sample data");
  await p.locator(".overview-grid").waitFor();
  await openNavigation(p);
  await openChain(p);
  assert.match(await text(p, ".view-hint"), /Findings come from record checks/);
  assert.match(await text(p, ".chain-scope"), /Filter by stage.*No live monitoring/);
  await nav(p, 3);
  assert.match(await text(p, ".view-hint"), /dotted value/);
  await nav(p, 1);
  assert.equal(await p.locator(".view-hint").count(), 0);
  const trigger = p.getByRole("button", { name: "Overview guide" });
  await trigger.press("Enter");
  assert.equal(await current(p), "reading-heading");
  assert.match(await text(p, ".reading-sheet"), /A finding flags/);
  await p.keyboard.press("Escape");
  assert.ok(await trigger.evaluate(el => document.activeElement === el));
  await p.setViewportSize({ width: 320, height: 420 });
  await p.locator(".menu-toggle").waitFor();
  assert.match(await text(p, ".save-status"), /Sample/);
  for (const n of [2, 3, 4, 5, 6, 7]) {
    await nav(p, n);
    await p.locator(".guide-toggle").click();
    assert.equal(await p.locator(".reading-sheet dt").count(), 3);
    assert.ok(await p.locator(".reading-sheet").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await click(p, "Close");
  }
});

test("library tasks jump to the right register without losing an open draft", async t => {
  const p = await start(t);
  await sample(p);
  const destination = p.getByRole("combobox", { name: "Find" });
  const search = async word => {
    await click(p, "Find");
    await destination.fill(word);
    await p.keyboard.press("Enter");
  };
  await search("subscription");
  assert.equal(await current(p), "service-register");
  assert.equal(await p.locator("#service-register").inputValue(), "electronic-resources");
  assert.match(await text(p, ".service-index"), /North Coast journals/);
  const title = p.locator(".service-editor .inline-title input");
  await title.fill("Renewals for review");
  await search("renewal");
  assert.equal(await title.inputValue(), "Renewals for review");
  p.once("dialog", prompt => prompt.dismiss());
  await search("conservation");
  await destination.waitFor();
  await p.keyboard.press("Escape");
  assert.equal(await title.inputValue(), "Renewals for review");
  p.once("dialog", prompt => prompt.accept());
  await search("conservation");
  assert.equal(await p.locator("#service-register").inputValue(), "preservation");
  assert.equal(await current(p), "service-register");
  assert.ok(!p.url().includes("conservation"));
});

test("draft, applied and saved states in place survive the intended boundaries", async t => {
  const p = await start(t);
  await sample(p);
  await nav(p, 3);
  await p.getByRole("button", { name: /Nightly authority reconciliation/ }).click();
  const mapping = p.getByLabel(/Mapping version/).and(p.locator(".inline-value input"));
  const status = p.locator(".save-status");
  const sheet = p.locator(".reading-sheet");
  assert.match(await status.innerText(), /This tab only/);
  await mapping.fill("authority-map-5");
  assert.match(await status.innerText(), /Unsaved draft/);
  await mapping.press("Meta+s");
  assert.match(await sheet.innerText(), /draft is left out/);
  assert.equal(await sheet.locator("form").count(), 0);
  await p.keyboard.press("Escape");
  assert.equal(await mapping.inputValue(), "authority-map-5");
  await click(p, "Apply changes");
  await p.locator(".notice-bar").getByText(/in this tab/).waitFor();
  await status.click();
  assert.match(await sheet.innerText(), /Closing this tab loses this copy/);
  const name = sheet.getByLabel("Workspace name");
  await name.fill("Metadata duty");
  p.once("dialog", prompt => prompt.dismiss());
  await click(p, "Close");
  assert.equal(await name.inputValue(), "Metadata duty");
  await click(p, "Save in this browser");
  await sheet.waitFor({ state: "hidden" });
  assert.match(await text(p, ".session-identity"), /Sample.*Metadata duty/);
  assert.match(await status.innerText(), /Saved in this browser/);
  assert.equal(await mapping.inputValue(), "authority-map-5");
  await mapping.fill("authority-map-6");
  await click(p, "Apply changes");
  await p.getByRole("button", { name: /Unsaved changes.*Workspace options/ }).waitFor();
  await p.keyboard.press("Control+s");
  assert.match(await sheet.innerText(), /clears its previous verification/);
  await click(p, "Save changes");
  await sheet.waitFor({ state: "hidden" });
  assert.match(await status.innerText(), /Saved in this browser/);
  await status.click();
  await click(p, "Manage workspaces in Reports");
  await p.locator("#local-workspaces-title").waitFor();
  assert.equal(await current(p), "local-workspaces-title");
  assert.match(await text(p, "#integrity-output-blocked"), /Sample data is for staff review/);
  assert.ok(await p.locator(".output-reasons p").first().isHidden());
  await p.reload();
  await p.getByRole("button", { name: /Open saved workspace/ }).click();
  await p.locator(".session-identity").getByText(/Metadata duty/).waitFor();
  await nav(p, 3);
  await p.getByRole("button", { name: /Nightly authority reconciliation/ }).click();
  assert.equal(await mapping.inputValue(), "authority-map-6");
});

test("restore explains the full scope before discarding a draft and preserves history", async t => {
  const p = await start(t);
  await sample(p);
  await nav(p, 6);
  const member = p.getByRole("textbox", { name: "Member code", exact: true });
  const original = await member.inputValue();
  await member.fill("WEST");
  await click(p, "Apply changes");
  const revisions = p.locator(".revision-list article");
  const restore = revisions.nth(1).getByRole("button", { name: /^Restore / });
  await restore.waitFor();
  await member.fill("NORTH");
  const cancel = p.waitForEvent("dialog").then(async prompt => {
    const question = prompt.message();
    await prompt.dismiss();
    return question;
  });
  await restore.click();
  assert.match(await cancel, /catalog records, archival schemas and records, service records and configuration/);
  assert.equal(await member.inputValue(), "NORTH");
  assert.equal(await revisions.count(), 2);
  p.once("dialog", prompt => prompt.accept());
  await restore.click();
  await revisions.nth(2).waitFor();
  assert.equal(await member.inputValue(), original);
  assert.equal(await revisions.count(), 3);
  assert.match(await text(p, ".notice-bar"), /Restored in this tab/);
});

async function finishReviewFields(p, decision) {
  const form = p.locator(".evidence-disposition");
  await form.getByLabel("Your decision").selectOption(decision);
  await form.getByLabel("File source").selectOption("direct-export");
  await form.getByLabel("Custody note").fill("Received a test export from the catalog desk.");
  await form.getByLabel("Your role").fill("Cataloging librarian");
  await form.getByLabel("Reason").fill("Review the sample against the local policy.");
  await form.getByLabel("Policy or ticket").fill("TEST-41");
  return form;
}

test("a reviewer sees the consequences before declining, withdrawing or importing a catalog", async t => {
  const p = await start(t);
  for (const [decision, action, preview, result] of [
    ["reject", "Record rejection", /Existing records stay/, /Rejection recorded/],
    ["withdraw", "Record withdrawal", /Earlier imports stay/, /Withdrawal recorded/],
    ["admit-unverified", "Import as unverified", /Add these records.*unverified/, /Added the catalog records as unverified/],
  ]) {
    await click(p, "Import");
    await p.getByLabel("Choose library data").setInputFiles({
      name: decision + ".csv", mimeType: "text/csv", buffer: Buffer.from("id,title\nTEST-1,Working harbor\n"),
    });
    await click(p, "Continue");
    const form = await finishReviewFields(p, decision);
    assert.match(await text(p, ".evidence-disposition [role=status]"), preview);
    assert.equal(await form.getByRole("button", { name: action }).getAttribute("aria-describedby"),
      await form.locator("[role=status]").getAttribute("id"));
    await click(p, action);
    await p.locator(".notice-bar").getByText(result).waitFor();
    await nav(p, 2);
    assert.equal(await p.locator(".record-row").count(), decision === "admit-unverified" ? 1 : 0);
  }
  await nav(p, 7);
  assert.match(await text(p, "#integrity-output-blocked"), /lacks a verified source/);
  assert.ok(await p.getByRole("button", { name: /Download public notice/ }).isDisabled());
});

test("a backup explains replacement, cancellation preserves both copies and the decision can be retried", async t => {
  const p = await start(t);
  await sample(p);
  await nav(p, 7);
  const backup = p.locator(".workspace-backup");
  await backup.locator("summary").click();
  assert.match(await backup.innerText(), /unencrypted/);
  const [download] = await Promise.all([
    p.waitForEvent("download"), p.getByRole("button", { name: /Download current session/ }).click(),
  ]);
  p.once("dialog", prompt => prompt.accept());
  await click(p, "Start blank working copy");
  await p.getByRole("button", { name: /^This tab only/ }).waitFor();
  if (!(await backup.locator("input").isVisible())) await backup.locator("summary").click();
  await backup.locator("input[type=file]").setInputFiles({
    name: download.suggestedFilename(), mimeType: "application/json", buffer: await readFile(await download.path()),
  });
  const form = await finishReviewFields(p, "admit-unverified");
  assert.match(await text(p, ".evidence-disposition [role=status]"), /in place of your current workspace/);
  const cancel = p.waitForEvent("dialog").then(async prompt => {
    const question = prompt.message();
    await prompt.dismiss();
    return question;
  });
  await click(p, "Open backup…");
  assert.match(await cancel, /Unsaved work.*Saved workspaces stay intact/);
  assert.equal(await form.getByLabel("Policy or ticket").inputValue(), "TEST-41");
  assert.doesNotMatch(await text(p, ".session-identity"), /Sample/);
  p.once("dialog", prompt => prompt.accept());
  await click(p, "Open backup…");
  await p.locator(".notice-bar").getByText(/as an unverified backup/).waitFor();
  assert.match(await text(p, ".session-identity"), /Sample data/);
  await nav(p, 1);
  assert.ok(await p.locator("#open-ACL-01").isVisible());
});

test("the archives review explains the schema and collection before adding either", async t => {
  const p = await start(t);
  await nav(p, 4);
  await click(p, "Import archive…");
  await p.getByLabel("Choose archival data").setInputFiles({
    name: "harbor.atom.csv", mimeType: "text/csv",
    buffer: Buffer.from("legacyId,identifier,title,levelOfDescription\nROW-1,MS208,Harbor plans,Collection\n"),
  });
  const form = await finishReviewFields(p, "admit-unverified");
  assert.match(await text(p, ".evidence-disposition [role=status]"), /Add the archival schema and its records as unverified/);
  assert.equal(await p.locator(".archive-unit").count(), 0);
  await form.getByRole("button", { name: "Import as unverified" }).click();
  await p.locator(".notice-bar").getByText(/Added the archival schema and records as unverified/).waitFor();
  assert.match(await text(p, ".archive-unit"), /Harbor plans/);
  assert.match(await text(p, ".session-identity"), /This tab only/);
});

async function findEntry(p, query) {
  await p.keyboard.press("Control+k");
  await p.getByRole("combobox", { name: "Find" }).fill(query);
}

test("a reader’s title connects record and incident, with visible currency and distinct catalog copies", async t => {
  const p = await start(t);
  await sample(p);
  await findEntry(p, "Tidal records of the inland sea");
  const results = p.locator(".quick-list").getByRole("option");
  assert.equal(await results.count(), 2);
  assert.match(await results.first().innerText(), /Special Collections · Suppressed but public/);
  assert.match(await results.last().innerText(), /Annex/);
  await p.getByRole("combobox", { name: "Find" }).fill("BIB-00814");
  assert.match(await results.last().innerText(), /ACL-01/);
  const book = "Coastal adaptation and working harbors";
  await p.getByRole("combobox", { name: "Find" }).fill(book);
  assert.equal(await results.count(), 2);
  assert.match(await results.last().innerText(), /ACL-01/);
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  assert.equal(await current(p), "incident-detail-title");
  assert.match(await text(p, ".incident-as-of"), /No live check/);
  const time = p.locator(".incident-as-of time");
  const opened = await time.getAttribute("datetime");
  await click(p, "Update incident");
  const note = "Follow up at the access desk";
  await p.getByLabel(/^Add note/).fill(note);
  await click(p, "Apply update");
  await p.getByText(/Incident updated in this tab/).first().waitFor({ state: "attached" });
  assert.notEqual(await time.getAttribute("datetime"), opened);
  await p.getByLabel("Find an incident").fill(book);
  await p.locator(".case-source").click();
  await p.locator("#record-detail-title").waitFor();
  assert.equal(await current(p), "record-detail-title");
  await p.locator(".related-case").click();
  assert.match(await text(p, ".case-source"), /Coastal adaptation/);
  await findEntry(p, note);
  assert.equal(await results.count(), 0);
  assert.ok(!p.url().includes("Coastal"));
});

test("a service title goes straight to its editor on a phone and preserves a draft on return or cancellation", async t => {
  const p = await start(t, { viewport: { width: 320, height: 690 }, hasTouch: true });
  await sample(p);
  const open = async query => { await findEntry(p, query); await p.keyboard.press("Enter"); };
  await open("North Coast journals");
  assert.equal(await current(p), "service-entry-title");
  assert.equal(await p.getByLabel(/^Renewal date/).inputValue(), "2027-06-30");
  const title = p.locator(".service-editor .inline-title input");
  await title.fill("Review on Friday");
  await open("SRV-ER-001");
  assert.equal(await title.inputValue(), "Review on Friday");
  p.once("dialog", prompt => prompt.dismiss());
  await open("Nightly authority reconciliation");
  await p.getByRole("combobox", { name: "Find" }).waitFor();
  await p.keyboard.press("Escape");
  assert.equal(await title.inputValue(), "Review on Friday");
  await click(p, "Apply changes");
  await p.locator(".notice-bar").getByText(/in this tab/).waitFor();
  await open("Nightly authority reconciliation");
  assert.equal(await p.getByLabel(/^Mapping version/).inputValue(), "authority-map-3");
  await open("Review on Friday");
  assert.equal(await current(p), "service-entry-title");
  assert.equal(await title.inputValue(), "Review on Friday");
});

test("an archive reference goes to the record, an assigned ID stays separate and a schema jump respects drafts", async t => {
  const p = await start(t, { viewport: { width: 320, height: 690 }, hasTouch: true });
  await sample(p);
  await nav(p, 4);
  const schema = "Harbor planning records";
  await p.getByLabel("Name", { exact: true }).fill(schema);
  await click(p, "Create");
  await click(p, "Add first record");
  const id = p.locator("#archive-record-id");
  await id.fill("MS 208");
  assert.match(await text(p, "#archive-id-help"), /Reference code/);
  assert.ok(await p.getByRole("button", { name: "Add record" }).isDisabled());
  await id.fill("");
  await click(p, "Assign ID");
  const assigned = await id.inputValue();
  assert.match(assigned, /^ARC-\S+$/);
  await p.getByLabel(/^Reference code/).fill("MS 208");
  const title = p.getByLabel(/^Title/).first();
  await title.fill("Harbor plans");
  await click(p, "Add record");
  await p.locator(".archive-unit.selected").waitFor({ state: "attached" });
  await nav(p, 1);
  await findEntry(p, "MS 208");
  assert.match(await text(p, ".quick-list"), /Harbor plans/);
  await p.keyboard.press("Enter");
  assert.equal(await current(p), "archive-entry-title");
  assert.equal(await id.inputValue(), assigned);
  await title.fill("Harbor plans and maps");
  await findEntry(p, "Harbor plans");
  await p.keyboard.press("Enter");
  assert.equal(await title.inputValue(), "Harbor plans and maps");
  p.once("dialog", prompt => prompt.dismiss());
  await findEntry(p, schema);
  await p.keyboard.press("Enter");
  await p.getByRole("combobox", { name: "Find" }).waitFor();
  await p.keyboard.press("Escape");
  assert.equal(await title.inputValue(), "Harbor plans and maps");
  p.once("dialog", prompt => prompt.accept());
  await findEntry(p, schema);
  await p.keyboard.press("Enter");
  assert.equal(await text(p, "#archive-entry-title"), schema);
  assert.equal(await current(p), "archive-entry-title");
});

test("reloading a service view offers saved workspaces without silently loading one", async t => {
  const p = await start(t);
  await sample(p);
  await nav(p, 3);
  await p.keyboard.press("Meta+s");
  const sheet = p.locator(".reading-sheet");
  await sheet.getByLabel("Workspace name").fill("North Coast review");
  await click(p, "Save in this browser");
  await sheet.waitFor({ state: "hidden" });
  await p.reload();
  await p.locator(".resume-copy").waitFor();
  assert.match(await text(p, ".resume-copy"), /blank copy/);
  assert.ok(!await p.locator(".service-editor").isVisible());
  await click(p, "Saved workspaces");
  assert.equal(await current(p), "reading-heading");
  assert.equal(await text(p, "#reading-heading"), "Saved workspaces");
  await p.getByRole("button", { name: /Open saved workspace/ }).click();
  // The identity behind a modal can already contain the new name while
  // the storage listing is still refreshing. Find is ready at dismissal.
  await sheet.waitFor({ state: "hidden" });
  assert.match(await text(p, ".session-identity"), /North Coast review/);
  await findEntry(p, "North Coast journals");
  await p.keyboard.press("Enter");
  assert.equal(await current(p), "service-entry-title");
});

test("the visible Services route from an empty copy leads through editing, saving and reopening on a phone", async t => {
  const p = await start(t, { viewport: { width: 320, height: 680 }, hasTouch: true });
  await p.locator(".first-tasks button").tap();
  await p.locator(".resume-copy").getByRole("button", { name: "Explore sample data" }).tap();
  const subscription = p.getByRole("button", { name: /North Coast journals/ });
  await subscription.tap();
  const title = p.getByLabel("Record title", { exact: true });
  assert.equal(await p.getByLabel(/^Renewal date/).inputValue(), "2027-06-30");
  await p.getByRole("button", { name: "Edit title" }).tap();
  assert.ok(await title.evaluate(el => el === document.activeElement && el.selectionStart === el.value.length));
  await p.keyboard.insertText(" · renewal review");
  await p.locator(".save-status").tap();
  const sheet = p.locator(".reading-sheet");
  assert.match(await sheet.innerText(), /Apply changes/);
  await click(p, "Return to edit");
  await p.locator('.service-editor button[type="submit"]:focus').waitFor();
  await click(p, "Apply changes");
  await click(p, "Save workspace…");
  await sheet.getByLabel("Workspace name").fill("Evening desk");
  await click(p, "Save in this browser");
  await p.locator(".notice-bar").getByText(/Created and saved/).waitFor();
  assert.equal(await p.locator(".keep-work").count(), 0);
  await p.goto(origin);
  await click(p, "Saved workspaces");
  assert.equal(await sheet.getByRole("button", { name: /Delete|Download/ }).count(), 0);
  assert.ok(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await p.getByRole("button", { name: /Open saved workspace Evening desk/ }).tap();
  await sheet.waitFor({ state: "hidden" });
  await nav(p, 3);
  await subscription.tap();
  assert.equal(await title.inputValue(), "North Coast journals package · renewal review");
});

test("an access-desk note starts where it is read and visibility corrections go straight to the checkbox", async t => {
  const p = await start(t);
  await click(p, "Explore sample data");
  await p.getByText("Coastal adaptation and working harbors", { exact: true }).click();
  assert.match(await text(p, ".record-row.selected"), /Coastal adaptation/);
  await click(p, "Notes (0)");
  await click(p, "Add note");
  assert.equal(await current(p), "handoff-note");
  assert.ok(!await p.getByText(/No notes yet/).isVisible());
  await p.keyboard.insertText("Check the proxy route");
  await click(p, "Apply update");
  await p.getByRole("button", { name: "Notes (1)", pressed: true }).waitFor();
  assert.ok(await p.getByRole("button", { name: "Add note" }).evaluate(el => el === document.activeElement));
  assert.match(await text(p, ".compact-list"), /Check the proxy route/);
  await nav(p, 1);
  await p.getByText("Suppressed record is public", { exact: true }).click();
  await click(p, "Edit visibility");
  assert.equal(await current(p), "access-visibility");
  await p.keyboard.press("Space");
  assert.equal(await p.locator("#access-visibility").isChecked(), false);
  await click(p, "Apply changes");
  await p.locator(".notice-bar").getByText(/library catalog is unchanged/).waitFor();
  assert.equal(await p.getByRole("button", { name: "Edit visibility" }).count(), 0);
  assert.match(await text(p, ".case-kicker"), /Special Collections · Suppressed/);
  assert.ok(await p.getByRole("button", { name: "Save workspace…" }).isVisible());
});

test("the save sheet protects an in-progress write and waits for the browser before confirming", async t => {
  const p = await start(t);
  await sample(p);
  await p.locator(".save-status").click();
  const sheet = p.locator(".reading-sheet");
  await sheet.getByLabel("Workspace name").fill("Morning coverage");
  // Let the real write finish but hold its completion callback. The UI must
  // wait for that signal even on a fast disk and after focus changes.
  await p.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      const transaction = original.apply(this, args);
      if (transaction.mode === "readwrite") {
        IDBDatabase.prototype.transaction = original;
        transaction.addEventListener("complete", event => {
          event.stopImmediatePropagation();
          window.resumeSave = () => transaction.oncomplete(event);
        }, { once: true });
      }
      return transaction;
    };
  });
  await click(p, "Save in this browser");
  await p.waitForFunction(() => Boolean(window.resumeSave));
  assert.match(await sheet.innerText(), /Saving…/);
  assert.match(await text(p, ".save-status"), /Saving…/);
  await p.keyboard.press("Escape");
  assert.ok(await sheet.isVisible());
  assert.ok(await sheet.getByRole("button", { name: "Close" }).isDisabled());
  assert.equal(await p.evaluate(() => window.dispatchEvent(new window.Event("beforeunload", { cancelable: true }))), false);
  await p.evaluate(() => window.resumeSave());
  await sheet.waitFor({ state: "hidden" });
  assert.match(await text(p, ".save-status"), /Saved in this browser/);
  await p.reload();
  await click(p, "Saved workspaces");
  assert.equal(await sheet.getByRole("button", { name: /Open saved workspace Morning coverage/ }).count(), 1);
});
