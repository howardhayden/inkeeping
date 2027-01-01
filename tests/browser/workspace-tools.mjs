/* global document, window, indexedDB */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { openNavigation, start } from "./fixture.mjs";

const button = (scope, name) => scope.getByRole("button", { name, exact: typeof name === "string" });
const click = (scope, name) => button(scope, name).click();
const team = page => page.locator(".team-sheet[open]");
const clockStart = Date.parse("2030-07-01T10:00:00.000Z");
const week = 7 * 86_400_000;

async function completeEvidence(page) {
  const admission = page.locator(".evidence-disposition");
  await admission.getByLabel("Your decision").selectOption("admit-unverified");
  await admission.getByLabel("File source").selectOption("direct-export");
  await admission.getByLabel("Custody note").fill("PRIVATE-CUSTODY");
  await admission.getByLabel("Your role").fill("PRIVATE-ROLE");
  await admission.getByLabel("Reason").fill("PRIVATE-REASON");
  await admission.getByLabel("Policy or ticket").fill("PRIVATE-TICKET");
  return admission;
}

async function openTools(page, tab) {
  await click(page, /^Team, hold and feedback/);
  await click(team(page), tab);
}

async function moveClock(page, at) {
  await page.clock.setFixedTime(new Date(at));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
}

async function savedItems(page, store = "workspace-manifests") {
  return page.evaluate(name => new Promise((resolve, reject) => {
    const request = indexedDB.open("library-access-continuity-lab");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const items = db.transaction(name).objectStore(name).getAll();
      items.onerror = () => reject(items.error);
      items.onsuccess = () => { db.close(); resolve(items.result); };
    };
  }), store);
}

async function sample(page) {
  await click(page, "Explore sample data");
  await page.locator("#open-ACL-01").waitFor();
}

async function saveSample(page) {
  await sample(page);
  await page.locator(".save-status").click();
  await page.getByLabel("Workspace name", { exact: true }).fill("Evening shift");
  await click(page, "Save in this browser");
  await page.locator(".notice-bar").getByText(/Created and saved/).waitFor();
}

async function applyHold(page, tier) {
  await openTools(page, "Hold");
  await team(page).getByLabel("Workspace hold").selectOption(tier);
  await click(team(page), "Apply hold");
  await page.locator(".team-toggle small").waitFor();
}

test("timed hold locks the saved workspace at its deadline and survives archive, renewal, reopen and purge", async t => {
  const page = await start(t, { reducedMotion: "reduce" });
  await moveClock(page, clockStart);
  await saveSample(page);
  await applyHold(page, "7d");
  await team(page).getByText("Hold updated.").waitFor();
  assert.match(await page.locator(".team-toggle").innerText(), /7d 0h left/);
  await click(team(page), "Close");
  const [saved] = await savedItems(page);
  assert.equal(saved.expiresAt, clockStart + week);
  assert.equal(saved.holdTier, "7d");
  await moveClock(page, clockStart + 10 * 3_600_000);
  await page.locator(".team-toggle small").filter({ hasText: "6d 14h left" }).waitFor();
  await moveClock(page, saved.expiresAt);
  const locked = page.getByRole("dialog", { name: "Workspace hold expired" });
  await locked.waitFor();
  await page.keyboard.press("Escape");
  assert.ok(await locked.isVisible());
  assert.equal(await button(locked, "Close").count(), 0);
  assert.equal(await button(locked, "Team").count(), 0);

  const [download] = await Promise.all([page.waitForEvent("download"), click(locked, "Export archive copy")]);
  const archive = JSON.parse(await readFile(await download.path(), "utf8"));
  assert.equal(archive.expiresAt, saved.expiresAt);
  assert.equal(archive.workspace.expiresAt, saved.expiresAt);
  assert.equal(archive.holdTier, "7d");
  assert.equal(archive.workspace.name, "Evening shift");
  await click(locked, "Extend hold");
  await locked.waitFor({ state: "hidden" });
  const [renewed] = await savedItems(page);
  assert.equal(renewed.expiresAt, saved.expiresAt + week);
  assert.notEqual(renewed.token, saved.token);

  await moveClock(page, renewed.expiresAt);
  await locked.waitFor();
  await click(locked, "Close and keep locked");
  await locked.waitFor({ state: "hidden" });
  assert.deepEqual(await savedItems(page), [renewed]);
  await page.reload();
  await click(page, "Saved workspaces");
  const open = button(page, /^Open saved workspace Evening shift/);
  assert.match(await open.innerText(), /Expired/);
  await open.click();
  await locked.waitFor();
  page.once("dialog", dialog => dialog.dismiss());
  await click(locked, "Purge now");
  assert.ok(await locked.isVisible());
  assert.deepEqual(await savedItems(page), [renewed]);
  page.once("dialog", dialog => dialog.accept());
  await click(locked, "Purge now");
  await locked.waitFor({ state: "hidden" });
  assert.deepEqual(await savedItems(page), []);
  assert.deepEqual(await savedItems(page, "workspace-generations"), []);
  await page.reload();
  await button(page, "Explore sample data").waitFor();
  assert.equal(await button(page, "Saved workspaces").count(), 0);
});

