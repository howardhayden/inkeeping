import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { openNavigation, start } from "./fixture.mjs";

const button = (page, name) => page.getByRole("button", { name, exact: true });

async function sample(t, view) {
  const page = await start(t, { reducedMotion: "reduce" });
  await button(page, "Explore sample data").click();
  await page.locator("#open-ACL-01").waitFor();
  if (!view) return page;
  await openNavigation(page);
  await page.locator(".primary-nav button").filter({ hasText: view }).click();
  await page.getByRole("main", { name: view, exact: true }).waitFor();
  return page;
}

async function download(page, name, filename) {
  const [file] = await Promise.all([page.waitForEvent("download"), button(page, name).press("Enter")]);
  assert.equal(file.suggestedFilename(), filename);
  return readFile(await file.path(), "utf8");
}

test("Markdown staff reports retain diagnostic evidence while the notice draft omits private details", async t => {
  const p = await sample(t, "Reports");
  await p.locator(".markdown-downloads > summary").press("Enter");
  assert.ok(await button(p, "Public notice.md").isDisabled());
  const report = await download(p, "Technical report.md", "in-keeping-technical-report.md");
  assert.match(report, /Technical report · Staff only/);
  assert.match(report, /Catalog records · 6/);
  assert.match(report, /Sample data · For practice only/);
  assert.match(report, /BIB-004102/);
  assert.match(report, /ACL-01/);
  assert.match(report, /proxy\.example\.org/);
  const notice = await download(p, "Notice draft.md", "sample-in-keeping-staff-notice-draft.md");
  assert.match(notice, /^# Library service update/);
  assert.match(notice, /sample/i);
  assert.match(notice, /Do not publish/);
  assert.doesNotMatch(notice, /BIB-|ACL-|SRV-|proxy\.example\.org|Mina Rao|Sample workspace/);
  assert.ok(await button(p, "Public notice.md").isDisabled());
});

test("all three incident templates are blank until staff choose a case", async t => {
  const p = await sample(t, "Reports");
  await p.locator(".other-exports > summary").click();
  const document = p.getByLabel("Operational document");
  for (const [kind, title, field] of [
    ["incident-ticket", "Incident ticket", "Service and impact"],
    ["vendor-escalation", "Vendor escalation", "Steps to reproduce"],
    ["postmortem", "Postmortem", "Follow-up actions"],
  ]) {
    await document.selectOption(kind);
    const incident = p.getByLabel("Incident for this document");
    assert.equal(await incident.inputValue(), "");
    assert.ok(await button(p, "Download draft").isDisabled());
    const text = await download(p, "Download blank template", "in-keeping-" + kind + "-template.md");
    assert.ok(text.startsWith("# " + title));
    assert.ok(text.includes("## " + field));
    assert.doesNotMatch(text, /BIB-|ACL-|SRV-|Sample workspace|example\.org/);
    await incident.selectOption("ACL-01");
    assert.equal(await button(p, "Download blank template").count(), 0);
    assert.ok(await button(p, "Download draft").isEnabled());
    await incident.selectOption("");
  }
});

test("both packet formats retain the active revision shown in Recent events", async t => {
  const p = await sample(t, "Reports");
  const integrity = p.locator(".storage-details");
  await integrity.locator(":scope > summary").click();
  const revision = await integrity.locator("dl > div").filter({ hasText: "Active revision" }).locator("code").innerText();
  assert.match(revision, /^REV-/);
  const recent = integrity.locator(".recent-events");
  await recent.locator(":scope > summary").press("Enter");
  const first = recent.locator("li details").first();
  const summary = first.locator("summary");
  assert.match(await summary.innerText(), /Initialize · accepted/);
  await summary.press("Enter");
  assert.ok((await first.locator("p").innerText()).includes(revision));
  const hash = await first.locator(":scope > code").innerText();
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(await summary.locator("code").innerText(), hash.slice(0, 10));

  await p.locator(".other-exports > summary").click();
  const packet = p.locator(".packet-download");
  await packet.locator(":scope > summary").click();
  const legacy = packet.getByRole("checkbox", { name: /earlier LACL JSON/ });
  assert.equal(await legacy.isChecked(), false);
  let catalog;
  for (const [suffix, schema] of [["in-keeping", "in-keeping/catalog-batch"], ["laclab", "library-access-continuity-lab"]]) {
    if (suffix === "laclab") await legacy.check();
    const data = JSON.parse(await download(p, "Download catalog packet", "sample-working-catalog-packet." + suffix + ".json"));
    assert.equal(data.schema, schema);
    assert.equal(data.kind, "catalog-batch");
    assert.equal(data.provenance.revision, revision);
    assert.equal(data.provenance.label, "Sample workspace");
    assert.ok(Number.isFinite(Date.parse(data.provenance.exportedAt)));
    assert.equal(data.records.length, 6);
    assert.ok(data.records.some(record => record.id === "BIB-004102" && record.suppressed));
    assert.equal(data.audit, undefined);
    assert.equal(data.incidents, undefined);
    if (catalog) assert.deepEqual(data.records, catalog);
    catalog = data.records;
  }
});

test("Records shows the normalization trace alongside the original fields and normalized output", async t => {
  const p = await sample(t, "Records");
  await p.locator(".record-row").filter({ hasText: "BIB-102884" }).click();
  await button(p, "Comparison").click();
  const trace = p.locator(".normalization-trace");
  await trace.locator("summary").press("Enter");
  assert.deepEqual(await trace.locator("dt").allTextContents(), ["336$b", "337$b", "338$b", "999$a"]);
  assert.deepEqual(await trace.locator("dd").allTextContents(), ["txt", "c", "cr", "VID"]);
  assert.match(await p.getByRole("region", { name: "Original input" }).innerText(), /Local format code/);
  assert.match(await p.getByRole("region", { name: "New output" }).innerText(), /Salt marsh restoration/);
});

test("Run checks covers the catalog while keeping the selected stage and queue intact", async t => {
  const p = await sample(t);
  await p.locator(".chain-disclosure > summary").press("Enter");
  const stage = p.locator("#node-auth");
  await stage.press("Enter");
  const selected = p.locator("#chain-results .plain-row");
  const before = await selected.allTextContents();
  assert.ok(before.length);
  const key = p.locator(".chain-key");
  await key.locator("summary").press("Enter");
  assert.deepEqual(await key.locator(".summary-line").first().locator("span").allTextContents(), [
    "6 catalog records", "8 service records", "0 archival units",
    "6 findings", "2 metadata errors", "6 open incidents",
  ]);
  const status = key.getByRole("status");
  assert.equal(await status.textContent(), "");
  await button(key, "Run checks").press("Enter");
  assert.match(await status.textContent(), /^Checked 6 catalog records at .+\. 6 findings\.$/);
  assert.equal(await stage.getAttribute("aria-pressed"), "true");
  assert.deepEqual(await selected.allTextContents(), before);
});
