/* global window */
import assert from "node:assert/strict";
import test from "node:test";
import { start } from "./fixture.mjs";

const button = (p, name) => p.getByRole("button", { name, exact: true });
const focused = (p, locator) => locator.and(p.locator(":focus")).waitFor();

async function crossEdge(p, inside, backdrop, reverse = false) {
  const { x, y, width, height } = await inside.boundingBox();
  const start = [x + width / 2, y + height / 2];
  await p.mouse.move(...(reverse ? backdrop : start));
  await p.mouse.down();
  await p.mouse.move(...(reverse ? start : backdrop), { steps: 4 });
  await p.mouse.up();
  assert.equal(await p.locator("dialog[open]").count(), 1);
}

test("Find keeps its query through padding clicks, crossing drags and modified Escape", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  const trigger = button(p, "Find");
  await trigger.press("Enter");
  const field = p.getByRole("combobox", { name: "Find" });
  await focused(p, field);
  await p.keyboard.type("re");
  const bounds = await p.locator("dialog[open]").boundingBox();
  const outside = [bounds.x - 10, bounds.y + 24];
  await p.mouse.click(bounds.x + 3, bounds.y + 24);
  await focused(p, field);
  await crossEdge(p, field, outside);
  await crossEdge(p, field, outside, true);
  await p.keyboard.press("Control+Alt+Escape");
  await p.keyboard.press("Shift+Escape");
  assert.equal(await field.inputValue(), "re");
  await p.mouse.click(...outside);
  await focused(p, trigger);
  await p.keyboard.press("Enter");
  await focused(p, field);
  await p.keyboard.press("Escape");
  await focused(p, trigger);
});

test("Save distinguishes a drag, a declined discard, and undo inside the field", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  const status = p.locator(".save-status");
  await status.press("Enter");
  const name = p.getByRole("textbox", { name: "Workspace name" });
  await name.fill("Reference desk");
  const prompts = [];
  p.on("dialog", prompt => { prompts.push(prompt.message()); return prompt.dismiss(); });
  await crossEdge(p, name, [10, 10]);
  assert.deepEqual(prompts, []);
  await p.keyboard.press("ArrowLeft");
  const caret = await name.evaluate(el => el.selectionStart);
  await p.mouse.click(10, 10);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /Discard the workspace name/);
  await focused(p, name);
  assert.equal(await name.evaluate(el => el.selectionStart), caret);
  assert.equal(await name.inputValue(), "Reference desk");
  await p.keyboard.press("Escape");
  assert.equal(await name.inputValue(), "");
  await focused(p, name);
  await p.keyboard.press("Escape");
  await focused(p, status);
  assert.equal(prompts.length, 1);
});

test("Import protects an active read and asks before dropping an unfinished decision", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  const trigger = button(p, "Import");
  await trigger.press("Enter");
  const panel = p.locator("#import-panel[open]");
  // Pause delivery of the real file bytes to the disposable page.
  await p.evaluate(() => {
    const read = window.Blob.prototype.arrayBuffer;
    window.Blob.prototype.arrayBuffer = async function () {
      window.Blob.prototype.arrayBuffer = read;
      const bytes = await read.call(this);
      await new Promise(resolve => { window.finishRead = resolve; });
      return bytes;
    };
  });
  await p.getByLabel("Choose library data").setInputFiles({
    name: "review.csv", mimeType: "text/csv", buffer: Buffer.from("id,title\nA1,Harbors\n"),
  });
  await p.waitForFunction(() => Boolean(window.finishRead));
  assert.ok(await button(p, "Close import panel").isDisabled());
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  await p.mouse.click(10, 10);
  assert.equal(await panel.getAttribute("aria-busy"), "true");
  await p.evaluate(() => window.finishRead());
  await button(p, "Continue").click();
  const custody = p.getByLabel("Custody note");
  await custody.fill("Cataloging review");
  const prompts = [];
  p.on("dialog", prompt => {
    prompts.push(prompt.message());
    return prompts.length === 1 ? prompt.dismiss() : prompt.accept();
  });
  await crossEdge(p, custody, [10, 10]);
  assert.deepEqual(prompts, []);
  await p.mouse.click(10, 10);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /unfinished decision/);
  await focused(p, custody);
  assert.equal(await custody.inputValue(), "Cataloging review");
  await p.mouse.click(10, 10);
  await focused(p, trigger);
  assert.equal(prompts.length, 2);
  assert.equal(await p.locator(".plain-row").count(), 0);
});

test("Repeated Escape and Back respect a declined discard without leaving a hidden draft", async t => {
  const p = await start(t);
  await button(p, "Show sidebar").press("Enter");
  await p.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: /Services/ }).press("Enter");
  await p.waitForURL(/view=services/);
  const status = p.locator(".save-status");
  await status.press("Enter");
  const name = p.getByRole("textbox", { name: "Workspace name" });
  await name.fill("Evening desk");
  await p.keyboard.press("Enter");
  let prompts = 0;
  p.on("dialog", prompt => ++prompts < 5 ? prompt.dismiss() : prompt.accept());
  for (let attempt = 1; attempt <= 4; attempt++) {
    if (attempt === 4) {
      await p.goBack();
      await p.waitForURL(/view=services/);
    } else await p.keyboard.press("Escape");
    assert.equal(prompts, attempt);
    assert.equal(await p.locator("dialog[open]").count(), 1);
    await focused(p, name);
    assert.equal(await name.inputValue(), "Evening desk");
  }
  await p.keyboard.press("Escape");
  await focused(p, status);
  assert.equal(prompts, 5);
  await p.keyboard.press("Enter");
  assert.equal(await name.inputValue(), "");
});

test("A touch outside the guide or menu closes only the active sheet", async t => {
  const p = await start(t, { viewport: { width: 390, height: 780 }, hasTouch: true, reducedMotion: "reduce" });
  const menu = button(p, "Workspace menu");
  const guide = button(p, "Overview guide");
  await menu.tap();
  await p.locator("dialog[open] [aria-current]:focus").waitFor();
  await crossEdge(p, p.locator("dialog[open] .view-item.active"), [380, 100]);
  await p.touchscreen.tap(380, 100);
  await focused(p, menu);
  await guide.tap();
  await p.locator("#reading-heading:focus").waitFor();
  await p.touchscreen.tap(6, 200);
  await focused(p, guide);
  assert.equal(await p.locator("dialog[open]").count(), 0);
  assert.equal(await p.getByRole("main", { name: "Overview" }).count(), 1);
});

test("Keyboard dismissal recovers a missing opener without replacing a surviving one", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  const status = p.locator(".save-status");
  const find = button(p, "Find");
  const dismiss = async selector => {
    await p.locator(selector + ":focus").waitFor();
    await p.keyboard.press("Escape");
  };
  // Save is the first keystroke. There is no trigger for the browser to restore.
  await p.keyboard.press("Control+s");
  await dismiss("#reading-heading");
  await focused(p, status);
  await p.keyboard.press("Enter");
  await p.locator("#reading-heading:focus").waitFor();
  await p.setViewportSize({ width: 390, height: 720 });
  await p.locator(".menu-toggle").waitFor();
  await dismiss("#reading-heading");
  await focused(p, status);
  // A shortcut from an actual control should restore that control.
  await p.keyboard.press("Control+k");
  await dismiss(".quick-field input");
  await focused(p, status);
  await p.reload();
  await find.waitFor();
  await p.keyboard.press("Control+k");
  await dismiss(".quick-field input");
  await focused(p, find);
});
