/* global window, document */
import test from "node:test";
import assert from "node:assert/strict";
import { startRoomServer } from "../../scripts/room-server.mjs";
import { start, openNavigation, engine } from "./fixture.mjs";
import { updateConfig, activeRevision } from "../../app/lab-core.ts";
import { makeWorkspaceBackup } from "../../app/workspace-backups.ts";

const click = (page, name) => page.getByRole("button", { name, exact: true }).click();
const team = page => page.locator(".team-toggle").click();
const close = page => click(page.locator(".team-sheet"), "Close");
async function consent(p, role = "Systems") {
  await p.getByLabel("Your role", { exact: true }).fill(role);
  await p.getByLabel("Policy or ticket", { exact: true }).fill("Shift handoff 19");
  await p.getByLabel(/Share saved changes/).check();
}
async function hostDesk(t, options) {
  const p = await start(t, { reducedMotion: "reduce", ...options });
  await click(p, "Import");
  await click(p, "Sample data");
  await p.locator("#open-ACL-01").waitFor();
  await p.locator(".save-status").click();
  await p.getByLabel("Workspace name").fill("North desk");
  await click(p, "Save in this browser");
  await p.locator(".save-status").filter({ hasText: "Saved in this browser" }).waitFor();
  await team(p);
  await consent(p);
  return p;
}
async function member(page) {
  await openNavigation(page);
  await page.locator(".primary-nav button").nth(5).click();
  return page.getByRole("textbox", { name: "Member code", exact: true });
}
async function saveEdit(page, code) {
  await (await member(page)).fill(code);
  await click(page, "Apply changes");
  await page.locator(".notice-bar").getByRole("button", { name: "Save changes…" }).click();
  await click(page, "Save changes");
  await page.locator(".save-status").filter({ hasText: "Saved in this browser" }).waitFor();
}

test("a real room saves to a second browser, sends back a saved change and clears the connection", async t => {
  const server = await startRoomServer();
  t.after(() => server.close());
  const roomOrigin = server.origin;
  const host = await hostDesk(t, { roomOrigin });
  const guest = await start(t, { reducedMotion: "reduce", roomOrigin });
  await click(host, "Create invitation");
  const link = await host.getByLabel("Private invitation").inputValue();
  await guest.goto(link);
  // Opening the invitation in an existing document must not require a reload.
  await guest.locator(".team-sheet[open]").waitFor();
  assert.ok(!guest.url().includes("#room="));
  await consent(guest, "Preservation");
  await click(guest, "Prepare reply");
  await host.getByLabel("Guest reply").fill(await guest.getByLabel("Your reply").inputValue());
  await click(host, "Connect guest");
  await click(guest, "Save as new unverified workspace");
  await guest.getByText(/Team update saved as unverified/).waitFor();
  await close(guest);
  const second = await start(t, { reducedMotion: "reduce", roomOrigin });
  await click(host, "Invite another guest");
  const invitation = await host.getByLabel("Private invitation").inputValue();
  await team(second);
  await consent(second, "Cataloging");
  await second.getByText("Join with an invitation").click();
  await second.getByLabel("Invitation link").fill(invitation);
  await click(second, "Prepare reply");
  await host.getByLabel("Guest reply").fill(await second.getByLabel("Your reply").inputValue());
  await click(host, "Connect guest");
  await click(second, "Save as new unverified workspace");
  await second.getByText(/Team update saved as unverified/).waitFor();
  // Roles appear before anyone edits, including between guests who have
  // no direct link to each other. The toolbar summary survives dismissal.
  await team(guest);
  for (const [desk, ownRole] of [[host, "Systems"], [guest, "Preservation"], [second, "Cataloging"]]) {
    const panel = desk.getByRole("region", { name: "Connected roles" });
    await panel.getByText("Cataloging", { exact: true }).waitFor();
    assert.deepEqual(await panel.locator("bdi").allTextContents(), ["Systems", "Preservation", "Cataloging"]);
    assert.equal(await panel.getByRole("listitem").filter({ hasText: "You" }).locator("bdi").textContent(), ownRole);
    await close(desk);
    assert.match(await desk.locator(".team-toggle").getAttribute("title"), /Preservation.*Cataloging/);
  }
  await saveEdit(guest, "GUEST42");
  try {
    await host.getByText(/Saved an unverified team update/).first().waitFor();
  } catch (error) {
    for (const desk of [host, guest, second]) t.diagnostic(JSON.stringify(await desk.locator(".team-toggle, .team-sheet [role=alert], .team-sheet [role=status], .save-status, #workspace-feedback").allTextContents()));
    throw error;
  }
  assert.equal(await (await member(host)).inputValue(), "GUEST42");
  const mirrored = await member(second);
  await second.waitForFunction(() => Array.from(document.querySelectorAll("input")).some(el => el.value === "GUEST42"));
  assert.equal(await mirrored.inputValue(), "GUEST42");
  await team(second);
  await click(second, "Leave room");
  await second.locator('.peer-room [role="status"]:focus').filter({ hasText: "Room closed" }).waitFor();
  await team(host);
  await host.getByRole("region", { name: "Connected roles" }).getByText("Cataloging").waitFor({ state: "detached" });
  await guest.waitForFunction(() => !document.querySelector(".team-toggle").title.includes("Cataloging"));
  assert.match(await guest.locator(".team-toggle").getAttribute("title"), /Preservation/);
  await click(host, "Close room");
  await host.locator('.peer-room [role="status"]:focus').filter({ hasText: "Room closed" }).waitFor();
  await host.getByText("No one connected").waitFor();
  await host.locator(".team-toggle[title]").waitFor({ state: "detached" });
  await guest.locator(".team-toggle[title]").waitFor({ state: "detached" });
  await guest.reload();
  await click(guest, "Saved workspaces");
  await guest.getByText("North desk").first().waitFor();
});

