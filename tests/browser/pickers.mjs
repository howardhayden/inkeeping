/* global CSS, document, getComputedStyle, requestAnimationFrame */
import assert from "node:assert/strict";
import test from "node:test";
import { engine, openNavigation, start } from "./fixture.mjs";

const tab = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";

async function editRecord(t, options) {
  const p = await start(t, options);
  const click = name => p.getByRole("button", { name, exact: true }).click();
  await click("Import");
  await click("Sample data");
  await p.locator("#open-ACL-01").waitFor();
  await openNavigation(p);
  await p.locator(".primary-nav button").nth(1).click();
  await click("Edit record");
  const form = p.locator(".correction-form");
  const picker = form.getByRole("combobox", { name: "Resource type" });
  const details = form.locator(".more-values");
  return { p, form, picker, details, summary: details.locator("summary") };
}

// Sample actual option geometry and disclosure height. A pseudo-element can
// report intermediate CSS values after its content has already disappeared.
async function frames(node, act) {
  const stream = await node.evaluateHandle(el => {
    const picker = el.localName === "select";
    const wasOpen = el.matches(":open");
    const box = picker ? el.options[0] : el;
    const samples = [];
    const done = new Promise((resolve, reject) => {
      const deadline = Date.now() + 5000;
      let stable = 0;
      function read() {
        if (Date.now() > deadline) return reject(new Error("Control did not change state and settle"));
        if (el.matches(":open") !== wasOpen) {
          const style = getComputedStyle(el, picker ? "::picker(select)" : "::details-content");
          const { x, y, height } = box.getBoundingClientRect();
          const visible = style.display !== "none" && style.visibility !== "hidden";
          const step = picker ? style.clipPath : height;
          stable = samples.at(-1)?.step === step ? stable + 1 : 0;
          samples.push({ step, x, y, visible, hit: style.pointerEvents });
          if (stable >= 3) return resolve(samples);
        }
        requestAnimationFrame(read);
      }
      read();
    });
    return { done };
  });
  try {
    await act();
    return await stream.evaluate(state => state.done);
  } finally {
    await stream.dispose();
  }
}
const distinct = rows => new Set(rows.map(row => row.step)).size;

test("native picker keeps its anchor on exit and releases the next field immediately", async t => {
  const { p, form, picker } = await editRecord(t);
  if (!await picker.evaluate(el => getComputedStyle(el).appearance === "base-select")) return t.skip("Platform picker");
  const title = form.getByRole("textbox", { name: "Title", exact: true });
  await title.fill("Unfinished title");
  const value = await picker.inputValue();
  const entering = await frames(picker, () => picker.click());
  assert.ok(distinct(entering) >= 3, "Picker opens gradually");
  await p.keyboard.press("ArrowDown");
  assert.ok(await picker.evaluate(el => el.hasAttribute("data-navigating")));
  await picker.locator("option").nth(1).hover();
  assert.ok(await picker.evaluate(el => !el.hasAttribute("data-navigating")));
  const closing = await frames(picker, () => p.keyboard.press("Escape"));
  const leaving = closing.filter(row => row.visible);
  assert.ok(distinct(leaving) >= 3, "Picker closes gradually");
  const anchor = entering.at(-1);
  assert.ok(leaving.every(row => row.hit === "none" &&
    Math.abs(row.x - anchor.x) <= 1 && Math.abs(row.y - anchor.y) <= 1));
  assert.equal(closing.at(-1).visible, false);
  assert.equal(await picker.inputValue(), value);
  assert.ok(await picker.evaluate(el => el === document.activeElement));

  // A keyboard reopen has no pointer event to end the previous arrow preview.
  await p.keyboard.press("Space");
  await p.keyboard.press("ArrowDown");
  await frames(picker, () => p.keyboard.press("Escape"));
  assert.ok(distinct(await frames(picker, () => p.keyboard.press("Space"))) >= 3);
  await p.keyboard.press("Escape");

  // Reverse an opening menu, reopen it, then switch fields during the exit.
  await picker.click();
  await p.keyboard.press("Escape");
  await picker.click();
  assert.ok(await picker.evaluate(el => el.matches(":open")));
  await p.keyboard.press("Escape");
  const next = form.getByRole("combobox", { name: "Availability" });
  await next.click();
  assert.ok(await next.evaluate(el => el.matches(":open")));
  await p.keyboard.press("Home");
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  assert.equal(await next.inputValue(), "Online");
  assert.equal(await title.inputValue(), "Unfinished title");
});

test("disclosure eases both ways and fast Tab bypasses closing inputs", async t => {
  const { p, form, details, summary } = await editRecord(t);
  const supports = await p.evaluate(() => CSS.supports("selector(details::details-content)") && CSS.supports("interpolate-size: allow-keywords"));
  if (supports) {
    assert.ok(distinct(await frames(details, () => summary.click())) >= 3);
    assert.ok(distinct(await frames(details, () => summary.click())) >= 3);
  }
  await summary.focus();
  await p.keyboard.press("Enter");
  await p.keyboard.press(tab);
  assert.ok(await details.evaluate(el => {
    const field = document.activeElement;
    return el.contains(field) && field.localName !== "summary" && el.getBoundingClientRect().bottom >= field.getBoundingClientRect().bottom - 1;
  }));
  await summary.focus();
  await p.keyboard.press("Enter");
  await p.keyboard.press(tab);
  const cancel = form.getByRole("button", { name: "Cancel" });
  assert.ok(await cancel.evaluate(el => el === document.activeElement));
  if (supports) await p.waitForFunction(() => getComputedStyle(document.querySelector(".correction-form .more-values"), "::details-content").display === "none");
  assert.ok(await cancel.evaluate(el => el === document.activeElement));
});

test("reduced motion skips picker and disclosure travel, forced colors restores native appearance", async t => {
  const { p, picker, details, summary } = await editRecord(t, { reducedMotion: "reduce" });
  if (await picker.evaluate(el => getComputedStyle(el).appearance === "base-select")) {
    assert.equal(distinct(await frames(picker, () => picker.click())), 1);
    assert.equal((await frames(picker, () => p.keyboard.press("Escape"))).some(row => row.visible), false);
  }
  assert.equal(distinct(await frames(details, () => summary.click())), 1);
  assert.equal(distinct(await frames(details, () => summary.click())), 1);
  if (engine === "chromium") {
    await p.emulateMedia({ forcedColors: "active", reducedMotion: "no-preference" });
    assert.equal(await picker.evaluate(el => getComputedStyle(el).appearance), "auto");
    assert.equal(distinct(await frames(details, () => summary.click())), 1);
  }
});
