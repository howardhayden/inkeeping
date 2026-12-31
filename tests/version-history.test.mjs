import assert from "node:assert/strict";
import { File } from "node:buffer";
import test from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import {
  formatArchive, formatEadWithNotes, hasCustomEadValues, makeArchiveSchema, reviewArchiveImport,
} from "../app/archival-schemas.ts";
import {
  activeRevision, applyImport, createBlankWorkspace, DOCUMENT_OPTIONS, exportPacket, makeOperationalDocument,
  reviewImport, upsertArchiveSchema, upsertArchiveUnit,
} from "../app/lab-core.ts";
import { convertMetadata, readConversionFile } from "../app/metadata-conversion.ts";
import { formatRecords } from "../app/record-formats.ts";
import { blankIncidentTemplate, makeWorkingFile } from "../app/working-files.ts";

globalThis.DOMParser = DOMParser;

const at = "2026-11-01T00:00:00.000Z";

function archive(profile = "dacs") {
  const schema = makeArchiveSchema(profile, "Maps", "MAPS", at);
  for (const [id, kind, repeatable] of [
    ["checked", "boolean", false], ["count", "integer", false], ["ink", "text", true], ["history", "long-text", false],
  ]) {
    schema.fields.push({
      id, kind, repeatable, label: id, definition: "Local " + id, required: false, vocabulary: [],
      mappings: { ead: "", archivesSpace: "", atom: "", ric: "" },
    });
  }
  const root = {
    id: "ROOT", schemaId: schema.id, schemaVersion: schema.version, parentId: null,
    level: "collection", published: true, language: "en", createdAt: at, updatedAt: at,
    values: { title: "Coastal maps", reference_code: "MAP-1", checked: false, count: 0 },
  };
  const child = {
    ...root, id: "CHILD", parentId: root.id, level: "item", published: false,
    values: { title: "Shoreline", reference_code: "MAP-2", ink: ["Red & blue", "<sepia>"], history: "First line\nSecond line" },
  };
  if (profile === "dacs") root.values.note = ["Keep this existing note."];
  return { schema, units: [root, child] };
}

test("custom EAD notes are opt-in for standalone conversion and working files, retaining hierarchy and privacy in all three editions", async () => {
  const { schema, units } = archive();
  let workspace = await upsertArchiveSchema(await createBlankWorkspace(), schema);
  for (const unit of units) workspace = await upsertArchiveUnit(workspace, unit);
  const source = new File([formatArchive(schema, units, "schema-package")], "maps.archive-schema.json", { type: "application/json" });
  const review = await readConversionFile(source);
  assert.equal(review.blocked, false, review.summary);
  assert.equal(hasCustomEadValues(review.units), true);
  const before = JSON.stringify({ review, workspace });
  for (const format of ["ead4", "ead3", "ead2002"]) {
    const request = { kind: "archive", id: schema.id, format };
    assert.throws(() => convertMetadata(review, format), /cannot preserve custom field/);
    await assert.rejects(makeWorkingFile(workspace, request), /cannot preserve custom field/);
    const converted = convertMetadata(review, format, null, { customNotes: true });
    const working = await makeWorkingFile(workspace, { ...request, customNotes: true });
    for (const file of [converted.file, working.file]) {
      assert.equal(file.type, "application/xml");
      assert.match(await file.text(), /Red &amp; blue/);
      assert.match(await file.text(), /&lt;sepia&gt;/);
      const read = await reviewArchiveImport(file);
      assert.equal(read.blocked, false, read.summary);
      assert.equal(read.format, format);
      assert.equal(hasCustomEadValues(read.units), false);
      const [root, child] = read.units;
      assert.equal(root.published, true);
      assert.equal(child.published, false);
      assert.equal(child.parentId, root.id);
      assert.deepEqual(root.values.note, ["Keep this existing note.", "lacl:checked — false", "lacl:count — 0"]);
      assert.deepEqual(child.values.note, ["lacl:ink — Red & blue", "lacl:ink — <sepia>", 'lacl:history — "First line\\nSecond line"']);
    }
  }
  assert.equal(JSON.stringify({ review, workspace }), before);
  const lossless = await reviewArchiveImport(convertMetadata(review, "schema-package").file);
  assert.deepEqual(lossless.units, review.units);
});

test("note projection adds a missing note field only on the copy and rejects invalid input or an oversized projection", async () => {
  const { schema, units } = archive("blank");
  for (const value of [{ checked: false }, { count: 0 }]) {
    assert.equal(hasCustomEadValues([{ values: value }]), true);
  }
  const xml = formatEadWithNotes(schema, units, "ead4");
  const read = await reviewArchiveImport(new File([xml], "notes.ead4.xml", { type: "application/xml" }));
  assert.equal(read.blocked, false, read.summary);
  assert.deepEqual(read.units[0].values.note, ["lacl:checked — false", "lacl:count — 0"]);
  assert.equal(schema.fields.some(field => field.id === "note"), false);
  assert.equal(units[0].values.note, undefined);
  assert.throws(() => formatEadWithNotes(schema, units, "atom-csv"), /Choose an EAD format/);
  units[0].values.checked = "false";
  assert.throws(() => formatEadWithNotes(schema, units, "ead4"), /must be true or false/);
  units[0].values.checked = false;
  units[0].values.ink = Array(250).fill("Black");
  assert.throws(() => formatEadWithNotes(schema, units, "ead4"), /exceeds 250 values/);
});