test("file sync with a real origin-private handle preserves offline edits, detects conflicts and refuses corrupt data", { skip: engine !== "chromium" }, async t => {
  const p = await hostDesk(t);
  await p.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    window.testFile = await root.getFileHandle("team.inkeeping.json", { create: true });
    window.showSaveFilePicker = async () => window.testFile;
  });
  await click(p, "Link shared folder file");
  await p.getByText(/Linked to/).waitFor();
  const source = JSON.parse(await p.evaluate(async () => (await window.testFile.getFile()).text())).workspace;
  const recent = p.getByRole("region", { name: "Recent file roles" });
  await recent.getByText("Systems", { exact: true }).waitFor();
  await click(p, "Disconnect file");
  await consent(p, "Access services");
  await click(p, "Reconnect file");
  await recent.getByText("Access services", { exact: true }).waitFor();
  const enrolled = JSON.parse(await p.evaluate(async () => (await window.testFile.getFile()).text()));
  assert.deepEqual(enrolled.sharedFile.roles, ["Access services", "Systems"]);
  assert.deepEqual(enrolled.workspace, source);
  assert.deepEqual(await recent.locator("bdi").allTextContents(), ["Access services", "Systems"]);
  const remote = await updateConfig(source, { ...activeRevision(source).config, memberCode: "REMOTE" });
  const write = data => p.evaluate(async text => {
    const stream = await window.testFile.createWritable();
    await stream.write(text);
    await stream.close();
  }, data);
  await click(p, "Disconnect file");
  await close(p);
  await saveEdit(p, "LOCAL");
  await write(await makeWorkspaceBackup(remote));
  await team(p);
  await p.getByLabel(/Share saved changes/).check();
  await click(p, "Reconnect file");
  await p.getByText("Resolve conflicting edits").waitFor();
  assert.ok(await p.getByText("LOCAL", { exact: true }).isVisible());
  assert.ok(await p.getByText("REMOTE", { exact: true }).isVisible());
  // The pending file stays available after a provider replaces the path.
  await write('{"version":0}');
  await p.reload();
  await click(p, "Saved workspaces");
  await p.getByRole("button", { name: /Open saved workspace North desk/ }).click();
  await team(p);
  await consent(p);
  await click(p, "Reconnect file");
  await p.getByText("Resolve conflicting edits").waitFor();
  assert.ok(await p.getByText("REMOTE", { exact: true }).isVisible());
  await p.getByLabel(/Shared version/).check();
  await click(p, "Save reconciled revision");
  await p.getByText(/Team update saved as unverified|Both copies agree/).waitFor();
  await click(p, "Check now");
  await p.locator(".team-sheet [role=alert]").waitFor();
  assert.equal(await p.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle("team.inkeeping.json");
    return (await handle.getFile()).text();
  }), '{"version":0}');
  await close(p);
  assert.equal(await (await member(p)).inputValue(), "REMOTE");
});

test("one linked tab per saved desk and no automatic writer takeover", { skip: engine !== "chromium" }, async t => {
  const first = await hostDesk(t);
  await first.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const file = await root.getFileHandle("two-tabs.inkeeping.json", { create: true });
    window.showSaveFilePicker = async () => file;
  });
  await click(first, "Link shared folder file");
  await first.getByText(/Linked to/).waitFor();
  const second = await first.context().newPage();
  second.setDefaultTimeout(7000);
  await second.goto(first.url());
  await click(second, "Saved workspaces");
  await second.getByRole("button", { name: /Open saved workspace North desk/ }).click();
  await team(second);
  await consent(second, "Data Services");
  await click(second, "Reconnect file");
  await second.getByText(/Another tab is sharing this workspace/).waitFor();
  assert.equal(await second.getByRole("button", { name: "Disconnect file" }).count(), 0);
  await click(first, "Disconnect file");
  await second.getByText(/Another tab is sharing this workspace/).waitFor();
  await click(second, "Reconnect file");
  await second.getByRole("region", { name: "Recent file roles" }).getByText("Data Services").waitFor();
  await click(second, "Disconnect file");
});
