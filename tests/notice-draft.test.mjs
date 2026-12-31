import assert from "node:assert/strict";
import { File } from "node:buffer";
import test from "node:test";
import {
  applyImport, createBlankWorkspace, createFixtureWorkspace, createIncidentFromFinding,
  recordWorkspaceAction, reviewImport,
} from "../app/lab-core.ts";
import {
  makeNoticeDraftHtml, makePublicNoticeHtml, NOTICE_DRAFT_FILENAME, PUBLIC_NOTICE_FILENAME,
} from "../app/report-documents.ts";

const generated = "2026-08-31T01:00:00.000Z";
const finding = {
  id: "F-1", code: "URL_UNSAFE", severity: "error", label: "PRIVATE-ISSUE", detail: "PRIVATE-EVIDENCE",
};

test("a staff notice draft uses the redacted service projection without granting publication clearance", async () => {
  const blank = await createBlankWorkspace("PRIVATE-WORKSPACE");
  const csv = new File(["id,title\nBIB-1,PRIVATE-TITLE"], "PRIVATE-FILE.csv", { type: "text/csv" });
  const imported = await applyImport(blank, await reviewImport(csv), {
    decision: "admit-unverified", claimedOrigin: "direct-export", custodyNote: "PRIVATE-CUSTODY",
    actorRoleClaim: "Metadata librarian", rationale: "Review only", policyReference: "PRIVATE-POLICY",
    atBrowser: generated, timeBasis: "browser-clock-untrusted",
  });
  let workspace = await createIncidentFromFinding(imported, { ...finding, recordId: "BIB-1" });
  workspace = await createIncidentFromFinding(workspace, { ...finding, code: "PRIVATE-CODE" });
  Object.assign(workspace.incidents[1], { service: "PRIVATE-SERVICE", notes: ["PRIVATE-NOTE"] });
  workspace = await recordWorkspaceAction(workspace, "Bind staff review example");
  const before = structuredClone(workspace);
  const html = await makeNoticeDraftHtml(workspace, generated);

  assert.notEqual(NOTICE_DRAFT_FILENAME, PUBLIC_NOTICE_FILENAME);
  assert.match(NOTICE_DRAFT_FILENAME, /staff.*draft\.html$/);
  assert.match(html, /<title>Library service update — Staff draft<\/title>/);
  assert.match(html, /<strong>Staff draft · Do not publish<\/strong>/);
  assert.match(html, /class="print-mark"[^>]*>Staff draft · Do not publish/);
  assert.match(html, /local copy is unverified/);
  assert.match(html, /2 service issues under review/);
  assert.match(html, />Electronic access</);
  assert.match(html, />Library service</);
  assert.doesNotMatch(html, /PRIVATE-|BIB-1|URL_UNSAFE|PUBLIC NOTICE|Sample data/);
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(html, /<script\b|<form\b|(?:src|href)=["']https?:/i);
  assert.deepEqual(workspace, before);
  await assert.rejects(makePublicNoticeHtml(workspace, generated), /unverified or unattributed/);
});

test("sample drafts identify practice data and keep incomplete closures visible", async () => {
  let sample = await createFixtureWorkspace();
  for (const incident of sample.incidents) {
    incident.state = "resolved";
    incident.notes = [];
  }
  sample = await recordWorkspaceAction(sample, "Bind incomplete sample closures");
  const html = await makeNoticeDraftHtml(sample, generated);
  assert.match(html, /<strong>Staff draft · Sample data · Do not publish<\/strong>/);
  assert.match(html, /Service status needs review/);
  assert.match(html, /incomplete closure details/);
  assert.doesNotMatch(html, /No active incident|No affected services/);
  await assert.rejects(makePublicNoticeHtml(sample, generated), /Sample data incidents/);
});

test("even a blank staff draft stays distinct from the public notice and requires a valid snapshot", async () => {
  const blank = await createBlankWorkspace();
  const publicFile = await makePublicNoticeHtml(blank, generated);
  assert.doesNotMatch(publicFile, /Staff draft|print-mark/);
  assert.match(await makeNoticeDraftHtml(blank, generated), /does not show that every service was checked/);
  await assert.rejects(makeNoticeDraftHtml(blank, "invalid"), /valid date-time/);
  blank.name = "Tampered";
  await assert.rejects(makeNoticeDraftHtml(blank, generated), /invalid|validation|integrity/i);
});
