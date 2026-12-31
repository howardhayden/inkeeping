import assert from "node:assert/strict";
import test from "node:test";
import { openNavigation, start } from "./fixture.mjs";

const button = (scope, name) => scope.getByRole("button", { name, exact: true });

async function records(page) {
  await openNavigation(page);
  await page.locator(".primary-nav button").filter({ hasText: "Records" }).click();
  await page.getByRole("main", { name: "Records", exact: true }).waitFor();
}

async function preview(page) {
  await button(page, "Public discovery").press("Enter");
  const sheet = page.getByRole("dialog", { name: "Public discovery" });
  await sheet.waitFor();
  return sheet;
}

test("Find and Overview open the same reader view without publishing, changing the workspace or retaining a prior search", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  await p.keyboard.press("Control+k");
  const find = p.getByRole("combobox", { name: "Find" });
  await find.fill("public discovery");
  await find.press("Enter");
  const empty = p.getByRole("dialog", { name: "Public discovery" });
  await empty.getByText("No records are visible to readers yet.").waitFor();
  await p.keyboard.press("Escape");
  await button(p, "Explore sample data").click();
  const sheet = await preview(p);
  await sheet.getByRole("searchbox").fill("coastwise archive");
  assert.equal(await sheet.getByRole("status").textContent(), "1 record");
  await button(sheet, "Close").press("Enter");
  await sheet.waitFor({ state: "hidden" });
  await p.locator(".overview .discovery-link:focus").waitFor();
  await p.keyboard.press("Control+k");
  await find.fill("public discovery");
  await find.press("Enter");
  assert.equal(await sheet.getByRole("searchbox").inputValue(), "");
  assert.equal(await sheet.getByRole("status").textContent(), "5 records");
  await p.keyboard.press("Escape");
  await sheet.waitFor({ state: "hidden" });
  await p.locator("#overview-title").waitFor();
});

test("public discovery opens at the selected title, finds the public copy and returns to the same staff record", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  await button(p, "Explore sample data").click();
  await records(p);
  await p.locator(".record-row").filter({ hasText: "The coastwise archive" }).click();
  const sheet = await preview(p);
  const search = sheet.getByRole("searchbox", { name: "Search public records" });
  const detail = sheet.getByRole("article");
  assert.match(await detail.innerText(), /The coastwise archive/);
  assert.match(await detail.innerText(), /Requests are unavailable/);
  assert.equal(await sheet.getByRole("status").textContent(), "5 records");
  assert.doesNotMatch(await sheet.innerText(), /BIB-|Special Collections|NCLN-9921|https?:/);
  assert.equal(await sheet.locator("a,form").count(), 0);
  await search.fill("creator:Ortiz");
  await search.press("ArrowDown");
  await sheet.locator(".record-row:focus").waitFor();
  await p.keyboard.press("Enter");
  await detail.locator("h3:focus").waitFor();
  assert.match(await detail.innerText(), /Salt marsh restoration/);
  await p.keyboard.press("ArrowLeft");
  await sheet.locator(".record-row:focus").waitFor();
  await p.keyboard.press("ArrowRight");
  await detail.locator("h3:focus").waitFor();
  await button(sheet, "Back to results").press("Enter");
  await sheet.locator(".record-row:focus").waitFor();
  await search.fill("isbn:978-0-306-40615-7");
  assert.equal(await sheet.getByRole("status").textContent(), "1 record");
  assert.match(await detail.innerText(), /Annex/);
  assert.match(await detail.innerText(), /This item can be requested/);
  assert.match(await detail.innerText(), /ISBN 9780306406157/);
  assert.doesNotMatch(await sheet.innerText(), /Special Collections/);
  for (const term of ["BIB-004102", "NCLN-9921", "Special Collections"]) {
    await search.fill(term);
    assert.match(await sheet.getByRole("status").textContent(), /No matches/);
    assert.equal(await detail.count(), 0);
  }
  await search.press("Escape");
  assert.equal(await search.inputValue(), "");
  assert.equal(await sheet.getByRole("status").textContent(), "5 records");
  await search.press("Escape");
  await sheet.waitFor({ state: "hidden" });
  await p.locator("#discovery-command:focus").waitFor();
  assert.match(await p.locator(".records-view .record-row.selected").innerText(), /The coastwise archive/);
});

test("a small window pages through visible records only, without private identifiers, source notes or URLs", async t => {
  const p = await start(t, { reducedMotion: "reduce", viewport: { width: 360, height: 700 } });
  await button(p, "Import").click();
  await p.getByLabel("Choose library data").setInputFiles({
    name: "desk-export.csv", mimeType: "text/csv",
    buffer: Buffer.from([
      "id,title,format,suppressed,public_visible,identifiers,notes",
      "H1,Staff register,Book,false,false,,",
      "H2,Private index,Book,true,false,,",
      ...Array.from({ length: 6 }, (_, i) =>
        `DESK${i},Harbor map ${i + 1},Map,false,true,uri:https://example.org/internal?access=secret${i},Internal memorandum`),
    ].join("\n")),
  });
  await button(p, "Continue").click();
  const form = p.locator(".evidence-disposition");
  await form.getByLabel("Your decision").selectOption("admit-unverified");
  await form.getByLabel("File source").selectOption("direct-export");
  await form.getByLabel("Custody note").fill("Synthetic map catalog");
  await form.getByLabel("Your role").fill("Cataloger");
  await form.getByLabel("Reason").fill("Check reader visibility");
  await form.getByLabel("Policy or ticket").fill("TEST-20");
  await button(form, "Import as unverified").click();
  await p.locator(".notice-bar").getByText(/Added .* as unverified/).waitFor();
  await records(p);
  const sheet = await preview(p);
  assert.equal(await sheet.getByRole("status").textContent(), "1–5 of 6 records");
  assert.doesNotMatch(await sheet.innerText(), /register|Private index|DESK|secret|memorandum|example.org/i);
  await button(sheet, "Next").press("Enter");
  await sheet.locator(".record-row:focus").waitFor();
  assert.equal(await sheet.getByRole("status").textContent(), "6–6 of 6 records");
  assert.match(await sheet.getByRole("article").innerText(), /Harbor map 6/);
  assert.equal(await sheet.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
  for (const term of ["Staff register", "Private index", "internal", "secret", "memorandum"]) {
    await sheet.getByRole("searchbox").fill(term);
    assert.match(await sheet.getByRole("status").textContent(), /No matches/);
  }
  await button(sheet, "Close").press("Enter");
  await sheet.waitFor({ state: "hidden" });
});