test("session-only copies cannot sync or persist and leave any earlier named generation intact", async t => {
  const page = await start(t, { reducedMotion: "reduce", viewport: { width: 390, height: 760 } });
  await saveSample(page);
  const [before] = await savedItems(page);
  page.once("dialog", dialog => dialog.accept());
  await applyHold(page, "session");
  await team(page).waitFor({ state: "hidden" });
  assert.match(await page.locator(".team-toggle").textContent(), /Session only/);
  await page.locator(".save-status").click();
  await page.locator(".notice-bar").getByText(/Session only/).waitFor();
  assert.equal(await page.getByRole("dialog").count(), 0);
  await page.locator(".team-toggle").click();
  await team(page).getByText(/Session-only work stays/).waitFor();
  assert.equal(await button(team(page), /Link shared/).count(), 0);
  assert.deepEqual(await savedItems(page), [before]);
  await click(team(page), "Close");
  await page.reload();
  await click(page, "Saved workspaces");
  await click(page, /^Open saved workspace Evening shift/);
  await page.locator("#open-ACL-01").waitFor();
  assert.doesNotMatch(await page.locator(".team-toggle").textContent(), /Session only/);
  assert.deepEqual(await savedItems(page), [before]);
});

test("feedback previews only aggregate metrics and respects opt-out even when clipboard access is blocked", async t => {
  // The fixture blocks all network requests except local assets. Capture
  // outbound intent without opening an issue or launching an email client.
  const page = await start(t, { reducedMotion: "reduce" });
  await click(page, "Import");
  await page.getByLabel("Choose library data").setInputFiles({
    name: "PRIVATE-FILE.csv", mimeType: "text/csv",
    buffer: Buffer.from("id,title,format\nPRIVATE-ID,PRIVATE-TITLE,Book\n"),
  });
  await click(page, "Continue");
  const admission = await completeEvidence(page);
  await click(admission, "Import as unverified");
  await page.locator(".notice-bar").getByText(/Added .* as unverified/).waitFor();
  await page.evaluate(() => {
    window.open = url => { window.capturedDraft = url; return null; };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: { writeText: async () => { throw new Error("Access denied"); } },
    });
  });
  await openTools(page, "Send feedback");
  const form = team(page).locator(".feedback-form");
  const issue = button(form, "Open pre-filled GitHub issue");
  assert.ok(await issue.isDisabled());
  assert.ok(await button(form, "Open in email client").isDisabled());
  const preview = form.getByLabel("Diagnostics preview");
  const diagnostics = await preview.innerText();
  assert.doesNotMatch(diagnostics, /PRIVATE-|Mozilla|https?:\/\//);
  const data = JSON.parse(diagnostics);
  assert.deepEqual(Object.keys(data).sort(),
    ["activeTier", "appVersion", "browserEngine", "holdTier", "lastFormat", "lastParseCount", "lastParseMs", "recordCount", "view"]);
  assert.equal(data.recordCount, 1);
  assert.equal(data.activeTier, "Local");
  assert.equal(data.lastParseCount, 1);
  assert.equal(data.lastFormat, "csv");
  assert.equal(typeof data.lastParseMs, "number");
  assert.equal(data.holdTier, "none");
  await form.getByLabel("Role (required)").selectOption("Cataloging");
  await form.getByLabel("Note", { exact: true }).fill("Steps & timing + role?");
  assert.ok(await issue.isEnabled());
  assert.ok(await button(form, "Open in email client").isEnabled());
  await issue.click();
  const url = new URL(await page.evaluate(() => window.capturedDraft));
  assert.equal(url.origin + url.pathname, "https://github.com/howardhayden/inkeeping/issues/new");
  const body = url.searchParams.get("body");
  assert.ok(body.includes(diagnostics));
  assert.ok(body.includes("Steps & timing + role?"));
  assert.doesNotMatch(body, /PRIVATE-|Institution —|Name —/);
  await click(form, "Copy diagnostic bundle");
  assert.equal(await form.getByLabel("Draft", { exact: true }).inputValue(), body);

  await form.getByLabel("Include diagnostics").uncheck();
  assert.equal(await preview.count(), 0);
  await form.getByLabel("Name (optional)").fill("A. Reader");
  await form.getByLabel("Institution (optional)").fill("Example desk");
  await issue.click();
  const optedOut = new URL(await page.evaluate(() => window.capturedDraft)).searchParams.get("body");
  assert.ok(optedOut.includes("A. Reader") && optedOut.includes("Example desk"));
  assert.doesNotMatch(optedOut, /Diagnostics|recordCount|lastParse|PRIVATE-/);
  await click(form, "Copy feedback");
  assert.equal(await form.getByLabel("Draft", { exact: true }).inputValue(), optedOut);
  await page.setViewportSize({ width: 320, height: 640 });
  assert.ok(await form.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
});

