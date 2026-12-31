import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { openNavigation, start } from "./fixture.mjs";

const button = (scope, name) => scope.getByRole("button", { name, exact: typeof name === "string" });
const click = (scope, name) => button(scope, name).click();

async function visit(p, view) {
  await openNavigation(p);
  await p.locator(".primary-nav button").filter({ hasText: view }).click();
  await p.getByRole("main", { name: view, exact: true }).waitFor();
}

// Deliberately exercise the workspace path too. A librarian who already
// imported a file can work with it without a saved copy or a signed proof.
async function admit(p) {
  const form = p.locator(".evidence-disposition");
  await form.getByLabel("Your decision").selectOption("admit-unverified");
  await form.getByLabel("File source").selectOption("direct-export");
  await form.getByLabel("Custody note").fill("Synthetic export for a local exchange check.");
  await form.getByLabel("Your role").fill("Cataloger");
  await form.getByLabel("Reason").fill("Compare the working formats.");
  await form.getByLabel("Policy or ticket").fill("LOCAL-41");
  await click(form, "Import as unverified");
  await p.locator(".notice-bar").getByText(/Added .* as unverified/).waitFor();
}

async function download(p, name, filename, sample = false) {
  const [file] = await Promise.all([p.waitForEvent("download"), click(p, name)]);
  assert.match(file.suggestedFilename(), filename);
  assert.equal(/sample/i.test(file.suggestedFilename()), sample, file.suggestedFilename());
  const text = await readFile(await file.path(), "utf8");
  assert.ok(text.trim());
  return text;
}

test("a single record and the entire unsaved catalog produce separate working files", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  await click(p, "Import");
  await p.getByLabel("Choose library data").setInputFiles({
    name: "harbor.csv", mimeType: "text/csv",
    buffer: Buffer.from("id,title,format\nCAT1,Light & water,Book\nCAT2,Estuary maps,Map\n"),
  });
  await click(p, "Continue");
  await admit(p);
  await visit(p, "Records");
  await p.locator(".record-row").filter({ hasText: "Light & water" }).click();
  await click(p, "Export");
  await p.getByLabel("Output format").selectOption("mods");
  await p.locator(".inspector .verified-actions > summary").click();
  assert.ok(await button(p, /^Download record CAT1 as MODS/).isDisabled());
  const single = await download(p, /^Download working copy/i, /working.*\.xml$/i);
  assert.match(single, /<recordIdentifier>CAT1<\/recordIdentifier>/);
  assert.match(single, /<title>Light &amp; water<\/title>/);
  assert.doesNotMatch(single, /CAT2|Estuary maps/);
  await p.getByLabel("Output format").selectOption("laclab-json");
  await p.locator(".format-preview summary").click();
  const preview = await p.locator(".format-preview pre").textContent();
  assert.equal(await download(p, /^Download working copy/i, /working.*\.json$/i), preview);

  await visit(p, "Reports");
  await p.locator(".other-exports > summary").click();
  await p.getByLabel("Catalog format").selectOption("laclab-json");
  await p.locator(".document-picker .verified-actions > summary").first().click();
  assert.ok(await button(p, /^Download catalog as/).isDisabled());
  const catalog = JSON.parse(await download(p, /^Download working copy/i, /working.*\.json$/i));
  assert.deepEqual(catalog.records.map(row => [row.id, row.title]), [
    ["CAT1", "Light & water"], ["CAT2", "Estuary maps"],
  ]);
  assert.match(await p.locator("#integrity-output-blocked").innerText(), /verified source|unverified/i);
  assert.ok(await button(p, /^Download public notice/).isDisabled());
  assert.match(await p.locator(".session-identity").innerText(), /This tab only/);
});

test("an unverified AtoM import can leave as a working archive with its reference intact", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  await visit(p, "Archives");
  await click(p, "Import archive…");
  await p.getByLabel("Choose archival data").setInputFiles({
    name: "plans.atom.csv", mimeType: "text/csv",
    buffer: Buffer.from("legacyId,identifier,title,levelOfDescription\nROW-1,MS208,Harbor plans,Collection\n"),
  });
  await admit(p);
  const panel = p.locator(".archive-exchange");
  await panel.locator(":scope > summary").click();
  await panel.locator(".verified-actions summary").click();
  await panel.getByLabel("Format").selectOption("schema-package");
  assert.ok(await button(panel, "Export").isDisabled());
  const archive = JSON.parse(await download(p, /^Download working copy/i, /working.*\.json$/i));
  assert.equal(archive.schema, "in-keeping/archive-schema");
  assert.equal(archive.records.length, 1);
  assert.equal(archive.records[0].values.title, "Harbor plans");
  assert.equal(archive.records[0].values.reference_code, "MS208");
  await panel.getByLabel("Format").selectOption("ead3");
  const ead = await download(p, /^Download working copy/i, /working.*\.xml$/i);
  assert.match(ead, /<ead\b/);
  assert.match(ead, /Harbor plans/);
  assert.match(ead, /MS208/);
});

test("register working copies include all registers and identify sample content", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  await click(p, "Explore sample data");
  await p.locator("#open-ACL-01").waitFor();
  await visit(p, "Services");
  await p.locator(".service-tools > details > summary").click();
  const register = JSON.parse(await download(p, /^Download JSON/i, /working.*\.json$/i, true));
  assert.equal(register.schema, "in-keeping/service-register");
  const csv = await download(p, /^Download CSV/i, /working.*\.csv$/i, true);
  assert.match(csv, /record_id,area,record_type,title/);
  assert.ok(register.records.some(row => row.title === "North Coast journals package"));
  assert.ok(register.records.some(row => row.title === "Nightly authority reconciliation"));
  for (const row of register.records) assert.ok(csv.includes(row.id), row.id);
});

test("staff can draft each operational document and a redacted sample notice without publishing", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  await click(p, "Explore sample data");
  await p.locator("#open-ACL-01").waitFor();
  await visit(p, "Reports");
  assert.ok(await button(p, /^Download public notice/).isDisabled());
  const notice = await download(p, /^Download notice draft/i, /draft.*\.html$/i, true);
  assert.match(notice, /draft/i);
  assert.match(notice, /sample/i);
  assert.doesNotMatch(notice, /ACL-01|BIB-00814|SRV-ER-001|Coastal adaptation|proxy\.example\.org/);
  await p.locator(".other-exports > summary").click();
  const picker = p.getByLabel("Operational document");
  const options = await picker.locator("option").evaluateAll(items => items.map(item => [item.value, item.label]));
  assert.equal(options.length, 9);
  for (const [value, label] of options) {
    await picker.selectOption(value);
    const bound = ["incident-ticket", "vendor-escalation", "postmortem"].includes(value);
    if (bound) {
      const incident = p.getByLabel("Incident for this document");
      if (!await incident.inputValue()) assert.ok(await button(p, /^Download draft/i).isDisabled());
      await incident.selectOption("ACL-01");
    }
    const draft = await download(p, /^Download draft/i, /draft.*\.md$/i, true);
    const plain = draft.replaceAll("\\", "");
    assert.ok(plain.includes("Document: " + label), label);
    assert.match(plain, /draft/i);
    if (bound) assert.match(plain, /ACL-01/);
  }
  assert.ok(await button(p, /^Download public notice/).isDisabled());
});
