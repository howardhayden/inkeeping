import assert from "node:assert/strict";
import test from "node:test";
import {
  activeRevision, createBlankWorkspace, createFixtureWorkspace, linkChange, recordWorkspaceAction,
  updateCatalogRecord, updateConfig, upsertServiceRecord,
} from "../app/lab-core.ts";
import { makePublicNoticeHtml, makeTechnicalReportHtml } from "../app/report-documents.ts";

function linkMapping(workspace, incidentId = "ACL-02") {
  const revision = activeRevision(workspace);
  return linkChange(workspace, {
    revisionId: revision.id, revisionDigest: revision.digest, stage: "normalize", incidentId, report: true,
  });
}

async function mappingChange() {
  const workspace = await createFixtureWorkspace();
  const job = structuredClone(activeRevision(workspace).serviceRecords.find(item => item.id === "SRV-TS-001"));
  job.values.mapping_version = "authority-map-4";
  return upsertServiceRecord(workspace, job);
}

function timeline(report) {
  const table = report.match(/<caption id="change-timeline-caption">[\s\S]*?<\/table>/);
  assert.ok(table, "The opted-in change should be in the staff timeline");
  return table[0];
}

test("staff shortcuts target focusable headings offline and stay out of print and public notices", async () => {
  const workspace = await createBlankWorkspace();
  const report = await makeTechnicalReportHtml(workspace);
  const nav = report.match(/<nav class="staff-index" aria-label="Staff handoff">(.+?)<\/nav>/)[1];
  const shortcuts = [...nav.matchAll(/<a href="#([^"]+)">([^<]+)<\/a>/g)];
  assert.deepEqual(shortcuts.map(match => match[2]), [
    "Findings", "Catalog records", "Incidents", "Archive records", "Service register", "Revision history",
  ]);
  for (const [, target] of shortcuts) {
    assert.match(target, /^cell-\d{2}-title$/);
    assert.ok(report.includes(`<h2 id="${target}" tabindex="-1">`));
  }
  assert.match(report, /@media print\{\.staff-index\{display:none/);
  assert.doesNotMatch(report, /<a href="(?!#)|<script\b/);
  const notice = await makePublicNoticeHtml(workspace);
  assert.doesNotMatch(notice, /staff-index|Staff handoff|href="#cell-|linked changes/);
});

test("incident handoff pairs the current escaped catalog title with its stable ID", async () => {
  const workspace = await createFixtureWorkspace();
  const item = activeRevision(workspace).records.find(record => record.id === "BIB-00814");
  const renamed = await updateCatalogRecord(workspace, item.id, { ...item, title: 'Harbors & <a href="x">coasts</a>' });
  const report = await makeTechnicalReportHtml(renamed);
  assert.match(report, /<dt>Record<\/dt><dd>Harbors &amp; &lt;a href=&quot;x&quot;&gt;coasts&lt;\/a&gt; · BIB-00814<\/dd>/);
  assert.match(report, /<dt>Record<\/dt><dd>Workspace<\/dd>/);
  assert.doesNotMatch(report, /<a href="x">/);
});

test("staff timeline gives the changed field and relative order without historical values or a causal claim", async () => {
  let workspace = await mappingChange();
  const changed = Date.parse(activeRevision(workspace).createdAt);
  // Controlled event times avoid relying on the host clock or the dates in the sample.
  for (const [index, offset] of [-1000, 0, 1000].entries()) {
    const incident = workspace.incidents[index];
    incident.openedAt = incident.updatedAt = new Date(changed + offset).toISOString();
  }
  workspace = await recordWorkspaceAction(workspace, "Record test opening times");
  for (const id of ["ACL-01", "ACL-02", "ACL-03", null]) workspace = await linkMapping(workspace, id);
  const report = await makeTechnicalReportHtml(workspace);
  const table = timeline(report);
  assert.match(report, /href="#cell-07-title">Incidents and linked changes/);
  assert.match(report, /cannot establish a cause/);
  assert.match(table, /Mapping version · Update SRV-TS-001/);
  assert.match(table, /06 Changes → Normalize → Discovery/);
  assert.doesNotMatch(table, /authority-map-[34]/);
  const rows = table.match(/<tr role="row">.*?<\/tr>/g);
  assert.equal(rows.length, 5);
  assert.equal((table.match(/role="columnheader"/g) ?? []).length, 7);
  assert.match(rows.find(row => row.includes("ACL-01")), /Recorded after the incident opened/);
  assert.match(rows.find(row => row.includes("ACL-02")), /Same recorded time/);
  assert.match(rows.find(row => row.includes("ACL-03")), /Recorded before the incident opened/);
  assert.doesNotMatch(rows.find(row => row.includes("Report only")), /incident opened|Same recorded time/);
});

test("links retain their exact references when the comparison or revision has expired", async () => {
  let workspace = await linkMapping(await mappingChange());
  const link = workspace.changeLinks[0];
  for (let i = 0; i < 20; i++) {
    workspace = await updateConfig(workspace, { ...activeRevision(workspace).config, defaultPickupLocation: `Desk ${i}` });
    if (i < 18) continue;
    const table = timeline(await makeTechnicalReportHtml(workspace));
    assert.ok(table.includes(link.label) && table.includes(link.revisionId) && table.includes(link.revisionDigest));
    assert.doesNotMatch(table, /Mapping version|Default pickup/);
    assert.equal(table.includes("revision body retired"), i === 19);
  }
});
