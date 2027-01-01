// Start with a new profile for each role. Inside a document, every action goes
// through the keyboard. Locators may observe the page but never move focus.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { engine, origin, start } from "./fixture.mjs";

const tab = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
const button = (p, name) => p.getByRole("button", { name, exact: typeof name === "string" });
const field = (p, name) => p.getByRole("textbox", { name, exact: true });
const focused = (p, target) => target.and(p.locator(":focus"));

// Check the guidance associated with a control. Reading these references
// tests markup only, not what any particular screen reader will speak.
async function guidance(target, expected) {
  const words = await target.evaluate(el => (el.getAttribute("aria-describedby") || "")
    .split(/\s+/).map(id => el.ownerDocument.getElementById(id)?.textContent).join(" "));
  assert.match(words, expected);
}

async function headingFocus(p, selector) {
  const heading = p.locator(selector + ":focus");
  await heading.waitFor();
  assert.ok(await heading.evaluate(el => {
    const style = el.ownerDocument.defaultView.getComputedStyle(el);
    return style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
  }), "The keyboard destination needs a visible focus indicator at " + selector);
}

async function reach(p, target, backwards = false) {
  await target.waitFor();
  for (let stops = 0; stops < 35; stops++) {
    if (await focused(p, target).count()) return;
    await p.keyboard.press(backwards ? "Shift+" + tab : tab);
    // Do not let a target before the current pane pass by wrapping through
    // browser chrome. Nested date controls can own focus without :focus.
    const inPage = await p.locator("body").evaluate(body => body.ownerDocument.activeElement !== body);
    assert.ok(inPage, "Focus left the document before reaching " + target);
  }
  assert.fail("Could not reach " + target + " by keyboard. Last stop " + await p.locator(":focus").ariaSnapshot());
}

async function choose(p, name, backwards) {
  await reach(p, button(p, name), backwards);
  await p.keyboard.press("Space");
}

async function visit(p, view) {
  if (await button(p, "Show sidebar").isVisible()) await choose(p, "Show sidebar", true);
  const nav = p.getByRole("navigation", { name: "Workspace" });
  const inSidebar = await nav.locator("button:focus").count() > 0;
  if (inSidebar) await p.keyboard.press("Home");
  await reach(p, button(nav, new RegExp(view)), !inSidebar);
  await p.keyboard.press("Space");
  await p.getByRole("main", { name: view, exact: true }).waitFor();
}

async function openChain(p) {
  const chain = p.locator(".overview .chain-disclosure");
  assert.equal(await chain.getAttribute("open"), null);
  const summary = chain.locator(":scope > summary");
  await reach(p, summary);
  await p.keyboard.press("Space");
  await focused(p, summary).waitFor();
  await chain.locator("#node-source").waitFor();
}

async function skip(p, destination = "main content") {
  await p.keyboard.press(tab);
  await focused(p, p.getByRole("link", { name: "Skip to " + destination })).waitFor();
  await p.keyboard.press("Enter");
  await p.locator(destination === "main content" ? "main:focus" : "#attention-title:focus").waitFor();
}

async function practice(t, destination = "overview") {
  const p = await start(t);
  await skip(p);
  await focused(p, p.getByRole("main", { name: "Overview" })).waitFor();
  if (destination === "services") {
    await choose(p, "Services");
    await button(p, "Explore sample data").waitFor();
    await p.keyboard.press(tab);
    await focused(p, button(p, "Explore sample data")).waitFor();
  }
  await choose(p, "Explore sample data");
  await p.locator(".session-identity").getByText("Sample data", { exact: true }).waitFor();
  if (destination === "issues") {
    await skip(p, "open issues");
    await focused(p, p.getByRole("heading", { name: "Open issues", level: 1 })).waitFor();
    assert.equal(await p.getByRole("region", { name: "Open issues" }).count(), 1);
  }
  return p;
}

