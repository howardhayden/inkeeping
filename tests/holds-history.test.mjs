import assert from "node:assert/strict";
import test from "node:test";
import "fake-indexeddb/auto";
import {
  activeRevision, createBlankWorkspace, createFixtureWorkspace, forkWorkspace, incidentNoteIds,
  isHoldExpired, MAX_AUDIT_EVENTS, recordWorkspaceAction, removeServiceRecord, setWorkspaceHold, updateCatalogRecord,
  updateConfig, updateIncident, validateWorkspaceSnapshot, verifyAudit,
} from "../app/lab-core.ts";
import {
  clearLocalWorkspaces, createLocalWorkspace, deleteLocalWorkspace, listLocalWorkspaces,
  openDatabase, openLocalWorkspace, saveLocalWorkspace, TEAM_STORE,
} from "../app/lab-storage.ts";
import { makeWorkspaceBackup, reviewWorkspaceBackup } from "../app/workspace-backups.ts";
import { openRenewedBackup } from "../app/backup-successor.ts";
import { changedValues, changeSummary, indexHistory } from "../app/revision-history.ts";

const DAY = 86_400_000;
const admission = {
  decision: "admit-unverified", claimedOrigin: "transferred-copy", custodyNote: "From the archives desk.",
  actorRoleClaim: "Systems librarian", rationale: "Resume evidence review.", policyReference: "LIB-42",
  atBrowser: "2026-08-31T00:00:00.000Z", timeBasis: "browser-clock-untrusted",
};
const review = text => reviewWorkspaceBackup(new File([text], "team.inkeeping.json", { type: "application/json" }));

test("unchanged pre-hold copies, memory-only sessions and timed holds round trip without silently renewing", async t => {
  await clearLocalWorkspaces();
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const original = await createBlankWorkspace("Original");
  assert.ok(!("holdTier" in original));
  assert.deepEqual((await review(await makeWorkspaceBackup(original))).workspace, original);
  const session = await setWorkspaceHold(original, "session");
  assert.equal(session.expiresAt, null);
  assert.deepEqual((await review(await makeWorkspaceBackup(session))).workspace, session);
  await assert.rejects(createLocalWorkspace(session), /Session-only/);
  assert.deepEqual(await listLocalWorkspaces(), []);
  for (const days of [7, 30, 90]) {
    const tier = `${days}d`;
    const held = await setWorkspaceHold(original, tier);
    const at = now + days * DAY;
    assert.equal(held.expiresAt, at);
    assert.equal(isHoldExpired(held, at - 1), false);
    assert.equal(isHoldExpired(held, at), true);
    const manifest = await createLocalWorkspace(held);
    assert.equal(manifest.holdTier, tier);
    assert.equal(manifest.expiresAt, at);
    assert.deepEqual((await openLocalWorkspace(manifest.id)).workspace, held);
    const copy = JSON.parse(await makeWorkspaceBackup(held));
    assert.equal(copy.holdTier, tier);
    assert.equal(copy.expiresAt, at);
    assert.deepEqual((await review(JSON.stringify(copy))).workspace, held);
    await deleteLocalWorkspace(manifest.id, manifest.token);
  }
});

test("hold metadata is structurally checked, audit bound and duplicated exactly in backup headers", async () => {
  const held = await setWorkspaceHold(await createBlankWorkspace(), "7d");
  for (const invalid of [{ holdTier: "15d" }, { expiresAt: null }, { holdTier: "none" }, { expiresAt: 1.5 }, { expiresAt: NaN }]) {
    await assert.rejects(validateWorkspaceSnapshot({ ...held, ...invalid }), /hold tier or expiration/i);
  }
  for (const mutation of [{ holdTier: "none", expiresAt: null }, { expiresAt: held.expiresAt + DAY }]) {
    assert.equal(await verifyAudit({ ...held, ...mutation }), false);
    const copy = JSON.parse(await makeWorkspaceBackup(held));
    const conflicting = await review(JSON.stringify({ ...copy, ...mutation }));
    assert.equal(conflicting.blocked, true);
    assert.match(conflicting.summary, /hold header/i);
    delete copy.expiresAt;
    assert.equal((await review(JSON.stringify(copy))).blocked, true);
  }
});

