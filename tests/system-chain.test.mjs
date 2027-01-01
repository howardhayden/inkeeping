import assert from "node:assert/strict";
import test from "node:test";
import "fake-indexeddb/auto";
import {
  activeRevision, checkRecords, createBlankWorkspace, createFixtureWorkspace, createIncidentFromFinding,
  linkChange, unlinkChange, makeOperationalDocument, MAX_CHANGE_LINKS, recordWorkspaceAction,
  rollbackTo, updateConfig, updateIncident, validateWorkspaceSnapshot, verifyAudit,
} from "../app/lab-core.ts";
import {
  affectedIds, chainDiagnostics, changedStages, describePath, findingStage, incidentStage,
  incidentTimeline, STAGES, upstreamPath,
} from "../app/system-chain.ts";
import { createLocalWorkspace, openLocalWorkspace, saveLocalWorkspace } from "../app/lab-storage.ts";
import { makeWorkspaceBackup, reviewWorkspaceBackup, WORKSPACE_BACKUP_MIME } from "../app/workspace-backups.ts";
import { makeTechnicalReportHtml, makePublicNoticeHtml } from "../app/report-documents.ts";

function choice(workspace, patch = {}) {
  const current = activeRevision(workspace);
  return { revisionId: current.id, revisionDigest: current.digest, incidentId: "ACL-02", stage: "normalize", report: true, ...patch };
}

test("all six stages reconcile open issues, distinct active records and missing IDs before paging", async () => {
  const sample = await createFixtureWorkspace();
  const issues = checkRecords(activeRevision(sample).records);
  const map = chainDiagnostics(sample, issues);
  assert.deepEqual(Object.keys(map), ["source", "normalize", "discovery", "request", "auth", "fulfillment"]);
  assert.deepEqual(STAGES.map((key) => map[key].health), ["blocked", "review", "blocked", "review", "blocked", "review"]);
  assert.deepEqual(STAGES.map((key) => map[key].count), [2, 1, 3, 2, 2, 1]);
  assert.deepEqual(STAGES.map((key) => map[key].findings.length), [1, 1, 2, 2, 0, 0]);
  assert.deepEqual(STAGES.map((key) => map[key].incidents.length), [0, 0, 3, 0, 2, 1]);
  assert.equal(map.discovery.blockers, 2);
  assert.equal(map.auth.blockers, 2);
  assert.equal(map.request.blockers, 0);
  assert.deepEqual(affectedIds(map.source.findings[0]), ["BIB-004102", "BIB-004103"]);
  const overflow = Array.from({ length: 150 }, (_, i) => ({ ...sample.incidents[0], id: `TEST-${i}`, recordId: i < 149 ? "BIB-00814" : "missing" }));
  const changed = chainDiagnostics({ ...sample, incidents: overflow }, issues);
  assert.equal(changed.auth.incidents.length, 150);
  assert.equal(changed.auth.count, 1);
  assert.equal(changed.auth.missing, 1);
  assert.equal(changed.fulfillment.health, "clear");
  const blank = chainDiagnostics(await createBlankWorkspace(), []);
  assert.ok(STAGES.every((key) => blank[key].health === "empty"));
});

test("same-field errors keep distinct occurrence keys, including repeated and differing values", async () => {
  const record = structuredClone(activeRevision(await createFixtureWorkspace()).records[0]);
  record.identifiers = ["10/x", "10/y", "10/x"].map((value) => ({ scheme: "doi", value }));
  const issues = checkRecords([record]);
  assert.equal(new Set(issues.map((item) => item.id)).size, issues.length);
  assert.deepEqual(issues.filter((item) => item.code === "DOI_INVALID").map((item) => item.detail), ["10/x", "10/y", "10/x"]);
  assert.deepEqual(issues.slice(0, 2), checkRecords([record], 2));
});

test("incidents follow the original finding code, unaffected by language, owner and later repair", async () => {
  const sample = await createFixtureWorkspace();
  for (const finding of checkRecords(activeRevision(sample).records)) {
    const opened = await createIncidentFromFinding(sample, finding);
    const created = opened.incidents.at(-1);
    assert.equal(incidentStage({ ...created, title: "Auth / proxy" }), findingStage(finding));
  }
  assert.equal(incidentStage({ ...sample.incidents[0], service: "Unmapped" }), undefined);
  assert.equal(findingStage({ code: "constructor" }), undefined);
  let updated = sample;
  for (const id of ["ACL-01", "ACL-06"]) {
    updated = await updateIncident(updated, id, { state: "resolved", note: "Retest confirmed." });
  }
  assert.equal(chainDiagnostics(updated, []).auth.health, "clear");
  assert.equal(chainDiagnostics(updated, []).auth.incidents.length, 0);
  updated = await updateIncident(updated, "ACL-01", { state: "investigating" });
  assert.equal(chainDiagnostics(updated, []).auth.blockers, 1);
});