async function saveAndReopen(p, role) {
  const name = "Practice " + role;
  await choose(p, "Save workspace…", true);
  const sheet = p.getByRole("dialog", { name: "Save workspace" });
  const entry = field(sheet, "Workspace name");
  await reach(p, entry);
  await guidance(entry, /Save in this browser/);
  await p.keyboard.type(name);
  if (role === "reference") {
    const disclosure = sheet.locator(".save-notes summary");
    const backup = sheet.getByText(/Backup files are unencrypted/);
    assert.ok(!await backup.isVisible());
    await reach(p, disclosure);
    await p.keyboard.press("Space");
    await backup.waitFor();
    await p.keyboard.press("Space");
    await backup.waitFor({ state: "hidden" });
    assert.equal(await entry.inputValue(), name);
    await focused(p, disclosure).waitFor();
  }
  await choose(p, "Save in this browser", role === "reference");
  await sheet.waitFor({ state: "hidden" });
  await button(p, /Saved in this browser/).waitFor();
  assert.ok((await p.locator("#workspace-feedback").textContent()).includes(name));

  // End the first shift. Only the isolated browser profile survives.
  const context = p.context();
  await p.close();
  assert.equal(context.pages().length, 0);
  const next = await context.newPage();
  next.setDefaultTimeout(7000);
  await next.goto(origin);
  await button(next, "Saved workspaces").waitFor();
  await skip(next);
  await choose(next, "Saved workspaces");
  await choose(next, new RegExp("Open saved workspace " + name));
  await next.getByRole("dialog").waitFor({ state: "hidden" });
  await next.locator(".session-identity").getByText(name, { exact: false }).waitFor();
  return next;
}

async function download(p, name) {
  await reach(p, button(p, name));
  const [file] = await Promise.all([p.waitForEvent("download"), p.keyboard.press("Space")]);
  return readFile(await file.path(), "utf8");
}

async function staffFiles(p, section) {
  await visit(p, "Reports");
  assert.ok(await button(p, /Download public notice/).isDisabled());
  await guidance(button(p, /Download technical report/), /For staff only/);
  const html = await download(p, /Download technical report/);
  const report = await p.context().newPage();
  report.setDefaultTimeout(7000);
  // Keep the downloaded document offline. A synthetic HTTP address makes
  // Firefox request a favicon that the report's own CSP correctly denies.
  await report.setContent(html);
  const jump = report.getByRole("navigation", { name: "Staff handoff" }).getByRole("link", { name: section, exact: true });
  await reach(report, jump);
  const anchor = await jump.getAttribute("href");
  await report.keyboard.press("Enter");
  const heading = report.locator(anchor + ":focus");
  await heading.waitFor();
  const handoff = await report.locator("section").filter({ has: heading }).innerText();
  await report.close();

  await reach(p, p.getByText("Workspace backup", { exact: true }));
  await p.keyboard.press("Space");
  await guidance(button(p, /Download current session/), /unencrypted.*drafts/);
  const backup = JSON.parse(await download(p, /Download current session/));
  const workspace = backup.workspace;
  return { handoff, workspace, revision: workspace.revisions.find(r => r.id === workspace.activeRevisionId) };
}

test("keyboard only · reference handoff and return to Notes", async t => {
  const p = await practice(t, "issues");
  await choose(p, /Coastal adaptation and working harbors.*ACL-01/);
  await headingFocus(p, "#incident-detail-title");
  await guidance(p.locator("#incident-detail-title"), /ACL-01.*No live check/);
  assert.equal(await field(p, "Next action").inputValue(), "Review target host and vendor case");
  assert.equal(await field(p, "Owner role").inputValue(), "Systems administrator");
  assert.match(await p.locator(".incident-as-of").innerText(), /No live check/);
  await reach(p, field(p, "Next action"));
  await reach(p, field(p, "Owner role"));
  assert.equal(await field(p, "Add note").count(), 0, "reading the timeline opened the editor");
  await choose(p, "Evidence", true);
  assert.match(await p.locator(".inspector-content").innerText(), /Redirect host outside proxy rule/);
  await choose(p, /Notes \(0\)/);
  await choose(p, "Add note");
  await focused(p, field(p, "Add note")).waitFor();
  const note = "Reader lost access after signing in. Check proxy host with systems.";
  await p.keyboard.type(note);
  await choose(p, "Apply update");
  await focused(p, button(p, "Add note")).waitFor();
  await p.getByText(note, { exact: true }).waitFor();
  const next = await saveAndReopen(p, "reference");
  await visit(next, "Incidents");
  await choose(next, /Full text leaves.*ACL-01/);
  await headingFocus(next, "#incident-detail-title");
  await choose(next, /Notes \(1\)/);
  assert.match(await next.locator(".inspector-content").innerText(), /Reader lost access/);
  const { handoff, workspace } = await staffFiles(next, "Incidents");
  assert.ok(handoff.includes(note));
  assert.equal(workspace.incidents.find(i => i.id === "ACL-01").notes.at(-1), note);
});

