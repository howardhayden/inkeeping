/* global document */
import test from "node:test";
import assert from "node:assert/strict";
import { openNavigation, start } from "./fixture.mjs";

test("the history filter compares a record independently of other sets and restores the whole revision", async t => {
  const page = await start(t, { reducedMotion: "reduce" });
  const click = name => page.getByRole("button", { name, exact: true }).click();
  await click("Import");
  await click("Sample data");
  await page.locator("#open-ACL-01").waitFor();
  await openNavigation(page);
  await page.locator(".primary-nav button").nth(5).click();
  const history = page.locator(".revision-list");
  const scope = history.getByRole("combobox", { name: "History for" });
  const articles = history.locator("article");
  const oldest = await articles.first().getAttribute("id");
  const member = page.getByRole("textbox", { name: "Member code", exact: true });
  for (let i = 0; i < 31; i++) {
    const previous = await articles.first().getAttribute("id");
    await member.click();
    await member.fill(`CODE${i}`);
    assert.equal(await member.inputValue(), `CODE${i}`);
    await click("Apply changes");
    await page.waitForFunction(id => document.querySelector(".revision-list article")?.id !== id, previous);
  }
  assert.equal(await articles.count(), 30);
  await click("Next");
  assert.equal(await articles.count(), 2);
  assert.equal(await articles.last().getAttribute("id"), oldest);
  assert.equal(await history.locator(".current-label").count(), 0);
  await scope.selectOption("records");
  await history.getByLabel("Record ID").fill("BIB-00814");
  assert.equal(await articles.count(), 1);
  assert.equal(await articles.first().getAttribute("id"), oldest);
  assert.match(await articles.first().innerText(), /Added · BIB-00814/);
  await articles.first().locator(".field-changes > summary").click();
  assert.match(await articles.first().innerText(), /Coastal adaptation/);
  await page.setViewportSize({ width: 320, height: 700 });
  assert.ok(await history.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  await history.getByLabel("Record ID").fill("missing-id");
  assert.equal(await articles.count(), 0);
  await scope.selectOption("config");
  assert.equal(await articles.count(), 30);
  await click("Next");
  page.once("dialog", dialog => dialog.accept());
  await articles.last().getByRole("button", { name: /Restore/ }).click();
  await page.waitForFunction(() => document.querySelector(".revision-list .current-label"));
  assert.equal(await member.inputValue(), "NRU");
});