test("recent changes use actual deltas and explicit stage choices, never titles or proximity alone", async () => {
  let workspace = await createFixtureWorkspace();
  const start = activeRevision(workspace);
  assert.deepEqual(changedStages(start), []);
  let edited = structuredClone(start);
  edited.parentId = start.id;
  edited.label = "Proxy login issue";
  assert.deepEqual(changedStages(edited, start), []);
  edited.serviceRecords.find((item) => item.kind === "metadata-job").values.mapping_version = "v2";
  assert.deepEqual(changedStages(edited, start), ["normalize"]);
  edited = structuredClone(start);
  edited.parentId = start.id;
  edited.records[0].format = "Map";
  edited.records[1].publicVisible = false;
  assert.deepEqual(changedStages(edited, start), ["normalize", "discovery"]);
  for (let i = 0; i < 3; i++) workspace = await updateConfig(workspace, { ...start.config, proxyPrefix: `https://proxy.example.org/r${i}` });
  assert.deepEqual(chainDiagnostics(workspace, []).auth.recent.map((item) => item.revision.id), workspace.revisions.slice(-2).reverse().map((item) => item.id));
  assert.equal(chainDiagnostics(workspace, []).normalize.recent.length, 0);
  const linked = await linkChange(workspace, choice(workspace));
  assert.equal(chainDiagnostics(linked, []).normalize.recent[0].revision.id, workspace.activeRevisionId);
  assert.equal(chainDiagnostics(linked, []).auth.recent.length, 2);
  assert.equal(linked.revisions.length, workspace.revisions.length);
});

test("path and time use only the chosen change and incident, preserve equal times and avoid reversed causal arrows", async () => {
  const sample = await createFixtureWorkspace();
  const workspace = await linkChange(sample, choice(sample));
  const [, incident] = sample.incidents;
  assert.deepEqual(upstreamPath("normalize", incident), ["normalize", "discovery"]);
  assert.deepEqual(upstreamPath("discovery", incident), ["discovery"]);
  assert.deepEqual(upstreamPath("fulfillment", incident), []);
  assert.deepEqual(upstreamPath("auth", sample.incidents[2]), ["auth", "fulfillment"]);
  assert.equal(describePath(workspace.changeLinks[0], incident), "06 Changes → Normalize → Discovery");
  assert.doesNotMatch(describePath(workspace.changeLinks[0], sample.incidents[0]), /→/);
  const newer = await linkChange(workspace, choice(workspace, { incidentId: "ACL-01", stage: "auth" }));
  assert.deepEqual(incidentTimeline(incident, newer.changeLinks).map((item) => item.event), ["Incident opened", "Synthetic baseline"]);
  const same = { ...incident, openedAt: sample.createdAt, updatedAt: sample.createdAt };
  assert.equal(incidentTimeline(same, newer.changeLinks).length, 2);
});

test("a changed, missing, ambiguous, unscoped or forged link cannot pass the workspace and audit boundary", async () => {
  const sample = await createFixtureWorkspace();
  for (const patch of [{ stage: "metadata" }, { incidentId: "absent" }, { revisionId: "absent" }, { revisionDigest: "f".repeat(64) },
    { incidentId: null, report: false }, { report: "false" }]) {
    await assert.rejects(linkChange(sample, choice(sample, patch)));
  }
  const workspace = await linkChange(sample, choice(sample));
  assert.equal(sample.changeLinks, undefined);
  assert.equal(workspace.audit.length, sample.audit.length + 1);
  assert.equal(workspace.audit.at(-1).target, workspace.changeLinks[0].id);
  await assert.rejects(linkChange(workspace, choice(workspace)), /already linked/);
  await assert.rejects(unlinkChange(workspace, "wrong"), /no longer present/);
  await assert.rejects(linkChange({ ...sample, changeLinks: Array(MAX_CHANGE_LINKS).fill(workspace.changeLinks[0]) }, choice(sample)), /capacity/);
  for (const patch of [{ id: "changed" }, { retired: true }, { extra: true }, { linkedAt: "no" }, { label: "substituted" },
    { incidentId: "ACL-01" }, { stage: "discovery" }, { revisionId: "absent" }, { report: false }, { revisionDigest: "a".repeat(64) }]) {
    const changed = structuredClone(workspace);
    Object.assign(changed.changeLinks[0], patch);
    assert.equal(await verifyAudit(changed), false);
    await assert.rejects(validateWorkspaceSnapshot(await recordWorkspaceAction(changed, "Attempt to rebind")));
  }
  await assert.rejects(validateWorkspaceSnapshot({ ...workspace, changeLinks: [...workspace.changeLinks, ...workspace.changeLinks] }), /Duplicate change link/);
  assert.equal(await verifyAudit({ ...workspace, changeLinks: [] }), false);
});