test("keyboard only · cataloging correction preserves suppression", async t => {
  const p = await practice(t, "issues");
  await choose(p, /Suppressed record is public.*Tidal records/);
  assert.match(await p.locator(".case-kicker").innerText(), /BIB-004102.*Special Collections/);
  const problem = p.getByRole("group", { name: "Suppressed record is public" });
  await focused(p, problem).waitFor();
  await guidance(problem, /^error .*BIB-004102/);
  assert.ok(await problem.getByText("error", { exact: true }).isVisible());
  await choose(p, "Edit visibility");
  const visibility = p.getByRole("checkbox", { name: "Publicly visible" });
  await focused(p, visibility).waitFor();
  await guidance(visibility, /suppressed.*Publicly visible/);
  assert.ok(await visibility.isChecked());
  await p.keyboard.press("Space");
  assert.ok(!await visibility.isChecked());
  assert.ok(await p.getByRole("checkbox", { name: "Suppressed" }).isChecked());
  await choose(p, "Apply changes");
  await p.getByText("Duplicate stable identifier", { exact: true }).waitFor();
  assert.equal(await p.locator(".finding-item").count(), 3);
  const next = await saveAndReopen(p, "cataloging");
  await visit(next, "Records");
  await reach(next, next.getByRole("searchbox", { name: "Find a record" }));
  await next.keyboard.type("Tidal records");
  await choose(next, /Tidal records.*BIB-004102.*Special Collections/);
  await headingFocus(next, "#record-detail-title");
  assert.match(await next.locator(".inspector-content").innerText(), /Duplicate stable identifier/);
  const { handoff, revision } = await staffFiles(next, "Findings");
  assert.match(handoff, /Duplicate stable identifier/);
  assert.doesNotMatch(handoff, /Suppressed record is public/);
  const copy = revision.records.find(r => r.id === "BIB-004102");
  assert.ok(copy.suppressed && !copy.publicVisible);
  const annex = revision.records.find(r => r.id === "BIB-004103");
  assert.ok(!annex.suppressed && annex.publicVisible);
});

test("keyboard only · subscription renewal, draft and saved title", async t => {
  const p = await practice(t, "services");
  await choose(p, /North Coast journals package/);
  await headingFocus(p, "#service-entry-title");
  assert.equal(await p.getByLabel(/^Renewal date/).inputValue(), "2027-06-30");
  await choose(p, "Edit title");
  await focused(p, field(p, "Record title")).waitFor();
  await p.keyboard.type(" - renewal review");
  const title = "North Coast journals package - renewal review";
  assert.equal(await field(p, "Record title").inputValue(), title);
  await choose(p, /Unsaved draft/, true);
  await choose(p, "Return to edit");
  await focused(p, button(p, "Apply changes")).waitFor();
  await p.keyboard.press("Space");
  const next = await saveAndReopen(p, "subscriptions");
  await visit(next, "Services");
  await choose(next, new RegExp(title));
  assert.equal(await field(next, "Record title").inputValue(), title);
  const { handoff, revision } = await staffFiles(next, "Service register");
  assert.ok(handoff.includes(title) && handoff.includes("2027-06-30"));
  assert.equal(revision.serviceRecords.find(r => r.id === "SRV-ER-001").title, title);
});

test("keyboard only · archives keep the collection reference separate from the ID", async t => {
  const p = await practice(t);
  await visit(p, "Archives");
  await reach(p, field(p, "Name"));
  await guidance(field(p, "Name"), /reuse.*title and reference/);
  await p.keyboard.type("Harbor planning records");
  await p.keyboard.press(tab);
  assert.ok(await focused(p, p.getByRole("combobox", { name: "Starting fields" })).count());
  await p.keyboard.press(tab);
  assert.ok(await focused(p, button(p, "Create")).count());
  await p.keyboard.press("Space");
  await choose(p, "Add first record");
  await guidance(field(p, "Record ID"), /Assign ID.*Reference code/);
  await choose(p, "Assign ID");
  const id = field(p, "Record ID");
  await focused(p, id).waitFor();
  const assigned = await id.inputValue();
  assert.match(assigned, /^ARC-\S+$/);
  await reach(p, field(p, "Reference code"));
  await p.keyboard.type("MS 208");
  await reach(p, field(p, "Title"));
  await p.keyboard.type("Harbor plans");
  await choose(p, "Add record");
  await p.locator(".archive-unit.selected").waitFor();
  const next = await saveAndReopen(p, "archives");
  await visit(next, "Archives");
  await choose(next, /Harbor plans/);
  await headingFocus(next, "#archive-entry-title");
  assert.equal(await field(next, "Reference code").inputValue(), "MS 208");
  assert.equal(await field(next, "Title").inputValue(), "Harbor plans");
  const { handoff, revision } = await staffFiles(next, "Archive records");
  assert.ok(handoff.includes("MS 208") && handoff.includes("Harbor plans"));
  const record = revision.archiveUnits.find(unit => unit.id === assigned);
  assert.equal(record.values.reference_code, "MS 208");
  assert.equal(record.values.title, "Harbor plans");
});