async function catalog() {
  const csv = "id,title,creators,format,suppressed,public_visible\nBOOK-1,Études,Mira Chen,Book,false,true\nBOOK-2,Notes,Jo Rivera,Book,true,false\n";
  const review = await reviewImport(new File([csv], "books.csv", { type: "text/csv" }));
  assert.equal(review.blocked, false, review.summary);
  const workspace = await applyImport(await createBlankWorkspace("Catalog desk"), review, {
    decision: "admit-unverified", claimedOrigin: "direct-export", custodyNote: "Local test export.",
    actorRoleClaim: "Cataloger", rationale: "Testing local interchange.", policyReference: "TEST-001",
    atBrowser: at, timeBasis: "browser-clock-untrusted",
  });
  return { workspace, review };
}

function packetFields(records) {
  return records.map(({ source, ...fields }) => {
    assert.ok(source.digest);
    return fields;
  });
}

test("native and earlier LACL packets reopen from the workspace, record preview, and standalone converter", async () => {
  const { workspace, review } = await catalog();
  const revision = activeRevision(workspace);
  assert.equal(revision.records.length, 2);
  assert.equal(JSON.parse(exportPacket(workspace)).schema, "in-keeping/catalog-batch");
  assert.equal(JSON.parse(formatRecords(review.records, "laclab-json")).schema, "in-keeping/catalog-batch");
  for (const [layout, schema, suffix] of [
    ["current", "in-keeping/catalog-batch", ".in-keeping.json"],
    ["lacl", "library-access-continuity-lab", ".laclab.json"],
  ]) {
    const packet = await makeWorkingFile(workspace, { kind: "packet", layout });
    const preview = formatRecords([revision.records[1]], "laclab-json", layout);
    const single = await makeWorkingFile(workspace, { kind: "record", record: revision.records[1], format: "laclab-json", layout, preview });
    assert.equal(await single.file.text(), preview);
    const standalone = convertMetadata(review, "laclab-json", null, { layout });
    for (const { file } of [packet, single, standalone]) {
      assert.equal(file.type, "application/json");
      assert.ok(file.name.endsWith(suffix), file.name);
      const payload = JSON.parse(await file.text());
      assert.equal(payload.schema, schema);
      assert.equal(payload.kind, "catalog-batch");
      assert.equal(payload.version, 1);
      if (file === packet.file) {
        assert.equal(payload.provenance.label, workspace.name);
        assert.equal(payload.provenance.revision, revision.id);
      } else assert.equal(payload.provenance.revision, undefined);
      const expected = file === single.file ? [review.records[1]] : review.records;
      assert.deepEqual(payload.records, packetFields(expected));
      const reopened = await reviewImport(file);
      assert.equal(reopened.blocked, false, reopened.summary);
      assert.deepEqual(packetFields(reopened.records), payload.records);
      assert.ok(reopened.records.every(record => record.source.digest === reopened.digest && record.source.label === file.name));
    }
    await assert.rejects(makeWorkingFile(await createBlankWorkspace(), { kind: "packet", layout }), /at least one record/);
  }
});

test("the earliest packet uses only the original fields and never drops unsupported identifiers or formats", async () => {
  const { review, workspace } = await catalog();
  const converted = convertMetadata(review, "laclab-json", null, { layout: "basic" });
  assert.match(converted.note, /omit contributors/);
  const copy = await makeWorkingFile(workspace, { kind: "packet", layout: "basic" });
  const allowed = "id title creators year format identifiers links availability edition location suppressed publicVisible requestable".split(" ");
  for (const file of [copy.file, converted.file]) {
    const packet = JSON.parse(await file.text());
    assert.equal(packet.schema, "library-access-continuity-lab");
    assert.deepEqual(Object.keys(packet.records[0]), allowed);
    assert.equal(packet.records[1].suppressed, true);
    assert.equal(packet.records[1].publicVisible, false);
    const reopened = await reviewImport(file);
    assert.equal(reopened.blocked, false, reopened.summary);
    assert.deepEqual(reopened.records.map(item => item.id), ["BOOK-1", "BOOK-2"]);
  }
  const record = review.records[0];
  assert.throws(() => formatRecords([{ ...record, format: "Map" }], "laclab-json", "basic"), /Map/);
  assert.throws(() => formatRecords([{ ...record, identifiers: [{ scheme: "orcid", value: "0000-0001" }] }], "laclab-json", "basic"), /ORCID/);
  const large = { ...record, creators: Array(50).fill("a".repeat(512)) };
  assert.throws(() => formatRecords(Array(210).fill(large), "laclab-json", "basic"), /5 MiB/);
  assert.ok(JSON.parse(formatRecords([record], "laclab-json")).records[0].metadata);
});

test("only incident-bound documents have blank Markdown templates, separate from incident-specific output", async () => {
  const workspace = await createBlankWorkspace("Private staff workspace");
  const prompts = {
    "incident-ticket": ["Service and impact", "Status and priority", "Opened", "Owner", "Evidence", "Next action", "Activity and closure"],
    "vendor-escalation": ["Affected service", "Impact", "First observed", "Steps to reproduce", "Redacted evidence", "Requested response"],
    postmortem: ["Impact", "Timeline", "Contributing factors", "Recovery and evidence", "Follow-up actions", "Owners and due dates"],
  };
  for (const { value, label } of DOCUMENT_OPTIONS) {
    if (!Object.hasOwn(prompts, value)) {
      assert.throws(() => blankIncidentTemplate(value), /Choose an incident document/);
      continue;
    }
    assert.throws(() => makeOperationalDocument(workspace, value), /Select an incident/);
    const file = blankIncidentTemplate(value);
    assert.equal(file.name, "in-keeping-" + value + "-template.md");
    assert.equal(file.type, "text/markdown;charset=utf-8");
    const text = await file.text();
    assert.deepEqual(text.split("\n").filter(Boolean), [
      "# " + label, "Blank staff template. Remove personal and restricted information before sharing.",
      ...prompts[value].map(prompt => "## " + prompt),
    ]);
  }
});