test("history beyond 20 retains the exact revision and reference through restore, save, stale writer, backup and removal", async () => {
  const original = await createFixtureWorkspace();
  const created = await createLocalWorkspace(original);
  let workspace = await linkChange(original, choice(original));
  for (let i = 0; i < 20; i++) {
    workspace = await updateConfig(workspace, { ...activeRevision(original).config, defaultPickupLocation: `Desk ${i}` });
  }
  assert.equal(workspace.revisions.length, 21);
  assert.equal(workspace.changeLinks[0].retired, false);
  assert.equal(workspace.changeLinks[0].revisionDigest, activeRevision(original).digest);
  workspace = await rollbackTo(workspace, original.activeRevisionId);
  assert.equal(activeRevision(workspace).digest, activeRevision(original).digest);
  const updated = await saveLocalWorkspace(created.id, workspace, created.token);
  await assert.rejects(saveLocalWorkspace(created.id, original, created.token), /another tab/);
  const opened = await openLocalWorkspace(created.id);
  assert.equal(opened.token, updated.token);
  assert.deepEqual(opened.workspace, workspace);
  const review = await reviewWorkspaceBackup(new File([await makeWorkspaceBackup(workspace)], "linked.json", { type: WORKSPACE_BACKUP_MIME }));
  assert.equal(review.blocked, false, review.summary);
  assert.deepEqual(review.workspace.changeLinks, workspace.changeLinks);
  const removed = await unlinkChange(review.workspace, workspace.changeLinks[0].id);
  assert.deepEqual(removed.changeLinks, []);
  assert.equal(removed.audit.at(-1).action, "Unlink change");
  assert.deepEqual(removed.incidents, original.incidents);
  await validateWorkspaceSnapshot(removed);
});

test("staff selection, report-only and incident-only links stay separate from public and vendor projections", async () => {
  let workspace = await createBlankWorkspace();
  workspace = await createIncidentFromFinding(workspace, { code: "FORMAT_CONFLICT", label: "Format issue", severity: "warning", detail: "Check rule." });
  const incidentId = workspace.incidents[0].id;
  const generated = "2026-12-21T11:17:03.000Z";
  const publicBefore = await makePublicNoticeHtml(workspace, generated);
  const hostile = '<svg onload="alert(1)">[unsafe](file:///private)';
  activeRevision(workspace).label = hostile;
  workspace = await recordWorkspaceAction(workspace, "Escaping fixture");
  workspace = await linkChange(workspace, choice(workspace, { incidentId, stage: "source", report: false }));
  const ticket = makeOperationalDocument(workspace, "incident-ticket", incidentId);
  assert.match(ticket, /Change timeline/);
  assert.match(ticket, /Source → Normalize/);
  assert.doesNotMatch(ticket, /<svg|\]\(file:/);
  assert.match(makeOperationalDocument(workspace, "postmortem", incidentId), /Change timeline/);
  assert.doesNotMatch(makeOperationalDocument(workspace, "vendor-escalation", incidentId), /Change timeline|unsafe/);
  assert.doesNotMatch(await makeTechnicalReportHtml(workspace), /id="change-timeline-caption"/);
  workspace = await linkChange(workspace, choice(workspace, { incidentId: null, stage: "auth" }));
  workspace = await linkChange(workspace, choice(workspace, { incidentId, stage: "normalize" }));
  const report = await makeTechnicalReportHtml(workspace);
  const section = report.split('id="change-timeline-caption"')[1].split("</table>")[0];
  assert.match(section, /Report only/);
  assert.match(section, /06 Changes → Normalize/);
  assert.doesNotMatch(section, /Source → Normalize|<svg/);
  assert.match(section, /&lt;svg/);
  assert.ok(section.includes(activeRevision(workspace).digest));
  const publicAfter = await makePublicNoticeHtml(workspace, generated);
  assert.equal(publicAfter, publicBefore);
  const broken = structuredClone(workspace);
  broken.changeLinks[0].stage = "auth";
  assert.match(await makeTechnicalReportHtml(broken), /Change links withheld/);
  await assert.rejects(makePublicNoticeHtml(broken), /validation failed/);
});

