/* global indexedDB */
import test from "node:test";
import assert from "node:assert/strict";
import { start, engine, origin } from "./fixture.mjs";

async function catalogPage(t, options) {
  const p = await start(t, options);
  // WebKit exposes File.stream() reads as internal same-origin blob requests
  // in Web Inspector. Only allow the local blob loader through this fixture.
  if (engine === "webkit") await p.context().route("blob:" + origin + "/**", route => route.continue());
  return p;
}

const button = (p, name) => p.getByRole("button", { name, exact: true });

const rowCount = process.env.BATCH_STRESS === "1" ? 500000 : 100000;
const formatted = rowCount.toLocaleString("en-US");

test(formatted + " catalog rows stay in the worker and only a reviewed selection enters import", async t => {
  const p = await catalogPage(t, { reducedMotion: "reduce" });
  const requests = [];
  p.on("request", request => requests.push(request.url()));
  await button(p, "Import").click();
  const data = ["id,title,creators,format"];
  for (let i = 1; i <= rowCount; i++) data.push(`ID${i},Where the north wind blows ${i},Liu and Andres,Book`);
  const source = { name: "North.csv", mimeType: "text/csv", buffer: Buffer.from(data.join("\n")) };
  assert.ok(source.buffer.length > 5 * 1024 * 1024);
  await p.getByLabel("Choose library data").setInputFiles(source);
  await p.locator(".batch").getByText(formatted + " records · 0 missing").waitFor({ timeout: 40_000 });
  const list = p.getByRole("listbox", { name: "Catalog records" });
  const options = list.getByRole("option");
  await options.first().waitFor();
  assert.ok(await options.count() <= 32);
  assert.equal(await options.first().getAttribute("aria-setsize"), String(rowCount));
  assert.ok(requests.some(url => url.includes("/assets/batch.worker-")));
  assert.equal(await p.locator(".import-review").count(), 0);
  await list.press("Space");
  await list.press("End");
  await list.locator(`[aria-posinset="${rowCount}"][data-active]`).waitFor();
  assert.ok(await options.count() <= 32);
  await list.press("Space");
  const search = p.getByLabel("Search staged catalog");
  await search.fill("ID5849");
  await button(p, "Select all matches").click();
  await p.locator(".batch").getByText(/13 selected across filters/).waitFor();
  await button(p, "Clear selection").click();
  await search.fill("");
  await list.locator('[aria-posinset="1"]').click();
  await list.press("End");
  await list.locator(`[aria-posinset="${rowCount}"][data-active]`).waitFor();
  await list.press("Space");
  await search.fill("ID58497");
  await list.getByText("ID58497", { exact: true }).click();
  await p.locator(".batch").getByText(/3 selected across filters/).waitFor();
  await button(p, "Review selected records").click();
  const review = p.locator(".import-review");
  await review.waitFor();
  assert.match(await review.innerText(), /North\.selection\.csv/);
  assert.match(await review.innerText(), /3 records/);
  await button(p, "Continue").waitFor();
  await p.keyboard.press("Escape");
  await p.waitForFunction(async () => !indexedDB.databases || !(await indexedDB.databases()).some(db => db.name.startsWith("in-keeping-stage-")));
});

test("a phone user can recover from malformed input and inspect KBART without opening external links", async t => {
  const p = await catalogPage(t, { viewport: { width: 320, height: 660 }, reducedMotion: "reduce" });
  await button(p, "Import").click();
  await p.locator(".batch > summary").click();
  const upload = p.getByLabel("Choose large catalog");
  await upload.setInputFiles({ name: "bad.csv", mimeType: "text/csv", buffer: Buffer.from('title\n"unfinished') });
  await p.locator(".batch").getByRole("alert").waitFor();
  await upload.setInputFiles({ name: "titles.kbart", mimeType: "text/plain",
    buffer: Buffer.from("publication_title\ttitle_id\ttitle_url\n" + "Long".repeat(100) + "\t\thttps://example.com/") });
  const option = p.locator(".batch").getByRole("option");
  await option.waitFor();
  await p.getByLabel("Missing fields only").check();
  await option.click();
  assert.equal(await option.getAttribute("aria-selected"), "true");
  assert.ok(await p.locator("#import-panel").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await button(p, "Clear catalog").click();
  assert.equal(await p.locator(".batch-session").count(), 0);
});
