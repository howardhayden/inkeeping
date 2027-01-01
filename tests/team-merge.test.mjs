import assert from "node:assert/strict";
import test from "node:test";
import "fake-indexeddb/auto";
import {
  activeRevision, createBlankWorkspace, createFixtureWorkspace, incidentNoteIds,
  linkChange, recordWorkspaceAction, removeServiceRecord, setWorkspaceHold,
  updateCatalogRecord, updateIncident, upsertServiceRecord, verifyAudit,
} from "../app/lab-core.ts";
import {
  clearLocalWorkspaces, createLocalWorkspace, deleteLocalWorkspace, openDatabase,
  saveLocalWorkspace, TEAM_STORE,
} from "../app/lab-storage.ts";
import { teamCheckpoint, writeTeamFile } from "../app/team-file.ts";
import { hasEarlierHold, mergeTeamCopy, planMerge, readTeamFile, sharedId } from "../app/team-merge.ts";
import { makeWorkspaceBackup } from "../app/workspace-backups.ts";

const policy = { role: "Systems librarian", policy: "LIB-42", route: "file" };
const file = text => new File([text], "team.inkeeping.json", { type: "application/json", lastModified: 123456 });
const snapshot = async w => readTeamFile(file(await makeWorkspaceBackup(w)));
const catalog = w => activeRevision(w).records[0];
const service = w => activeRevision(w).serviceRecords[0];
const edit = (w, patch) => updateCatalogRecord(w, catalog(w).id, { ...catalog(w), ...patch });

test("structural backup review, common ancestry and hold checks guard team admission", async t => {
  const base = await createFixtureWorkspace();
  const received = await snapshot(base);
  const admitted = await mergeTeamCopy(received, policy);
  assert.equal(admitted.audit.at(-1).previousHash, base.audit.at(-1).hash);
  assert.equal(admitted.evidenceAuthority.at(-1).evidence.source.sha256, received.digest);
  assert.equal(admitted.evidenceAuthority.at(-1).disposition.decision, "admit-unverified");
  assert.equal(await sharedId(base), await sharedId(admitted));
  assert.equal(await sharedId(base), await sharedId(await recordWorkspaceAction(base, "Local check")));
  const malformed = JSON.parse(await makeWorkspaceBackup(base));
  malformed.workspace.name = "Different copy";
  await assert.rejects(readTeamFile(file(JSON.stringify(malformed))));
  const unrelated = await createFixtureWorkspace();
  assert.throws(() => planMerge(base, base, unrelated), /origins/);
  await assert.rejects(snapshot(await setWorkspaceHold(base, "session")), /Session-only/);
  const timed = await setWorkspaceHold(base, "7d");
  const before = await snapshot(timed);
  t.mock.method(Date, "now", () => timed.expiresAt);
  await assert.rejects(mergeTeamCopy(before, policy), /expired/);
  await assert.rejects(snapshot(timed), /expired/);
});

test("shorter holds on either desk are retained even if the catalog did not change", async () => {
  const base = await createBlankWorkspace();
  const shorter = await setWorkspaceHold(base, "7d");
  const longer = await setWorkspaceHold(base, "90d");
  assert.notEqual(await sharedId(base), await sharedId(shorter));
  assert.ok(hasEarlierHold(shorter, base));
  assert.ok(hasEarlierHold(shorter, longer));
  assert.ok(hasEarlierHold(shorter, { ...longer, expiresAt: shorter.expiresAt }));
  assert.ok(!hasEarlierHold(longer, shorter));
  for (const [local, remote] of [[shorter, longer], [longer, shorter], [shorter, base], [base, shorter]]) {
    const merged = await mergeTeamCopy(await snapshot(remote), policy, { base, local });
    assert.equal(merged.holdTier, "7d");
    assert.equal(merged.expiresAt, shorter.expiresAt);
    assert.equal(await sharedId(merged), await sharedId(shorter));
    assert.ok(await verifyAudit(merged));
  }
});

