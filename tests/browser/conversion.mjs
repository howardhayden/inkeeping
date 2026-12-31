/* global document, DataTransfer, DragEvent */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { start, openNavigation } from "./fixture.mjs";

const csv = {
  name: "Reading room.csv", mimeType: "text/csv",
  buffer: Buffer.from("id,title,creators,year,format\nID1,Trees & snow,Ingrid Holm,1982,Book\nID2,Snowfall,Anna Lind,2005,Map\n"),
};
const button = (p, name) => p.getByRole("button", { name, exact: true });
const upload = p => p.getByLabel("Choose a file to convert");
const format = p => p.getByRole("combobox", { name: "Convert to" });
const focus = target => target.evaluate(el => el === document.activeElement);
async function download(p) {
  const [file] = await Promise.all([p.waitForEvent("download"), button(p, "Download").press("Enter")]);
  return { name: file.suggestedFilename(), body: await readFile(await file.path(), "utf8") };
}

test("a fresh tab converts single or multiple records without workspace admission and can re-read MARCXML", async t => {
  const p = await start(t);
  const opener = button(p, "Convert a file");
  await opener.press("Enter");
  await upload(p).setInputFiles(csv);
  assert.equal(await format(p).inputValue(), "mods");
  assert.equal(await format(p).locator("option").count(), 11);
  assert.equal(await p.locator(".evidence-disposition").count(), 0);
  await p.locator(".converter-preview > summary").press("Space");
  const batch = await download(p);
  assert.equal(batch.name, "Reading-room.converted.mods.xml");
  assert.equal(batch.body, await p.locator(".converter-preview pre").textContent());
  assert.equal(batch.body.match(/<mods>/g).length, 2);
  assert.match(batch.body, /Trees &amp; snow/);
  await format(p).selectOption("marcxml");
  await p.getByRole("combobox", { name: "Include" }).selectOption("1");
  const single = await download(p);
  assert.match(single.name, /\.converted\.marcxml$/);
  assert.match(single.body, /Snowfall/);
  assert.doesNotMatch(single.body, /ID1/);
  await upload(p).setInputFiles({ name: single.name, mimeType: "application/xml", buffer: Buffer.from(single.body) });
  await p.locator(".conversion-line").first().getByText("MARCXML", { exact: true }).waitFor();
  await format(p).selectOption("laclab-json");
  assert.deepEqual(JSON.parse((await download(p)).body).records.map(row => row.title), ["Snowfall"]);
  await p.keyboard.press("Escape");
  assert.ok(await focus(opener));
  assert.equal(await p.locator(".first-use").count(), 1);
  assert.equal(await p.locator(".notice-bar").count(), 0);
  assert.equal(await p.locator(".app-shell").getAttribute("data-sidebar"), "false");
  await opener.press("Enter");
  assert.equal(await button(p, "Download").count(), 0);
});

test("Find reaches conversion from an unfinished edit, and dismissal preserves the field and its draft", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  await button(p, "Explore sample data").click();
  await openNavigation(p);
  await p.locator(".primary-nav button").nth(1).click();
  await button(p, "Edit record").click();
  const title = p.getByRole("textbox", { name: "Title", exact: true });
  await title.fill("An unfinished correction");
  await title.press("Control+k");
  const search = p.getByRole("combobox", { name: "Find" });
  await search.fill("convert csv to mods");
  await search.press("Enter");
  await upload(p).setInputFiles(csv);
  const file = await download(p);
  assert.doesNotMatch(file.body, /BIB-00|An unfinished correction/);
  await p.keyboard.press("Escape");
  assert.equal(await title.inputValue(), "An unfinished correction");
  assert.ok(await focus(title));
});

test("conversion shares import's selected file, restores the review and keeps the original decision separate", async t => {
  const p = await start(t);
  await button(p, "Import").click();
  await p.getByLabel("Choose library data").setInputFiles(csv);
  const convert = button(p, "Convert this file");
  await convert.press("Enter");
  await p.getByRole("dialog", { name: "Convert a file" }).waitFor();
  assert.equal(await p.locator("dialog[open]").count(), 1);
  assert.ok(await focus(p.locator("#import-title")));
  assert.match((await download(p)).body, /Snowfall/);
  await upload(p).setInputFiles({ ...csv, name: "other.csv", buffer: Buffer.from("id,title\nALT1,Other book\n") });
  await p.getByText("other.csv", { exact: true }).waitFor();
  await p.keyboard.press("Escape");
  assert.ok(await focus(convert));
  assert.match(await p.locator(".import-review").innerText(), /Reading room\.csv/);
  await button(p, "Continue").click();
  assert.match(await p.locator(".panel-heading").innerText(), /Reading room\.csv/);
  await p.keyboard.press("Escape");
  assert.equal(await p.locator(".first-use").count(), 1);
});

test("an archival CSV in the general file picker can be converted without catalog admission", async t => {
  const p = await start(t);
  await button(p, "Import").click();
  const choose = p.getByLabel("Choose library data");
  await choose.setInputFiles({ name: "plans.csv", mimeType: "text/csv",
    buffer: Buffer.from("legacyId,identifier,title,levelOfDescription\nROOT,MS33,Library plans,Collection\n") });
  const convert = button(p, "Convert this file");
  await convert.waitFor();
  assert.match(await p.getByRole("dialog").innerText(), /use Archives/);
  assert.equal(await button(p, "Continue").count(), 0);
  await convert.press("Enter");
  await format(p).selectOption("ead4");
  assert.match((await download(p)).body, /MS33/);
  await button(p, "Back to import").press("Enter");
  assert.ok(await focus(convert));
  await choose.setInputFiles(csv);
  await button(p, "Continue").waitFor();
  assert.doesNotMatch(await p.getByRole("dialog").innerText(), /plans\.csv/);
});