test("expiration blocks writes and stale policy substitution while allowing export, audited extension and purge", async t => {
  await clearLocalWorkspaces();
  const original = await createBlankWorkspace("A timed copy");
  const held = await setWorkspaceHold(original, "7d");
  const manifest = await createLocalWorkspace(held);
  t.mock.method(Date, "now", () => held.expiresAt);
  const saved = await openLocalWorkspace(manifest.id);
  assert.ok(isHoldExpired(saved.workspace));
  assert.ok(isHoldExpired((await listLocalWorkspaces())[0]));
  await assert.rejects(recordWorkspaceAction(held, "Another change"), /hold expired/);
  await assert.rejects(forkWorkspace(held, "Duplicate"), /hold expired/);
  await assert.rejects(saveLocalWorkspace(manifest.id, held, saved.token), /hold expired/);
  await assert.rejects(saveLocalWorkspace(manifest.id, original, saved.token), /hold expired/);
  await assert.rejects(setWorkspaceHold(held, "none"), /existing hold/);
  assert.ok((await review(await makeWorkspaceBackup(held))).workspace);
  const renewed = await setWorkspaceHold(held, "7d");
  assert.equal(renewed.expiresAt, held.expiresAt + 7 * DAY);
  assert.equal(renewed.audit.at(-1).action, "Extend workspace hold");
  assert.equal(renewed.audit.at(-1).previousHash, held.audit.at(-1).hash);
  const updated = await saveLocalWorkspace(manifest.id, renewed, saved.token);
  assert.equal(updated.expiresAt, renewed.expiresAt);
  assert.deepEqual((await openLocalWorkspace(manifest.id)).workspace, renewed);
  await assert.rejects(deleteLocalWorkspace(manifest.id, saved.token), /another tab/);
  await deleteLocalWorkspace(manifest.id, updated.token);
  assert.deepEqual(await listLocalWorkspaces(), []);
});

test("expired backup renewal requires the original reviewed source and explicit admission", async t => {
  const held = await setWorkspaceHold(await createBlankWorkspace(), "30d");
  const text = await makeWorkspaceBackup(held);
  const before = await review(text);
  await assert.rejects(openRenewedBackup(before, admission), /Only an expired/);
  t.mock.method(Date, "now", () => held.expiresAt + 1000);
  const reviewed = await review(text);
  assert.match(reviewed.summary, /expired/);
  await assert.rejects(openRenewedBackup(structuredClone(reviewed), admission), /review changed/);
  await assert.rejects(openRenewedBackup(reviewed, { ...admission, decision: "reject" }), /explicit admission/);
  const next = await openRenewedBackup(reviewed, admission);
  assert.equal(next.expiresAt, Date.now() + 30 * DAY);
  assert.equal(next.evidenceAuthority.at(-1).evidence.source.sha256, reviewed.digest);
  assert.equal(next.evidenceApplications.at(-1).reason, "workspace-backup-opened");
  assert.equal(next.audit.at(-1).previousHash, held.audit.at(-1).hash);
  assert.equal(await verifyAudit(next), true);
  assert.deepEqual(reviewed.workspace, held);
});

test("note identity preserves legacy order and distinguishes equal independently appended text", async () => {
  let workspace = await createFixtureWorkspace();
  const incident = workspace.incidents[0];
  incident.notes = ["Existing"];
  workspace = await recordWorkspaceAction(workspace, "Legacy note fixture");
  const a = await updateIncident(workspace, incident.id, { note: "Retested" });
  const b = await updateIncident(workspace, incident.id, { note: "Retested" });
  assert.deepEqual(incidentNoteIds(incident), ["legacy-0"]);
  assert.equal(a.incidents[0].noteIds[0], "legacy-0");
  assert.notEqual(a.incidents[0].noteIds[1], b.incidents[0].noteIds[1]);
  assert.deepEqual((await review(await makeWorkspaceBackup(a))).workspace, a);
  for (const ids of [["A"], ["A", "A"], ["A", "<unsafe>"], ["A", 2]]) {
    const changed = structuredClone(a);
    changed.incidents[0].noteIds = ids;
    await assert.rejects(validateWorkspaceSnapshot(changed), /Incident note IDs/);
  }
});

