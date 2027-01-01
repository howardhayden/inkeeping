/* global document, getComputedStyle */
import assert from "node:assert/strict";
import test from "node:test";
import { engine, openNavigation, origin, start } from "./fixture.mjs";

const button = (page, name) => page.getByRole("button", { name, exact: true });

test("Team and feedback use the same editable lines and keyboard switches as the desk", async t => {
  const page = await start(t, { reducedMotion: "reduce" });
  const toggle = page.locator(".team-toggle");
  await toggle.click();
  const tools = page.locator(".team-sheet[open]");
  const role = tools.getByLabel("Your role", { exact: true });
  await role.fill("Systems");
  assert.ok(await role.evaluate(field => field.closest(".property-row").hasAttribute("data-trace")));
  await role.press("Enter");
  await role.fill("Local correction");
  await role.press("Escape");
  assert.equal(await role.inputValue(), "Systems");
  assert.ok(await role.evaluate(field => {
    const line = field.parentElement.querySelector(".value-line");
    return line.getAttribute("aria-hidden") === "true" && line.dataset.content === field.value;
  }));
  // Plain arrow keys move between sections without submitting edited text.
  await button(tools, "Team").press("ArrowRight");
  await tools.getByLabel("Workspace hold").waitFor();
  await button(tools, "Hold").press("ArrowRight");
  const note = tools.getByRole("textbox", { name: "Note", exact: true });
  await note.fill("Feedback example");
  assert.ok(await note.evaluate(field => field.parentElement.matches(".inline-value.multiline") && !field.spellcheck
    && field.form.autocomplete === "off" && getComputedStyle(field).borderWidth === "0px"));
  await page.setViewportSize({ width: 320, height: 640 });
  for (const name of ["Send feedback", "Hold", "Team"]) {
    await button(tools, name).click();
    assert.ok(await tools.evaluate(dialog =>
      [dialog, ...dialog.querySelectorAll(".property-row")].every(row => row.scrollWidth <= row.clientWidth + 1)));
  }
  await button(tools, "Send feedback").click();
  assert.equal(await note.inputValue(), "Feedback example");
  await button(tools, "Close").click();
  await toggle.click();
  await button(tools, "Send feedback").click();
  assert.equal(await note.inputValue(), "");
  assert.equal(await tools.getByLabel("Role (required)").inputValue(), "");
});

test("the large catalog search clears locally and returns to the virtual list", async t => {
  const page = await start(t, { reducedMotion: "reduce" });
  if (engine === "webkit") await page.context().route("blob:" + origin + "/**", route => route.continue());
  await button(page, "Import").click();
  await page.locator(".batch > summary").click();
  await page.getByLabel("Choose large catalog").setInputFiles({
    name: "sample.csv", mimeType: "text/csv", buffer: Buffer.from("id,title\nA1,First title\nB2,Second title"),
  });
  const search = page.getByLabel("Search staged catalog");
  const list = page.getByRole("listbox", { name: "Catalog records" });
  await search.fill("First");
  await button(page, "Clear search").click();
  assert.equal(await search.inputValue(), "");
  assert.ok(await search.evaluate(field => field === document.activeElement && field.maxLength === 128 && !field.spellcheck));
  await search.fill("title");
  await search.press("Escape");
  assert.equal(await search.inputValue(), "");
  await search.press("ArrowDown");
  assert.ok(await list.evaluate(el => el === document.activeElement));
  await list.getByRole("option").first().waitFor();
  await list.press("Space");
  await list.locator('[aria-selected="true"]').waitFor();
});

test("320px with doubled text keeps commands separate and long previews keyboard-scrollable", async t => {
  const page = await start(t, { reducedMotion: "reduce", doubleText: true, viewport: { width: 320, height: 660 } });
  if (engine === "webkit") await page.context().route("blob:" + origin + "/**", route => route.continue());
  await button(page, "Explore sample data").click();
  await page.locator("#open-ACL-01").waitFor();
  await openNavigation(page);
  await page.locator(".primary-nav button").nth(2).click();
  await page.locator(".app-header .travel button:enabled").first().waitFor();
  assert.ok(await page.locator(".app-header").evaluate(header => {
    const keys = [".team-toggle", ".guide-toggle", ".import-toggle", ".jump-toggle"];
    const rects = keys.map(key => header.querySelector(key).getBoundingClientRect());
    return rects.every(({ width, left, right }, i) => width >= 24 && left >= 0 && right <= 320
      && (!i || rects[i - 1].right <= left + 1));
  }));
  await page.locator(".team-toggle").press("Enter");
  const panel = page.locator(".team-sheet[open]");
  assert.equal(await panel.getByRole("banner").count(), 0);
  await button(panel, "Send feedback").press("Enter");
  const preview = panel.getByRole("region", { name: "Diagnostics preview" });
  await panel.locator('pre[tabindex="0"]').waitFor();
  await preview.press("End");
  await page.waitForFunction(() => document.querySelector(".team-sheet pre").scrollTop > 0);
  await preview.press("Escape");
  await panel.waitFor({ state: "hidden" });
  assert.ok(await page.locator(".team-toggle").evaluate(el => el === document.activeElement));

  await button(page, "Import").click();
  await page.locator(".batch > summary").click();
  await page.getByLabel("Choose large catalog").setInputFiles({
    name: "sample.csv", mimeType: "text/csv",
    buffer: Buffer.from("id,title\nA1," + "Long catalog title ".repeat(12) + "\nB2,Short"),
  });
  const list = page.getByRole("listbox", { name: "Catalog records" });
  const first = list.getByRole("option").first();
  await first.waitFor();
  assert.ok(await first.locator("bdi").first().evaluate(el => el.clientWidth >= 60));
  assert.ok(await page.locator("dialog.import-panel").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await page.locator('.batch-current[tabindex="0"]').waitFor();
  await list.press("ArrowDown");
  await page.locator(".batch-current").filter({ hasText: "Short" }).waitFor();
  await page.locator(".batch-current:not([tabindex])").waitFor();
});
