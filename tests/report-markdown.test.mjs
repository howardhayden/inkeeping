import assert from "node:assert/strict";
import { File } from "node:buffer";
import test from "node:test";
import {
  activeRevision, applyImport, checkRecords, createBlankWorkspace, createFixtureWorkspace,
  createIncidentFromFinding, linkChange, recordWorkspaceAction, reviewImport, updateConfig,
} from "../app/lab-core.ts";
import {
  MARKDOWN_MIME, NOTICE_DRAFT_MARKDOWN_FILENAME, PUBLIC_MARKDOWN_FILENAME, TECHNICAL_MARKDOWN_FILENAME,
  makeNoticeDraftMarkdown, makePublicNoticeMarkdown, makeTechnicalReportMarkdown,
} from "../app/report-markdown.ts";

const generated = "2026-08-31T01:00:00.000Z";
const finding = {
  id: "F-1", code: "URL_UNSAFE", severity: "error", label: "PRIVATE-ISSUE", detail: "PRIVATE-EVIDENCE",
};

test("staff Markdown preserves the technical summary and only staff-selected change links", async () => {
  assert.equal(MARKDOWN_MIME, "text/markdown;charset=utf-8");
  assert.equal(TECHNICAL_MARKDOWN_FILENAME, "in-keeping-technical-report.md");
  const workspace = await createFixtureWorkspace();
  const revision = activeRevision(workspace);
  const target = { revisionId: revision.id, revisionDigest: revision.digest, stage: "normalize" };
  const unlisted = await linkChange(workspace, { ...target, incidentId: "ACL-01", report: false });
  assert.doesNotMatch(await makeTechnicalReportMarkdown(unlisted), /## Change timeline/);
  const linked = await linkChange(unlisted, { ...target, incidentId: "ACL-02", report: true });
  const before = structuredClone(linked);
  const staff = await makeTechnicalReportMarkdown(linked, "invalid", generated, { savedCopyStatus: "stale" });
  assert.deepEqual(linked, before);
  assert.equal(staff, await makeTechnicalReportMarkdown(linked, "valid", generated, { savedCopyStatus: "stale" }));
  for (const value of [
    linked.name, revision.id, revision.digest, generated, "Sample data", "stale", "Internally consistent",
    "## Inventory", "Audit events · " + linked.audit.length, "## Findings", "## Incidents", "## Configuration",
    revision.config.memberCode, revision.config.defaultPickupLocation, "## Change timeline",
    "ACL-02 · 06 Changes → Normalize → Discovery",
    ...checkRecords(revision.records).map(item => item.code),
    ...linked.incidents.flatMap(item => [item.title, item.nextAction]),
  ]) assert.ok(staff.includes(value), value);
  assert.doesNotMatch(staff, /ACL-01 · 06 Changes/);
  linked.name = "Mismatched";
  const invalid = await makeTechnicalReportMarkdown(linked, "valid", generated);
  assert.match(invalid, /Mismatch detected. Change links withheld/);
  assert.doesNotMatch(invalid, /## Change timeline|Internally consistent/);
});

test("Markdown treats incoming text as data and keeps the shared report limits", async () => {
  const workspace = await createIncidentFromFinding(await createBlankWorkspace(), {
    ...finding, label: "![image](https://example.org/asset) <img> *title*",
  });
  workspace.incidents[0].nextAction = "Review\n## False heading\n[go](javascript:prompt())";
  const staff = await makeTechnicalReportMarkdown(workspace, "valid", generated);
  assert.match(staff, /&lt;img&gt;/);
  assert.doesNotMatch(staff, /<img>|!\[|\]\(|^## False heading|https:\/\//m);
  await assert.rejects(makeTechnicalReportMarkdown(workspace, "idle", "invalid"), /valid date-time/);
  workspace.name = "x".repeat(8 * 1024 * 1024);
  await assert.rejects(makeTechnicalReportMarkdown(workspace), /too large/);
});

test("Markdown notices include only fixed public categories and guidance, even for unknown service names", async () => {
  assert.equal(PUBLIC_MARKDOWN_FILENAME, "in-keeping-public-notice.md");
  assert.equal(NOTICE_DRAFT_MARKDOWN_FILENAME, "in-keeping-staff-notice-draft.md");
  let workspace = await createBlankWorkspace("PRIVATE-WORKSPACE");
  for (const code of ["URL_UNSAFE", "SECOND", "THIRD"]) {
    workspace = await createIncidentFromFinding(workspace, { ...finding, code });
  }
  workspace.incidents[1].service = "PRIVATE-SERVICE";
  workspace.incidents[2].service = "Electronic access";
  workspace.incidents[0].notes = ["PRIVATE-NOTE"];
  workspace = await updateConfig(workspace, {
    ...activeRevision(workspace).config, defaultPickupLocation: "PRIVATE-PICKUP",
  });
  const notice = await makePublicNoticeMarkdown(workspace, generated);
  const draft = await makeNoticeDraftMarkdown(workspace, generated);
  for (const content of [notice, draft]) {
    assert.match(content, /^# Library service update/);
    assert.match(content, /3 service issues under review/);
    assert.match(content, /Library service\*\* · Staff are reviewing/);
    assert.equal(content.match(/Electronic access/g).length, 1);
    assert.match(content, /Contact library staff/);
    assert.doesNotMatch(content, /PRIVATE-|URL_UNSAFE|INC-|REV-|Unassigned/);
    assert.ok(content.includes(generated));
  }
  assert.match(notice, /Approval required/);
  assert.doesNotMatch(notice, /Staff draft/);
  assert.match(draft, /Staff draft · Do not publish/);
});

test("Markdown drafts preserve sample, incomplete closure and empty states without asserting an all-clear", async () => {
  const blank = await createBlankWorkspace();
  for (const render of [makeNoticeDraftMarkdown, makePublicNoticeMarkdown]) {
    assert.match(await render(blank), /does not show that every service was checked/);
    await assert.rejects(render(blank, "invalid"), /valid date-time/);
  }
  const sample = await createFixtureWorkspace();
  assert.match(await makeNoticeDraftMarkdown(sample), /Staff draft · Sample data · Do not publish/);
  await assert.rejects(makePublicNoticeMarkdown(sample), /Sample data/);
  let workspace = await createIncidentFromFinding(blank, finding);
  workspace.incidents[0].state = "resolved";
  workspace = await recordWorkspaceAction(workspace, "Retain unsupported closure");
  await assert.rejects(makePublicNoticeMarkdown(workspace), /closure evidence/);
  const draft = await makeNoticeDraftMarkdown(workspace);
  assert.match(draft, /Service status needs review/);
  assert.match(draft, /incomplete closure details/);
  assert.doesNotMatch(draft, /No active incident/);
});

test("Markdown notices preserve the unverified-source and invalid-snapshot checks", async () => {
  const csv = new File(["id,title\nBIB-1,PRIVATE-TITLE"], "PRIVATE-FILE.csv", { type: "text/csv" });
  const workspace = await applyImport(await createBlankWorkspace(), await reviewImport(csv), {
    decision: "admit-unverified", claimedOrigin: "direct-export", custodyNote: "PRIVATE-CUSTODY",
    actorRoleClaim: "Metadata librarian", rationale: "Review only", policyReference: "PRIVATE-POLICY",
    atBrowser: generated, timeBasis: "browser-clock-untrusted",
  });
  assert.match(await makeTechnicalReportMarkdown(workspace), /Unverified sources/);
  assert.doesNotMatch(await makeNoticeDraftMarkdown(workspace), /PRIVATE-|BIB-1/);
  await assert.rejects(makePublicNoticeMarkdown(workspace), /unverified or unattributed/);
  workspace.name = "Stale or changed";
  await assert.rejects(makePublicNoticeMarkdown(workspace), /validation failed/);
  await assert.rejects(makeNoticeDraftMarkdown(workspace), /invalid|integrity|validation/i);
});