test("the exact link capacity remains readable and an unlink frees one place", async () => {
  let workspace = await createBlankWorkspace("Capacity");
  workspace = await createIncidentFromFinding(workspace, { code: "TITLE_MISSING", label: "No title", severity: "error", detail: "Check input." });
  const incident = workspace.incidents[0];
  const incidents = Array.from({ length: Math.ceil(MAX_CHANGE_LINKS / STAGES.length) }, (_, i) => ({ ...incident, id: `INC-${i}` }));
  workspace = await recordWorkspaceAction({ ...workspace, incidents }, "Capacity fixture");
  for (let index = 0; index < MAX_CHANGE_LINKS; index++) {
    const stage = STAGES[index % STAGES.length];
    const incidentId = incidents[Math.floor(index / STAGES.length)].id;
    workspace = await linkChange(workspace, choice(workspace, { stage, incidentId }));
  }
  await validateWorkspaceSnapshot(workspace);
  assert.equal(workspace.changeLinks.length, MAX_CHANGE_LINKS);
  const reportOnly = choice(workspace, { incidentId: null });
  await assert.rejects(linkChange(workspace, reportOnly), /capacity/);
  const freed = await unlinkChange(workspace, workspace.changeLinks[0].id);
  await validateWorkspaceSnapshot(await linkChange(freed, reportOnly));
});

import { matchParts, prepareSearch } from "../app/workspace-search.ts";
import { STAGE_NAME } from "../app/system-chain.ts";

async function searchFixture() {
  const workspace = await createFixtureWorkspace();
  const records = activeRevision(workspace).records;
  const findings = checkRecords(records);
  const catalog = records.map(row => ({
    kind: "record", label: row.title, id: row.id, hint: row.id, context: row.location,
    fields: {
      location: [row.location], format: [row.format], creator: row.creators,
      identifier: row.identifiers.map(({ scheme, value }) => `${scheme} ${value}`),
      status: [row.suppressed ? "suppressed" : "unsuppressed", row.publicVisible ? "public" : "hidden",
        row.requestable ? "requestable" : "not requestable"],
      availability: [row.availability],
      finding: findings.filter(f => affectedIds(f).includes(row.id)).flatMap(f => [f.label, f.code]),
    },
  }));
  const cases = workspace.incidents.map(entry => ({
    kind: "incident", label: entry.title, id: entry.id, hint: entry.id,
    context: records.find(row => row.id === entry.recordId)?.title,
    fields: { record: entry.recordId ? [entry.recordId] : [], stage: [STAGE_NAME[incidentStage(entry)]],
      priority: [entry.severity], state: [entry.state], service: [entry.service] },
  }));
  return [...catalog, ...cases];
}

const searchIds = (search, query) => search(query).map(({ item }) => item.id);

test("Find ranks views and task registers, preserves source order and keeps every match reachable", () => {
  const items = [
    { kind: "view", label: "Changes", id: "changes", hint: "06" },
    { kind: "incident", label: "Renewal failed", id: "ACL-06", hint: "ACL-06" },
    { kind: "register", label: "Electronic Resources", id: "electronic-resources", hint: "Services", keywords: "subscriptions renewals licenses" },
    ...Array.from({ length: 30 }, (_, i) => ({ kind: "service", label: `Journal ${i}`, id: `SRV-${i}`, hint: `SRV-${i}`, keywords: "subscriptions renewals" })),
  ];
  let reads = 0;
  Object.defineProperty(items[1], "fields", { get() { reads++; return {}; } });
  const search = prepareSearch(items);
  assert.deepEqual(search(" ").map(hit => hit.item), items);
  assert.equal(reads, 0);
  assert.deepEqual(searchIds(search, "06"), ["changes"]);
  assert.equal(searchIds(search, "Changes")[0], "changes");
  for (const term of ["subscription", "renewal"]) assert.equal(searchIds(search, term)[0], "electronic-resources");
  assert.equal(searchIds(search, "journal").at(-1), "SRV-29");
  assert.ok(reads > 0);
});