test("keyboard only · systems handoff keeps the order of events", async t => {
  const p = await practice(t);
  await visit(p, "Services");
  await choose(p, /Nightly authority reconciliation/);
  await reach(p, field(p, "Mapping version"));
  await p.keyboard.press("ControlOrMeta+a");
  await p.keyboard.type("authority-map-4");
  assert.equal(await field(p, "Mapping version").inputValue(), "authority-map-4");
  await choose(p, "Apply changes");
  await button(p, "Save workspace…").waitFor();
  await visit(p, "Incidents");
  await choose(p, /Online book appears.*ACL-02/);
  await choose(p, "Link a change");
  await choose(p, /Link change Mapping version/);
  await p.locator("#link-stage:focus").waitFor();
  await guidance(p.locator("#link-stage"), /after the incident opened/);
  assert.equal(await p.locator("#link-stage").inputValue(), "normalize");
  assert.equal(await p.getByRole("combobox", { name: "Incident", exact: true }).inputValue(), "ACL-02");
  assert.match(await p.locator("#link-help").innerText(), /after the incident opened/);
  await reach(p, p.getByRole("checkbox", { name: /Include in the Technical report/ }));
  await p.keyboard.press("Space");
  await choose(p, "Add link");
  await choose(p, "Technical report");
  const revisionLink = button(p.locator(".report-timeline"), /Mapping version.*Normalize.*ACL-02/);
  await focused(p, revisionLink).waitFor();
  await guidance(revisionLink, /Recorded after the incident opened/);
  const next = await saveAndReopen(p, "systems");
  const { handoff, workspace } = await staffFiles(next, "Incidents and linked changes");
  assert.match(handoff, /06 Changes → Normalize → Discovery/);
  assert.match(handoff, /Recorded after the incident opened/);
  assert.match(handoff, /Mapping version/);
  assert.ok(workspace.changeLinks.some(l => l.report && l.incidentId === "ACL-02" && l.stage === "normalize"));
});

test("keyboard only · a fresh edit supersedes the last save and preserves the restored value", async t => {
  const p = await practice(t, "services");
  await choose(p, /North Coast journals package/);
  await choose(p, "Edit title");
  const input = field(p, "Record title");
  await focused(p, input).waitFor();
  await p.keyboard.type(" - review");
  await p.keyboard.press("Enter");
  await focused(p, input).waitFor();
  await p.keyboard.press("Control+Enter");
  await button(p, "Save workspace…").waitFor();
  const next = await saveAndReopen(p, "renewal desk");
  // An immediate jump after the chooser closes must work on the first try.
  await next.keyboard.press("Control+k");
  await focused(next, next.getByRole("combobox", { name: "Find" })).waitFor();
  await next.keyboard.type("North Coast");
  await next.getByRole("option", { selected: true, name: /journals package - review/ }).waitFor();
  await next.keyboard.press("Enter");
  await headingFocus(next, "#service-entry-title");
  await choose(next, "Edit title");
  const reopened = field(next, "Record title");
  await focused(next, reopened).waitFor();
  await next.keyboard.type("x");
  const feedback = next.locator("#workspace-feedback");
  await feedback.filter({ hasText: /Unsaved draft/ }).waitFor({ state: "attached" });
  assert.equal(await next.locator(".notice-bar").count(), 0);
  await next.keyboard.press("Escape");
  await focused(next, reopened).waitFor();
  assert.equal(await reopened.inputValue(), "North Coast journals package - review");
  assert.equal(await feedback.textContent(), "Saved in this browser");
  assert.equal(await next.locator(".notice-bar").count(), 0);
});