test("independent fields and different entities coalesce into one local revision with a verifiable receipt", async () => {
  const base = await createFixtureWorkspace();
  const local = await edit(base, { title: "Harbor survey" });
  const edited = await edit(base, { location: "Annex" });
  const original = service(base);
  const remote = await upsertServiceRecord(edited, { ...original, ownerRole: "Collections team" });
  const before = structuredClone(local);
  const merged = await mergeTeamCopy(await snapshot(remote), policy, { base, local });
  assert.equal(merged.revisions.length, local.revisions.length + 1);
  assert.equal(activeRevision(merged).parentId, activeRevision(local).id);
  assert.equal(catalog(merged).title, "Harbor survey");
  assert.equal(catalog(merged).location, "Annex");
  assert.equal(activeRevision(merged).serviceRecords.find(r => r.id === original.id).ownerRole, "Collections team");
  assert.equal(merged.audit.at(-1).previousHash, local.audit.at(-1).hash);
  assert.ok(await verifyAudit(merged));
  assert.deepEqual(local, before);
  const reverse = await mergeTeamCopy(await snapshot(local), policy, { base, local: remote });
  assert.equal(await sharedId(merged), await sharedId(reverse));
});

test("concurrent incident notes have distinct identities, converge and do not duplicate on replay", async () => {
  const original = await createFixtureWorkspace();
  const add = (w, note) => updateIncident(w, w.incidents[0].id, { note });
  const base = await add(original, "First check");
  const a = await add(await add(base, "Still unavailable"), "Escalated");
  const b = await add(base, "Still unavailable");
  const first = planMerge(base, a, b);
  assert.equal(first.conflicts.length, 0);
  const incident = first.incidents[0];
  assert.equal(incident.notes[0], "First check");
  assert.equal(incident.notes.filter(note => note === "Still unavailable").length, 2);
  assert.equal(new Set(incidentNoteIds(incident)).size, 4);
  assert.ok(incidentNoteIds(incident).indexOf(incidentNoteIds(a.incidents[0])[1]) < incident.notes.indexOf("Escalated"));
  assert.deepEqual(incident, planMerge(base, b, a).incidents[0]);
  const result = await mergeTeamCopy(await snapshot(b), policy, { base, local: a });
  const replay = planMerge(base, result, b);
  assert.deepEqual(replay.incidents[0], incident);
  const changed = structuredClone(b);
  changed.incidents[0].notes[0] = "Amended after receipt";
  assert.throws(() => planMerge(base, a, changed), /existing incident note changed/);
});

test("same-field edits require explicit choices and preserve other fields with local, incoming or combined text", async () => {
  const base = await createFixtureWorkspace();
  const local = await edit(base, { title: "Working title", location: "North" });
  const incoming = await edit(base, { title: "Another title", edition: "Revised" });
  const { conflicts } = planMerge(base, local, incoming);
  assert.equal(conflicts.length, 1);
  const [{ key, editable, field }] = conflicts;
  assert.ok(editable);
  assert.match(field, /Catalog.*title/);
  const receipt = await snapshot(incoming);
  await assert.rejects(mergeTeamCopy(receipt, policy, { base, local }), /conflicting field/);
  await assert.rejects(mergeTeamCopy(receipt, policy, { base, local, choices: { [key]: { text: "   " } } }), /conflicting field/);
  for (const [choice, expected] of [["local", "Working title"], ["incoming", "Another title"], [{ text: "  Agreed title  " }, "Agreed title"]]) {
    const result = await mergeTeamCopy(receipt, policy, { base, local, choices: { [key]: choice } });
    assert.equal(catalog(result).title, expected);
    assert.equal(catalog(result).edition, "Revised");
    assert.equal(catalog(result).location, "North");
    assert.ok(await verifyAudit(result));
  }
});