test("Find preserves exact references, copy differences and explicit links to the catalog", async () => {
  const data = await searchFixture();
  const search = prepareSearch(data);
  for (const row of data) {
    for (let length = 1; length <= row.label.length; length++) {
      const prefix = row.label.slice(0, length);
      assert.ok(searchIds(search, prefix).includes(row.id), prefix);
    }
  }
  const tidal = ["BIB-004102", "BIB-004103"];
  for (const term of ["Tidal records of the inland sea", "ISBN 978-0-306-40615-7", "isbn:9780306406157", "9780306406157"]) {
    assert.deepEqual(searchIds(search, term), tidal, term);
  }
  assert.deepEqual(searchIds(search, "https://doi.org/10.5555/in-keeping.2026.0001"), ["BIB-00814"]);
  assert.deepEqual(searchIds(search, "Coastal adaptation and working harbors"), ["BIB-00814", "ACL-01"]);
  assert.deepEqual(searchIds(search, "BIB 00814"), ["BIB-00814", "ACL-01"]);
  assert.deepEqual(searchIds(search, "BIB-00814 and BIB-009921"), ["BIB-00814", "BIB-009921"]);
  assert.equal(searchIds(search, "ACL-")[1], "ACL-02");
  assert.deepEqual(searchIds(search, "ACL 02"), ["ACL-02"]);
  assert.deepEqual(searchIds(search, "ACL-20"), []);
  assert.deepEqual(searchIds(search, "ISBN 978-0-306-40615-8"), []);
  assert.equal(search("isbn:9780306406157")[0].reason, "ISBN 9780306406157");
  const mixed = prepareSearch([{ kind: "record", id: "xxx", label: "Local title", hint: "xxx",
    fields: { identifier: ["local 9780306406157", "isbn 9780306406158", "oclc 123456789"] } }]);
  assert.deepEqual(searchIds(mixed, "isbn:9780306406157"), []);
  assert.deepEqual(searchIds(mixed, "identifier:9780306406157"), ["xxx"]);
  assert.deepEqual(searchIds(mixed, "oclc:123456789"), ["xxx"]);
  assert.deepEqual(searchIds(mixed, "identifier:978030640615"), []);
});

test("Find intersects natural questions, exact phrases, field constraints and exclusions without dropping unknown words", async () => {
  const search = prepareSearch(await searchFixture());
  for (const query of ["Which books by A. K. Bell are in the Annex?", "Books in the Annex", 'creator:"A. K. Bell" location:Annex',
    '"inland sea" AND -status:suppressed', "kind:record requestable", 'author:Bell -"Special Collections"']) {
    assert.deepEqual(searchIds(search, query), ["BIB-004103"], query);
  }
  assert.deepEqual(searchIds(search, "suppressed but public"), ["BIB-004102"]);
  assert.deepEqual(searchIds(search, "available but not requestable"), ["BIB-000287", "BIB-004102"]);
  assert.deepEqual(searchIds(search, "finding:FORMAT_CONFLICT"), ["BIB-102884"]);
  assert.equal(search("finding:FORMAT_CONFLICT")[0].reason, "Format conflicts with RDA fields");
  assert.equal(search("finding:FORMAT_CONFLICT")[0].finding, "Format conflicts with RDA fields");
  assert.deepEqual(searchIds(search, "duplicate identifiers"), ["BIB-004102", "BIB-004103"]);
  assert.deepEqual(searchIds(search, "duplicate record ids"), []);
  assert.deepEqual(searchIds(search, '"duplicate identifiers"'), []);
  assert.equal(search("author:Bell location:Annex")[0].reason, "A. K. Bell");
  assert.deepEqual(searchIds(search, "creator:Bell format:video"), []);
  assert.deepEqual(searchIds(search, "suppressed but public pelican"), []);
  assert.deepEqual(searchIds(search, '"tidal sea"'), []);
  assert.match(search("mina rao")[0].reason, /Mina Rao/);
});

