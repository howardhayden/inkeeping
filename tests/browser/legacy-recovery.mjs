/* global indexedDB, document */
import assert from "node:assert/strict";
import test from "node:test";
import { start } from "./fixture.mjs";
import { legacy } from "../fixtures/old-workspace.mjs";

const button = (page, name) => page.getByRole("button", { name, exact: true });

// Read and write only the disposable browser context created by start().
async function slot(page, key, value) {
  return page.evaluate(({ key, value }) => new Promise((resolve, reject) => {
    const request = indexedDB.open("library-access-continuity-lab");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("workspaces", value ? "readwrite" : "readonly");
      const store = tx.objectStore("workspaces");
      const operation = value ? store.put(value, key) : store.get(key);
      tx.oncomplete = () => { db.close(); resolve(operation.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), { key, value });
}

async function decide(page, label, accept) {
  const handled = new Promise((resolve, reject) => {
    page.once("dialog", dialog => {
      (accept ? dialog.accept() : dialog.dismiss()).then(resolve, reject);
    });
  });
  await Promise.all([handled, button(page, label).press("Enter")]);
}

async function loadEarlier(page, original) {
  await slot(page, "A", original);
  await page.reload();
  await button(page, "Review earlier slots").press("Enter");
  await button(page, "Review slot A").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), "workspace-backup-heading");
  assert.equal(await page.locator(".backup-review").count(), 0);
}

test("an earlier slot opens only by deliberate unverified admission and stays intact", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  const original = await legacy({ archived: true });
  await loadEarlier(p, original);
  await button(p, "Review slot A").press("Enter");
  const form = p.locator(".backup-review .evidence-disposition");
  await form.getByLabel("Your decision").selectOption("admit-unverified");
  await form.getByLabel("File source").selectOption("other");
  await form.getByLabel("Custody note").fill("Earlier browser slot from a practice session.");
  await form.getByLabel("Your role").fill("Systems librarian");
  await form.getByLabel("Reason").fill("Review an old catalog.");
  await form.getByLabel("Policy or ticket").fill("LOCAL-221");
  await decide(p, "Open backup…", false);
  assert.equal(await form.getByLabel("Policy or ticket").inputValue(), "LOCAL-221");
  await decide(p, "Open backup…", true);
  await p.locator(".notice-bar").filter({ hasText: /Opened “Reading room” as an unverified backup/ }).waitFor();
  assert.deepEqual(await slot(p, "A"), original);
});

test("slot deletion is cancellable and affects only the named slot", async t => {
  const p = await start(t, { reducedMotion: "reduce" });
  const original = await legacy();
  await slot(p, "B", original);
  await loadEarlier(p, original);
  await p.getByText("Manage earlier slots", { exact: true }).press("Enter");
  await decide(p, "Delete slot A", false);
  await p.locator(".local-workspace-manager[aria-busy=false]").waitFor();
  assert.deepEqual(await slot(p, "A"), original);
  await decide(p, "Delete slot A", true);
  await p.locator(".notice-bar").filter({ hasText: "Deleted earlier slot A" }).waitFor();
  assert.equal(await slot(p, "A"), undefined);
  assert.deepEqual(await slot(p, "B"), original);
  assert.equal(await p.evaluate(() => document.activeElement.id), "workspace-backup-heading");
  assert.ok(await button(p, "Review slot B").isEnabled());
});
