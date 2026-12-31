import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import "fake-indexeddb/auto";
import { legacy } from "./fixtures/old-workspace.mjs";
import { createBlankWorkspace, MAX_AUDIT_EVENTS, validateWorkspaceSnapshot, verifyAudit } from "../app/lab-core.ts";
import { listLocalWorkspaces } from "../app/lab-storage.ts";
import { deleteLegacySlot, inspectLegacySlotForDeletion, listLegacySlots, reviewLegacySlot } from "../app/legacy-slots.ts";
import { consumeWorkspaceBackupReview, makeWorkspaceBackup } from "../app/workspace-backups.ts";

async function slotValue(key, value) {
  const db = await new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open("library-access-continuity-lab");
    request.onupgradeneeded = () => request.result.createObjectStore("workspaces");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("workspaces", value ? "readwrite" : "readonly");
      const store = tx.objectStore("workspaces");
      const request = value ? store.put(value, key) : store.get(key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

test("original A/B/C slots remain separate from named workspaces and issue only bound backup reviews", async () => {
  const a = await legacy();
  const c = await legacy({ archived: true });
  const b = await createBlankWorkspace("A later save");
  await slotValue("A", a);
  await slotValue("C", c);
  await slotValue("B", b);
  assert.deepEqual(await listLocalWorkspaces(), []);
  assert.deepEqual(await listLegacySlots(), ["A", "B", "C"]);
  for (const [key, original] of [["A", a], ["C", c]]) {
    assert.equal(await verifyAudit(original), false);
    await assert.rejects(validateWorkspaceSnapshot(original), /must bind/i);
    await assert.rejects(makeWorkspaceBackup(original), /must bind/i);
    const review = await reviewLegacySlot(key);
    assert.equal(review.blocked, false, review.summary);
    const snapshot = await consumeWorkspaceBackupReview(review);
    const workspace = snapshot.workspace;
    assert.deepEqual(workspace.revisions, original.revisions);
    assert.deepEqual(workspace.audit.slice(0, -1), original.audit);
    assert.equal(workspace.audit.at(-1).action, "Review unverified legacy slot " + key);
    assert.equal(workspace.audit.at(-1).target, "legacy-slot-json-sha256:" + createHash("sha256").update(JSON.stringify(original)).digest("hex"));
    assert.equal(await verifyAudit(workspace), true);
    review.workspace.name = "Substitution";
    assert.equal(await consumeWorkspaceBackupReview(review), null);
    assert.deepEqual(await slotValue(key), original);
  }
  assert.deepEqual((await reviewLegacySlot("B")).workspace, b);
  assert.deepEqual(await slotValue("B"), b);
  assert.deepEqual(await listLocalWorkspaces(), []);
});

test("sparse historical CSV cells are verified before being made portable for JSON backup", async () => {
  // Original records.csv input was 'id,title\nB1,The Reading Room\n'. These
  // two historical importers hashed undefined cells before storing them.
  for (const [archived, digest] of [
    [false, "8e8a2d8810da60236cf170dfc58f796f2fdf3ea699707a18fd9cb25450e9fc22"],
    [true, "cf3dcc9da1b88c51a55e38f511a1dc2bb6ed85cce9fdbb402cabf0051d78eaea"],
  ]) {
    const old = await legacy({ archived });
    old.revisions[0].digest = digest;
    old.revisions[0].records.push({
      id: "B1", title: "The Reading Room", creators: [], contributors: [], year: "", format: "Other", identifiers: [], links: [],
      availability: "Check availability", edition: "", location: "", suppressed: false, publicVisible: true, requestable: false,
      metadata: {
        issued: undefined, created: "", modified: "", publisher: undefined, place: undefined, language: undefined,
        subjects: [], genres: [], abstract: undefined, rights: undefined, license: undefined, series: undefined,
        containerTitle: undefined, volume: undefined, issue: undefined, pages: undefined, extent: undefined,
        audience: undefined, coverage: undefined, relations: [], notes: [],
      },
      source: {
        format: "csv", label: "records.csv", digest: "bd43df74f5121f64336a5f7e9987d65d8a93fe262e98bd7fceb91c4e5a753a5f", ordinal: 1, trace: {},
        elements: [["id", "B1"], ["title", "The Reading Room"]].map(([code, value]) => ({
          code, name: "Delimited field", value, definition: "A column value from the imported table.",
        })),
      },
    });
    await slotValue("A", old);
    const snapshot = await consumeWorkspaceBackupReview(await reviewLegacySlot("A"));
    assert.equal(snapshot.workspace.revisions[0].records[0].metadata.publisher, "");
    assert.match(snapshot.workspace.audit.at(-1).action, /filled absent metadata/i);
    assert.deepEqual(await slotValue("A"), old);
    const inspection = await inspectLegacySlotForDeletion("A");
    await slotValue("A", JSON.parse(JSON.stringify(old)));
    await assert.rejects(deleteLegacySlot(inspection), /changed/i);
    old.revisions[0].records[0].title = "Changed";
    await slotValue("A", old);
    await assert.rejects(reviewLegacySlot("A"), /content digest/i);
  }
});

test("recovery refuses damaged history, incomplete modern bindings, malformed records and unbounded slot data", async () => {
  await assert.rejects(reviewLegacySlot("slot-a"), /choose an old browser slot/i);
  for (const [damage, reason] of [
    [(copy) => { copy.audit[0].action = "Changed"; }, /audit chain/i],
    [(copy) => { copy.audit[0].stateDigest = "0".repeat(64); }, /must bind/i],
    [(copy) => { copy.revisions[0].config.memberCode = "Different"; }, /digest/i],
    [(copy) => { copy.revisions[0].serviceRecords = []; }, /state-bound/i],
    [(copy) => { copy.evidenceAuthority = []; }, /unknown field/i],
    [(copy) => { copy.updatedAt = ""; }, /updatedAt/i],
    [(copy) => { copy.revisions[0].parentId = "REV-retired"; }, /lineage/i],
    [(copy) => { copy.incidents = Array(5001).fill(null); }, /5,000/i],
    [(copy) => { copy.revisions[0].config = copy; }, /cyclic/i],
  ]) {
    const old = await legacy();
    damage(old);
    await slotValue("A", old);
    await assert.rejects(reviewLegacySlot("A"), reason);
    assert.deepEqual(await slotValue("A"), old);
  }
  const modern = await createBlankWorkspace();
  modern.name = "Changed after saving";
  await slotValue("A", modern);
  await assert.rejects(reviewLegacySlot("A"), /audit chain/i);
  assert.deepEqual(await slotValue("A"), modern);
});

test("a retired parent can be detached only at the start of a full retained window", async () => {
  const old = await legacy();
  old.revisions = Array.from({ length: 20 }, (_, index) => ({
    ...old.revisions[0], id: "REV-" + (index + 1), parentId: "REV-" + index,
  }));
  old.activeRevisionId = "REV-20";
  await slotValue("B", old);
  const snapshot = await consumeWorkspaceBackupReview(await reviewLegacySlot("B"));
  assert.equal(snapshot.workspace.revisions[0].parentId, null);
  assert.deepEqual(await slotValue("B"), old);
  old.revisions[0].parentId = "REV-2";
  await slotValue("B", old);
  await assert.rejects(reviewLegacySlot("B"), /lineage/i);
});

test("a full or nearly full slot preserves the original terminal link and reserves space for disposition", async () => {
  const old = await legacy({ count: MAX_AUDIT_EVENTS });
  for (const source of [old, { ...old, audit: old.audit.slice(0, -1) }]) {
    await slotValue("C", source);
    const snapshot = await consumeWorkspaceBackupReview(await reviewLegacySlot("C"));
    assert.equal(snapshot.envelope.snapshot.predecessorTerminalHash, source.audit.at(-1).hash);
    assert.equal(snapshot.workspace.audit.length, 2);
    assert.deepEqual(await slotValue("C"), source);
  }
  old.audit.at(-1).hash = "0".repeat(64);
  await slotValue("C", old);
  await assert.rejects(reviewLegacySlot("C"), /audit chain/i);
});

test("deletion requires the one-use inspection of the same unchanged slot and preserves other originals", async () => {
  const old = await legacy();
  await slotValue("A", old);
  await slotValue("B", old);
  const first = await inspectLegacySlotForDeletion("A");
  assert.equal(Object.isFrozen(first), true);
  assert.equal(first.digest, createHash("sha256").update(JSON.stringify(old)).digest("hex"));
  await assert.rejects(deleteLegacySlot({ ...first, slot: "B" }), /inspect/i);
  await assert.rejects(deleteLegacySlot(structuredClone(first)), /inspect/i);
  assert.deepEqual(await slotValue("A"), old);
  const changed = { ...old, name: "Changed during confirmation" };
  await slotValue("A", changed);
  await assert.rejects(deleteLegacySlot(first), /changed/i);
  assert.deepEqual(await slotValue("A"), changed);
  await assert.rejects(deleteLegacySlot(first), /inspect/i);
  const current = await inspectLegacySlotForDeletion("A");
  const otherTab = await inspectLegacySlotForDeletion("A");
  await deleteLegacySlot(current);
  await assert.rejects(deleteLegacySlot(otherTab), /changed/i);
  await assert.rejects(reviewLegacySlot("A"), /no longer available/i);
  assert.deepEqual(await slotValue("B"), old);
  assert.equal((await listLegacySlots()).includes("A"), false);
  await slotValue("A", changed);
  await assert.rejects(deleteLegacySlot(current), /inspect/i);
  assert.deepEqual(await slotValue("A"), changed);
});