test("keyboard only · modified keys leave the chain, panes and sidebar undisturbed", async t => {
  const p = await practice(t);
  const press = key => p.keyboard.press(key);
  await choose(p, "Show sidebar", true);
  await openChain(p);
  const source = p.locator("#node-source");
  await reach(p, source);
  await press("Space");
  await press("Control+Alt+ArrowRight");
  await press("Control+Alt+Escape");
  assert.equal(await source.getAttribute("aria-pressed"), "true");
  await focused(p, source).waitFor();
  if (await p.locator('[aria-keyshortcuts="Meta+Alt+S"]').count()) {
    await press("Control+Alt+s");
    await button(p.getByRole("navigation", { name: "Workspace" }), /Services/).waitFor();
    await focused(p, source).waitFor();
  }
  await press("Escape");
  assert.equal(await source.getAttribute("aria-pressed"), "false");
  await visit(p, "Services");
  const row = button(p, /North Coast journals package/);
  await reach(p, row);
  await press("ArrowDown");
  await press("ArrowUp");
  await focused(p, row).waitFor();
  await press("Control+Alt+ArrowRight");
  await focused(p, row).waitFor();
  await press("Enter");
  const heading = p.locator("#service-entry-title");
  await focused(p, heading).waitFor();
  await guidance(heading, /Left Arrow/);
  await press("Control+Alt+ArrowLeft");
  await focused(p, heading).waitFor();
  await press("ArrowLeft");
  await focused(p, row).waitFor();
  const divider = p.getByRole("separator", { name: "Service list width" });
  await reach(p, divider);
  const width = await divider.getAttribute("aria-valuenow");
  await press("Control+Alt+ArrowRight");
  assert.equal(await divider.getAttribute("aria-valuenow"), width);
  await press("ArrowRight");
  assert.equal(Number(await divider.getAttribute("aria-valuenow")), Number(width) + 1);
});

async function returnToDraft(p, target) {
  await p.keyboard.press("Control+s");
  const sheet = p.getByRole("dialog", { name: "Finish your edit" });
  await sheet.waitFor();
  await choose(p, "Return to edit");
  await sheet.waitFor({ state: "hidden" });
  await focused(p, target).waitFor();
}

test("keyboard only · conflicting access settings lead back to the exact checkbox", async t => {
  const p = await practice(t, "issues");
  await choose(p, /Suppressed record is public.*Tidal records/);
  await choose(p, "Edit visibility");
  const visibility = p.getByRole("checkbox", { name: "Publicly visible" });
  await focused(p, visibility).waitFor();
  const request = p.getByRole("checkbox", { name: "Requestable" });
  await reach(p, request, true);
  const original = await request.isChecked();
  await p.keyboard.press("Space");
  await returnToDraft(p, visibility);
  await guidance(visibility, /suppressed/);
  assert.equal(await request.isChecked(), !original);
  await reach(p, request, true);
  await p.keyboard.press("Control+Enter");
  await focused(p, visibility).waitFor();
  assert.ok(await visibility.isChecked());
  assert.ok(await p.getByRole("checkbox", { name: "Suppressed" }).isChecked());
  assert.ok(await button(p, "Apply changes").isDisabled());
});

test("keyboard only · a mistyped archive ID and a missing field each get a way back", async t => {
  const p = await practice(t);
  await visit(p, "Archives");
  await reach(p, field(p, "Name"));
  await p.keyboard.type("Town maps");
  await choose(p, "Create");
  await choose(p, "Add first record");
  const id = field(p, "Record ID");
  await focused(p, id).waitFor();
  await p.keyboard.type("MS 208");
  await reach(p, field(p, "Reference code"));
  await p.keyboard.type("MS 208");
  await returnToDraft(p, id);
  await guidance(id, /without spaces/);
  await p.keyboard.press("ControlOrMeta+a");
  await p.keyboard.type("ARC-208");
  await returnToDraft(p, field(p, "Title"));
  assert.equal(await field(p, "Reference code").inputValue(), "MS 208");
  await p.keyboard.type("Waterfront map");
  await returnToDraft(p, button(p, "Add record"));
  assert.equal(await id.inputValue(), "ARC-208");
  assert.equal(await p.locator(".archive-unit.selected").count(), 0);
});