test("set history isolates record changes, removals, and configuration while unrelated changes accumulate", async () => {
  let workspace = await createFixtureWorkspace();
  const { records, serviceRecords } = activeRevision(workspace);
  workspace = await updateCatalogRecord(workspace, records[0].id, { ...records[0], title: "Revised title" });
  const editId = workspace.activeRevisionId;
  workspace = await removeServiceRecord(workspace, serviceRecords[0].id);
  const deleteId = workspace.activeRevisionId;
  for (let i = 0; i < 23; i++) {
    workspace = await updateConfig(workspace, { ...activeRevision(workspace).config, defaultPickupLocation: `Desk ${i}` });
  }
  const { revisions } = workspace;
  assert.equal(revisions.length, 26);
  const catalog = indexHistory(revisions, "records");
  assert.equal(catalog.changes.size, 2);
  const edit = catalog.changes.get(editId);
  assert.equal(changeSummary(edit), `Updated · ${records[0].id}`);
  assert.deepEqual(changedValues(edit[0]).find(field => field.label === "Title"), { label: "Title", before: records[0].title, after: "Revised title" });
  const services = indexHistory(revisions, "serviceRecords");
  assert.ok(services.ids.has(serviceRecords[0].id));
  assert.equal(changeSummary(services.changes.get(deleteId)), `Removed · ${serviceRecords[0].id}`);
  assert.equal(indexHistory(revisions, "config").changes.size, 24);
  assert.equal(indexHistory(revisions, "archiveUnits").changes.size, 0);
  await validateWorkspaceSnapshot(workspace);
});

test("deleting a saved workspace clears only its team data and clear-all removes the rest", async () => {
  await clearLocalWorkspaces();
  const a = await createLocalWorkspace(await createBlankWorkspace("A"));
  const b = await createLocalWorkspace(await createBlankWorkspace("B"));
  const db = await openDatabase();
  try {
    const write = db.transaction(TEAM_STORE, "readwrite");
    for (const { id } of [a, b]) write.objectStore(TEAM_STORE).put({ pending: true }, id);
    const keys = () => new Promise((resolve, reject) => {
      const request = db.transaction(TEAM_STORE).objectStore(TEAM_STORE).getAllKeys();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await deleteLocalWorkspace(a.id, a.token);
    assert.deepEqual(await keys(), [b.id]);
    await clearLocalWorkspaces();
    assert.deepEqual(await keys(), []);
  } finally { db.close(); }
});

test("a full ledger cannot be reset by a hold change and renewed backup admission records its predecessor", async t => {
  let held = await setWorkspaceHold(await createBlankWorkspace("Full history"), "7d");
  while (held.audit.length < MAX_AUDIT_EVENTS) held = await recordWorkspaceAction(held, "Review");
  await assert.rejects(setWorkspaceHold(held, "7d"), /Audit capacity reached/);
  t.mock.method(Date, "now", () => held.expiresAt);
  const reviewed = await review(await makeWorkspaceBackup(held));
  const next = await openRenewedBackup(reviewed, admission);
  assert.equal(next.audit.length, 2);
  assert.equal(next.audit[0].target, "prior-ledger-sha256:" + held.audit.at(-1).hash);
  assert.equal(next.evidenceAuthority.at(-1).evidence.source.sha256, reviewed.digest);
  assert.equal(next.expiresAt, held.expiresAt + 7 * DAY);
  assert.equal(await verifyAudit(next), true);
});