test("opening an expired archive requires explicit renewal as well as evidence admission", async t => {
  const page = await start(t, { reducedMotion: "reduce" });
  await moveClock(page, clockStart);
  await sample(page);
  await applyHold(page, "30d");
  await team(page).getByText("Hold updated.").waitFor();
  const [download] = await Promise.all([page.waitForEvent("download"), click(team(page), "Export archive copy")]);
  const buffer = await readFile(await download.path());
  const expired = JSON.parse(buffer);
  await page.reload();
  await moveClock(page, expired.expiresAt);
  await openNavigation(page);
  await page.locator(".primary-nav button").nth(6).click();
  await page.locator("#workspace-backup-heading").click();
  await page.getByLabel("Review backup").setInputFiles({
    name: "expired.inkeeping.json", mimeType: "application/json", buffer,
  });
  await page.locator(".backup-review").getByText(/hold expired/).waitFor();
  const admission = await completeEvidence(page);
  const cancel = page.waitForEvent("dialog").then(async prompt => {
    const text = prompt.message();
    await prompt.dismiss();
    return text;
  });
  await click(admission, "Open backup…");
  assert.match(await cancel, /hold expired.*Renew/i);
  assert.equal(await admission.getByLabel("Policy or ticket").inputValue(), "PRIVATE-TICKET");
  assert.equal(await page.locator(".team-toggle small").count(), 0);
  const messages = [];
  const confirm = async prompt => {
    messages.push(prompt.message());
    await prompt.accept();
  };
  page.on("dialog", confirm);
  await click(admission, "Open backup…");
  await page.locator(".notice-bar").getByText(/as an unverified backup/).waitFor();
  page.off("dialog", confirm);
  assert.equal(messages.length, 2);
  assert.match(messages[0], /hold expired.*Renew/i);
  assert.match(messages[1], /unverified copy/);
  assert.match(await page.locator(".team-toggle small").innerText(), /30d 0h left/);
  await openTools(page, "Hold");
  const [renewal] = await Promise.all([page.waitForEvent("download"), click(team(page), "Export archive copy")]);
  const copy = JSON.parse(await readFile(await renewal.path(), "utf8"));
  assert.equal(copy.expiresAt, expired.expiresAt + 30 * 86_400_000);
  assert.equal(copy.workspace.evidenceApplications.at(-1).reason, "workspace-backup-opened");
  assert.equal(copy.workspace.audit.at(-1).previousHash, expired.workspace.audit.at(-1).hash);
  assert.deepEqual(await savedItems(page), []);
});