test("a narrow window accepts archival drops and clears previous output on malformed or multiple files", async t => {
  const p = await start(t, { viewport: { width: 320, height: 690 }, reducedMotion: "reduce" });
  await button(p, "Convert a file").click();
  const drop = count => p.locator(".converter").evaluate((el, n) => {
    const transfer = new DataTransfer();
    for (let i = 0; i < n; i++) transfer.items.add(new File([
      "legacyId,identifier,title,levelOfDescription\n1,MS33,Library plans,Collection\n",
    ], "plans" + i + ".csv", { type: "text/csv" }));
    el.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
  }, count);
  await drop(1);
  await format(p).selectOption("ead3");
  await p.getByRole("alert").filter({ hasText: /schema package/i }).waitFor();
  assert.equal(await button(p, "Download").count(), 0);
  await format(p).selectOption("schema-package");
  const retained = JSON.parse((await download(p)).body);
  assert.equal(retained.records[0].id, "1");
  await upload(p).setInputFiles({ name: "description.csv", mimeType: "text/csv",
    buffer: Buffer.from("legacyId,identifier,title,levelOfDescription\nROOT,MS33,Library plans,Collection\n") });
  await p.getByText("description.csv", { exact: true }).waitFor();
  await format(p).selectOption("ead3");
  const ead = await download(p);
  assert.match(ead.body, /MS33/);
  assert.match(ead.body, /Library plans/);
  await format(p).selectOption("dctap-csv");
  assert.match(await p.locator(".conversion-note").innerText(), /no records/);
  assert.ok(await p.locator("dialog[open]").evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  await drop(2);
  assert.match(await p.getByRole("alert").innerText(), /one file/);
  assert.equal(await button(p, "Download").count(), 0);
  await upload(p).setInputFiles(csv);
  await button(p, "Download").waitFor();
  await upload(p).setInputFiles({ name: "bad.csv", mimeType: "text/csv", buffer: Buffer.from("title,links\nA,http://localhost/\n") });
  await p.getByRole("alert").waitFor();
  assert.equal(await button(p, "Download").count(), 0);
  assert.equal(await p.locator(".converter-preview").count(), 0);
});

test("a 1,000-record catalog reopens in full beyond the preview limit at double text size", async t => {
  const p = await start(t, { doubleText: true, viewport: { width: 320, height: 640 } });
  await button(p, "Convert a file").press("Enter");
  const rows = Array.from({ length: 1000 }, (_, i) => `BK${i + 1},Åland & the coastline ${i + 1},Lind Eva,1986,Book`);
  await upload(p).setInputFiles({
    ...csv, name: "図書館-" + "a".repeat(115) + ".csv",
    buffer: Buffer.from("id,title,creators,year,format\n" + rows.join("\n")),
  });
  const include = p.getByRole("combobox", { name: "Include" });
  await include.locator("option").nth(1000).waitFor({ state: "attached" });
  await format(p).selectOption("marcxml");
  await p.locator(".converter-preview summary").press("Enter");
  const batch = await download(p);
  assert.equal(batch.body.match(/<record type=/g).length, 1000);
  assert.equal(await p.locator(".converter-preview pre").textContent(), batch.body.slice(0, 12000));
  assert.ok(await p.locator("dialog[open]").evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  await include.selectOption("999");
  const last = await download(p);
  assert.equal(last.body.match(/<record type=/g).length, 1);
  assert.match(last.body, /BK1000/);
  await upload(p).setInputFiles({ name: batch.name, mimeType: "application/xml", buffer: Buffer.from(batch.body) });
  await p.locator(".conversion-line").first().getByText("MARCXML", { exact: true }).waitFor();
  await format(p).selectOption("laclab-json");
  const records = JSON.parse((await download(p)).body).records;
  assert.equal(records.length, 1000);
  assert.equal(records[999].title, "Åland & the coastline 1000");
});

test("original Dublin Core files convert from Import without inheriting permission to edit the workspace", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  await button(p, "Import").press("Enter");
  await p.getByLabel("Choose library data").setInputFiles({
    name: "earlier.dc.xml", mimeType: "application/xml",
    buffer: Buffer.from('<collection xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:record><dc:identifier>ARC:67</dc:identifier><dc:title>Rain &amp; snow</dc:title><dc:type>Book</dc:type></dc:record></collection>'),
  });
  await p.getByText(/preserve the original IDs/).waitFor();
  assert.equal(await button(p, "Continue").count(), 0);
  await button(p, "Convert this file").press("Enter");
  await format(p).selectOption("laclab-json");
  const legacy = p.getByRole("checkbox", { name: /earlier LACL/ });
  await legacy.press("Space");
  const copy = await download(p);
  const data = JSON.parse(copy.body);
  assert.match(copy.name, /\.laclab\.json$/);
  assert.equal(data.schema, "library-access-continuity-lab");
  assert.equal(data.records[0].id, "ARC:67");
  assert.equal(data.records[0].title, "Rain & snow");
  await p.getByRole("checkbox", { name: /Basic fields/ }).press("Space");
  const basic = JSON.parse((await download(p)).body).records[0];
  assert.equal(basic.id, "ARC:67");
  assert.equal("metadata" in basic, false);
  assert.equal("contributors" in basic, false);
  await format(p).selectOption("csv");
  await format(p).selectOption("laclab-json");
  assert.equal(await legacy.isChecked(), false);
  assert.equal(JSON.parse((await download(p)).body).schema, "in-keeping/catalog-batch");
  assert.equal(await p.locator(".evidence-disposition").count(), 0);
});
