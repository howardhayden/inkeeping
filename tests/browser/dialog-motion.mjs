/* global document, getComputedStyle, requestAnimationFrame, DOMMatrixReadOnly */
import assert from "node:assert/strict";
import test from "node:test";
import { engine, start } from "./fixture.mjs";

// Sample the real sheet after it leaves the top layer. A fading backdrop or
// an animation with no visible content would otherwise pass an event check.
async function frames(p, opening, act) {
  const stream = await p.evaluateHandle(entering => {
    const samples = [];
    const done = new Promise((resolve, reject) => {
      const end = Date.now() + 5000;
      function read() {
        if (Date.now() > end) return reject(new Error("Sheet did not settle"));
        const sheet = document.querySelector("dialog[open], .dialog-slot[inert] > dialog, .team-slot[data-present] > dialog");
        if (!sheet && !entering) return resolve(samples);
        if (sheet?.open === entering) {
          const style = getComputedStyle(sheet);
          const matrix = new DOMMatrixReadOnly(style.transform === "none" ? undefined : style.transform);
          const { x, y, width, height } = sheet.getBoundingClientRect();
          const opacity = Number(style.opacity);
          samples.push({ opacity, x: x - matrix.m41, y: y - matrix.m42, width, height,
            dx: matrix.m41, dy: matrix.m42, hit: style.pointerEvents,
            inert: Boolean(sheet.closest('[inert][aria-hidden="true"]')), focused: sheet.contains(document.activeElement),
            blocks: sheet.contains(document.elementFromPoint(x + width / 2, y + height / 2)) });
          if (entering && opacity === 1 && style.transform === "none") return resolve(samples);
        }
        requestAnimationFrame(read);
      }
      read();
    });
    return { done };
  }, opening);
  try {
    await act();
    return await stream.evaluate(state => state.done);
  } finally {
    await stream.dispose();
  }
}

async function checkGlass(p) {
  const backgrounds = await p.locator("dialog[open]").evaluate(sheet => [
    getComputedStyle(sheet, "::backdrop").backgroundColor,
    getComputedStyle(sheet.closest(".app-shell"), "::after").backgroundColor,
  ]);
  for (const color of backgrounds) assert.match(color, /^(transparent|rgba\(\d+, \d+, \d+, 0\))$/);
}

async function checkMotion(p, opener, axis = "dy") {
  const enter = await frames(p, true, () => opener.press("Enter"));
  const anchor = enter.at(-1);
  await checkGlass(p);
  const leave = await frames(p, false, () => p.keyboard.press("Escape"));
  for (const [direction, steps] of [["opening", enter], ["closing", leave]]) {
    assert.ok(new Set(steps.map(row => row.opacity)).size >= 3, direction + " fades");
    assert.ok(steps.some(row => row[axis] < -1), direction + " travels");
  }
  assert.ok(enter[0].opacity < anchor.opacity && leave[0].opacity > leave.at(-1).opacity);
  assert.ok(leave.every(row => row.hit === "none" && row.inert && !row.focused && !row.blocks));
  assert.ok(leave.every(row => ["x", "y", "width", "height"].every(key =>
    Math.abs(row[key] - anchor[key]) <= 1)), "Closing preserves the open sheet's layout");
  assert.ok(await opener.evaluate(el => el === document.activeElement));
}

test("Find, Guide, Save, Import, Team and the compact sidebar enter and release in place", async t => {
  const p = await start(t);
  for (const selector of [".jump-toggle", ".guide-toggle", ".save-status", ".import-toggle", ".team-toggle"]) {
    await checkMotion(p, p.locator(selector));
  }
  await p.setViewportSize({ width: 390, height: 720 });
  await checkMotion(p, p.locator(".menu-toggle"), "dx");
});

test("an interrupted exit leaves no stale query or discarded workspace draft", async t => {
  const p = await start(t);
  const find = p.getByRole("combobox", { name: "Find" });
  await p.keyboard.press("Control+k");
  await find.fill("uncommitted");
  await p.keyboard.press("Escape");
  await p.keyboard.press("Control+k");
  assert.equal(await find.inputValue(), "");
  assert.equal(await p.locator("dialog").count(), 1);
  await p.keyboard.press("Escape");
  await p.keyboard.press("Control+s");
  const name = p.getByRole("textbox", { name: "Workspace name" });
  await name.fill("Discard me");
  await name.press("Enter");
  p.once("dialog", prompt => prompt.accept());
  await p.keyboard.press("Escape");
  await p.keyboard.press("Control+s");
  assert.equal(await name.inputValue(), "");
  assert.equal(await p.getByRole("dialog").count(), 1);
});

test("reduced motion and forced colors leave no closing surface", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  async function check() {
    await p.locator(".jump-toggle").press("Enter");
    await checkGlass(p);
    assert.ok(await p.locator("dialog[open]").evaluate(el =>
      getComputedStyle(el).opacity === "1" && getComputedStyle(el).transform === "none"));
    await p.keyboard.press("Escape");
    assert.equal(await p.locator("dialog").count(), 0);
  }
  await check();
  if (engine === "chromium") {
    await p.emulateMedia({ forcedColors: "active", reducedMotion: "no-preference" });
    await check();
  }
});