test("keyboard only · repeated mapping changes remain distinguishable on one incident", async t => {
  const p = await practice(t, "services");
  await choose(p, /Nightly authority reconciliation/);
  const mapping = field(p, "Mapping version");
  await reach(p, mapping);
  for (const version of ["authority-map-4", "authority-map-5"]) {
    await p.keyboard.press("ControlOrMeta+a");
    await p.keyboard.type(version);
    await p.keyboard.press("Control+Enter");
    await button(p, "Save workspace…").waitFor();
    await focused(p, mapping).waitFor();
    assert.equal(await mapping.inputValue(), version);
  }

  await visit(p, "Incidents");
  await choose(p, /Online book appears.*ACL-02/);
  await choose(p, "Link a change");
  const revisions = button(p, /Link change Mapping version/);
  const newest = await revisions.first().getAttribute("id");
  for (const index of [0, 1]) {
    const command = revisions.nth(index);
    await reach(p, command);
    await p.keyboard.press("Space");
    await p.locator("#link-stage:focus").waitFor();
    assert.equal(await p.locator("#link-stage").inputValue(), "normalize");
    await reach(p, p.getByRole("checkbox", { name: /Include in the Technical report/ }));
    await p.keyboard.press("Space");
    await choose(p, "Add link");
    await focused(p, command).waitFor();
  }
  // The history is newest first. Return via the older link in the second row.
  await reach(p, button(p.locator(".change-link"), /^ACL-02/).nth(1));
  await p.keyboard.press("Space");
  await headingFocus(p, "#incident-detail-title");
  // A pair of edits may have the very same name, stage and displayed second.
  const trail = p.locator(".incident-trail");
  const first = button(trail, /Mapping version.*Normalize.*Change 1 of 2/);
  const second = button(trail, /Mapping version.*Normalize.*Change 2 of 2/);
  const rows = trail.locator(".change-timeline li").filter({ has: button(p, /Mapping version/) });
  for (const index of [0, 1]) {
    const change = index ? second : first;
    await reach(p, change);
    assert.equal(await change.getAttribute("aria-pressed"), String(index === 0));
    const timeId = await rows.nth(index).locator("time").getAttribute("id");
    assert.ok(timeId && (await change.getAttribute("aria-describedby")).split(/\s+/).includes(timeId));
    await guidance(change, /after the incident opened.*06 Changes.*Normalize.*Discovery/is);
  }
  await p.keyboard.press("Space");
  await focused(p, second).waitFor();
  assert.equal(await second.getAttribute("aria-pressed"), "true");
  assert.equal(await first.getAttribute("aria-pressed"), "false");
  await choose(p, "View in Reports");
  await focused(p, button(p, /Mapping version.*ACL-02.*Change 2 of 2/)).waitFor();
  await p.keyboard.press("Enter");
  await p.locator(".revision-list article:focus").waitFor();
  assert.equal(await p.locator(".revision-list article:focus").getAttribute("id"), newest.replace(/^link-/, "revision-"));
});

test("keyboard only · double-size text leaves the chain, save sheet and incident list readable", async t => {
  const p = await start(t, { doubleText: true, reducedMotion: "reduce", viewport: { width: 320, height: 640 } });
  assert.equal(await p.locator("body").evaluate(el => el.ownerDocument.defaultView.getComputedStyle(el).fontSize), "32px");
  async function checkFit() {
    const targets = p.locator(".app-header, .window-name, .first-reading, main, .chain-node, .queue-switch, .record-row, .record-row > span, .reading-sheet[open], .sheet-lead");
    const clipped = await targets.evaluateAll(elements => elements
      .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
      .map(el => el.id || el.className));
    assert.deepEqual(clipped, []);
  }
  await skip(p);
  await checkFit();
  await choose(p, "Explore sample data");
  await openChain(p);
  await reach(p, p.locator("#node-source"));
  await p.keyboard.press("End");
  await focused(p, p.locator("#node-fulfillment")).waitFor();
  await checkFit();
  await p.keyboard.press("Control+s");
  const sheet = p.getByRole("dialog", { name: "Save workspace" });
  await reach(p, field(sheet, "Workspace name"));
  await checkFit();
  await p.keyboard.press("Escape");
  await sheet.waitFor({ state: "hidden" });
  for (const width of [720, 1080, 1360]) {
    await p.setViewportSize({ width, height: 820 });
    if (width === 1080) await choose(p, "Show sidebar", true);
    await p.getByRole("button", { name: width < 1080 ? "Workspace menu" : "Hide sidebar" }).waitFor();
    await checkFit();
  }
  await visit(p, "Incidents");
  await p.setViewportSize({ width: 1080, height: 820 });
  await reach(p, button(p, /Full text leaves.*ACL-01/));
  await checkFit();
});
