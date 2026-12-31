import assert from "node:assert/strict";
import { File } from "node:buffer";
import test from "node:test";
import { backupEvidence, openBackupSuccessor } from "../app/backup-successor.ts";
import { canonicalDigest } from "../app/evidence-authority.ts";
import {
  activeRevision, applyImport, assessActiveEvidence, createBlankWorkspace, MAX_AUDIT_EVENTS,
  recordWorkspaceAction, reviewImport, validateWorkspaceSnapshot,
} from "../app/lab-core.ts";
import { consumeWorkspaceBackupReview, makeWorkspaceBackup, reviewWorkspaceBackup } from "../app/workspace-backups.ts";

const disposition = {
  decision: "admit-unverified", claimedOrigin: "transferred-copy", custodyNote: "From the catalog desk.",
  actorRoleClaim: "Systems librarian", rationale: "Recover work from a backup.", policyReference: "LIB-42",
  atBrowser: "2026-08-31T00:00:00.000Z", timeBasis: "browser-clock-untrusted",
};

async function review(workspace) {
  const file = new File([await makeWorkspaceBackup(workspace)], "reading-room.json", { type: "application/json" });
  const result = await reviewWorkspaceBackup(file);
  assert.equal(result.blocked, false, result.summary);
  return result;
}

test("a full backup opens as an unverified successor with its predecessor and original evidence intact", async () => {
  const books = await reviewImport(new File(["id,title\nB1,The library\n"], "books.csv", { type: "text/csv" }));
  let original = await applyImport(await createBlankWorkspace("Reading room"), books, disposition);
  while (original.audit.length < MAX_AUDIT_EVENTS) original = await recordWorkspaceAction(original, "Inspect catalog");
  const reviewed = await review(original);
  const decision = { ...disposition };
  const pending = openBackupSuccessor(reviewed, decision);
  decision.rationale = "Changed after confirmation";
  const next = await pending;
  assert.deepEqual(reviewed.workspace, original);
  assert.deepEqual(next.revisions, original.revisions);
  assert.deepEqual(next.incidents, original.incidents);
  assert.equal(next.audit.length, 2);
  assert.equal(next.audit[0].target, "prior-ledger-sha256:" + original.audit.at(-1).hash);
  assert.equal(next.audit[1].previousHash, next.audit[0].hash);
  assert.deepEqual(next.evidenceAuthority.slice(0, -1), original.evidenceAuthority);
  assert.deepEqual(next.evidenceApplications.slice(0, -1), original.evidenceApplications);
  const admission = next.evidenceAuthority.at(-1);
  const application = next.evidenceApplications.at(-1);
  assert.deepEqual(admission.disposition, disposition);
  assert.equal(admission.evidence.source.sha256, reviewed.digest);
  assert.equal(admission.evidence.review.canonicalPayloadSha256, await canonicalDigest(original));
  assert.equal(admission.evidence.review.warningManifest.sourceSha256, reviewed.digest);
  assert.equal(application.decisionRecordSha256, admission.recordSha256);
  assert.equal(application.reason, "workspace-backup-opened");
  assert.equal(application.resultingRevisionDigest, activeRevision(original).digest);
  assert.ok(assessActiveEvidence(next).blocked);
  const edited = await recordWorkspaceAction(next, "Continue catalog review");
  assert.deepEqual(await validateWorkspaceSnapshot(edited), edited);
  assert.equal((await review(edited)).envelope.snapshot.predecessorTerminalHash, original.audit.at(-1).hash);
  reviewed.workspace.audit.at(-1).action = "Substituted";
  await assert.rejects(openBackupSuccessor(reviewed, disposition), /review changed/i);
});

test("an incomplete ledger, a copied review, rejection or withdrawal cannot start a backup successor", async () => {
  const reviewed = await review(await createBlankWorkspace());
  const snapshot = await consumeWorkspaceBackupReview(reviewed);
  const evidence = await backupEvidence(snapshot);
  assert.equal(evidence.source.filename, reviewed.filename);
  assert.equal(evidence.source.format, "workspace-backup-v2");
  assert.deepEqual(evidence.scope.entityIds, [snapshot.workspace.activeRevisionId]);
  await assert.rejects(openBackupSuccessor(reviewed, disposition), /full backup ledger/i);
  await assert.rejects(openBackupSuccessor(structuredClone(reviewed), disposition), /review changed/i);
  for (const decision of ["reject", "withdraw"]) {
    await assert.rejects(openBackupSuccessor(reviewed, { ...disposition, decision }), /explicit admission/i);
  }
});