test("Find distinguishes unresolved from literal open and returns changes only for recorded associations", async () => {
  const data = await searchFixture();
  const link = { kind: "change", id: "LINK-1", label: "Mapping edit", hint: "Aug 20",
    fields: { stage: ["Normalize"], incident: ["ACL-02"], report: ["Technical report"] } };
  const other = { kind: "change", id: "LINK-2", label: "Fix for ACL-02", hint: "Aug 20", fields: { incident: ["ACL-03"] } };
  const search = prepareSearch([...data, link, other]);
  for (const query of ["open high priority proxy incidents", "authentication incidents", "login problems",
    "Which remote access tickets are open?", "stage:authentication"]) {
    assert.deepEqual(searchIds(search, query), ["ACL-01", "ACL-06"], query);
  }
  const sentence = "open high priority proxy incidents";
  for (let i = 1; i <= sentence.length; i++) {
    assert.ok(searchIds(search, sentence.slice(0, i)).includes("ACL-01"), sentence.slice(0, i));
  }
  assert.equal(search("open high priority proxy incidents")[0].reason, "Auth / proxy · high priority · investigating");
  assert.deepEqual(searchIds(search, "discovery incidents without a record"), ["ACL-04", "ACL-05"]);
  assert.deepEqual(searchIds(search, "stage:proxy state:open"), []);
  assert.deepEqual(searchIds(search, "state:investigating severity:high"), ["ACL-01", "ACL-04", "ACL-06"]);
  assert.deepEqual(searchIds(search, "ACL-02"), ["ACL-02"]);
  assert.deepEqual(searchIds(search, "changes linked to ACL-02"), ["LINK-1"]);
  assert.deepEqual(searchIds(search, "kind:change report:technical"), ["LINK-1"]);
  assert.deepEqual(searchIds(prepareSearch([...data, other]), "changes linked to ACL-02"), []);
});

test("Find marks a conservative spelling fallback, protects codes, and ignores undeclared fields", () => {
  const item = { kind: "archive", id: "ARC-42", label: "Harbor plans", hint: "ARC-42",
    fields: { reference: ["BOX-005"], notes: ["internal note"], evidence: ["unpublished proof"] } };
  const search = prepareSearch([item]);
  for (const word of ["harobr", "harbr", "harbour"]) assert.equal(search(word)[0]?.approximate, true, word);
  assert.deepEqual(searchIds(search, "ref:BOX-005"), ["ARC-42"]);
  assert.deepEqual(searchIds(search, "BOX-050"), []);
  for (const query of ['"harobr"', "internal", "unpublished", "harbor " + "x".repeat(600), "harbor ".repeat(40)]) {
    assert.deepEqual(searchIds(search, query), []);
  }
  const exact = prepareSearch([item, { ...item, label: "Harbour views", id: "ARC-43" }]);
  assert.deepEqual(searchIds(exact, "harbour"), ["ARC-43"]);
});

test("Find highlighting preserves Unicode, literal punctuation and readable text without highlighting question framing", () => {
  const label = "The Côte d’Azur · café (2021) 📚";
  const parts = matchParts(label, "Which records are in the cote?");
  assert.equal(parts.map(part => part.text).join(""), label);
  assert.deepEqual(parts.filter(part => part.match).map(part => part.text), ["Côte"]);
  assert.deepEqual(matchParts("ACL-02", "ACL 02"), [{ text: "ACL-02", match: true }]);
  assert.deepEqual(matchParts("Café", "cafe"), [{ text: "Café", match: true }]);
  assert.deepEqual(matchParts("[.*]+(", "[.*]+("), [{ text: "[.*]+(", match: false }]);
});


test("a retired reference from an earlier rolling window survives new revisions", async () => {
  let old = await createFixtureWorkspace();
  old = await linkChange(old, choice(old));
  for (let i = 0; i < 20; i++) old = await updateConfig(old, { ...activeRevision(old).config, defaultPickupLocation: `Location ${i}` });
  const [first] = old.revisions.splice(0, 1);
  old.revisions[0].parentId = null;
  old.changeLinks[0].retired = true;
  old = await recordWorkspaceAction(old, "Legacy rotation fixture");
  await validateWorkspaceSnapshot(old);
  const next = await updateConfig(old, { ...activeRevision(old).config, defaultPickupLocation: "Main" });
  assert.equal(next.revisions.length, 21);
  assert.equal(next.changeLinks[0].revisionDigest, first.digest);
  assert.equal(next.changeLinks[0].retired, true);
  await validateWorkspaceSnapshot(next);
  await assert.rejects(rollbackTo(next, first.id), /not found/);
});