test("an unchanged service can be removed, while removal against edits waits for review", async () => {
  const base = await createFixtureWorkspace();
  const original = service(base);
  const deleted = await removeServiceRecord(base, original.id);
  const edited = await upsertServiceRecord(base, { ...original, title: "Updated desk" });
  const has = plan => plan.content.serviceRecords.some(r => r.id === original.id);
  assert.equal(has(planMerge(base, base, deleted)), false);
  assert.equal(has(planMerge(base, deleted, base)), false);
  assert.equal(has(planMerge(base, deleted, deleted)), false);
  const { conflicts } = planMerge(base, deleted, edited);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].local, undefined);
  assert.equal(conflicts[0].incoming.title, "Updated desk");
  assert.equal(conflicts[0].editable, false);
  assert.equal(has(planMerge(base, deleted, edited, { [conflicts[0].key]: "incoming" })), true);
  assert.equal(has(planMerge(base, deleted, edited, { [conflicts[0].key]: "local" })), false);
});

test("an incoming incident link remains bound to its exact revision after reconciliation", async () => {
  const base = await createFixtureWorkspace();
  const local = await edit(base, { location: "Annex" });
  const source = await edit(base, { title: "Catalog repair" });
  const change = activeRevision(source);
  const linked = await linkChange(source, {
    revisionId: change.id, revisionDigest: change.digest, incidentId: "ACL-02", stage: "normalize", report: true,
  });
  const merged = await mergeTeamCopy(await snapshot(linked), { ...policy, route: "room" }, { base, local });
  assert.equal(merged.changeLinks[0].revisionId, change.id);
  assert.equal(merged.revisions.find(r => r.id === change.id).digest, change.digest);
  assert.equal(catalog(merged).location, "Annex");
  assert.ok(await verifyAudit(merged));
});

async function checkpointCount() {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(TEAM_STORE).objectStore(TEAM_STORE).count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

test("saved pending bytes and base survive repeated offline saves, stale tabs and reconnect until disconnection or deletion", async () => {
  await clearLocalWorkspaces();
  const base = await createFixtureWorkspace();
  const incoming = await edit(base, { title: "Other team" });
  const pending = file(await makeWorkspaceBackup(incoming));
  const original = await createLocalWorkspace(base);
  const pin = { route: "room", base, parent: await sharedId(base), pending };
  await teamCheckpoint(original, pin);
  let latest = original;
  let local = base;
  for (const title of ["Working", "Working update", "Latest update"]) {
    local = await edit(local, { title });
    latest = await saveLocalWorkspace(latest.id, local, latest.token);
  }
  await assert.rejects(teamCheckpoint(original, null), /changed/);
  await assert.rejects(teamCheckpoint(original, pin), /changed/);
  await assert.rejects(teamCheckpoint(latest, { ...pin, handle: { getFile() {} } }), /manual backup/);
  const restored = await teamCheckpoint(latest);
  assert.equal(restored.parent, pin.parent);
  assert.deepEqual(restored.base, base);
  assert.equal(await restored.pending.text(), await pending.text());
  const received = await readTeamFile(restored.pending);
  assert.equal(planMerge(restored.base, local, received.workspace).conflicts.length, 1);
  await teamCheckpoint(latest, null);
  assert.equal(await teamCheckpoint(latest), undefined);
  await teamCheckpoint(latest, pin);
  assert.equal(await checkpointCount(), 1);
  await deleteLocalWorkspace(latest.id, latest.token);
  assert.equal(await checkpointCount(), 0);
  await assert.rejects(teamCheckpoint(latest, pin), /changed/);
});

test("the file writer rechecks local and remote contents before publishing, including equal timestamp and size", async () => {
  const local = await createBlankWorkspace();
  let before = file("AA"), commits = 0, aborts = 0;
  const expected = before;
  const handle = {
    getFile: async () => before,
    async createWritable(options) {
      assert.equal(options.mode, "exclusive");
      let text;
      return {
        async write(contents) { text = contents; },
        async close() { before = file(text); commits++; },
        async abort() { aborts++; },
      };
    },
  };
  before = file("BB");
  await assert.rejects(writeTeamFile(handle, local, expected, () => true), /changed/);
  await assert.rejects(writeTeamFile(handle, local, before, () => false), /changed/);
  assert.equal(commits, 0);
  assert.equal(aborts, 2);
  await writeTeamFile(handle, local, before, () => true);
  assert.equal(commits, 1);
  assert.deepEqual((await readTeamFile(before)).workspace, local);
});
