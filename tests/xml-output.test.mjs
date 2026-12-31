import assert from "node:assert/strict";
import { File } from "node:buffer";
import test from "node:test";
import { formatArchive, makeArchiveSchema } from "../app/archival-schemas.ts";
import { reviewImport } from "../app/lab-core.ts";
import { formatRecords } from "../app/record-formats.ts";
import { escapeXml } from "../app/xml-safety.ts";

const eadFormats = ["ead4", "ead3", "ead2002"];
const at = "2026-08-20T12:00:00.000Z";
const schema = makeArchiveSchema("dacs", "Community records", "SCHEMA-1", at);
function collection(title, id = "UNIT-1") {
  return {
    id, schemaId: schema.id, schemaVersion: schema.version,
    parentId: null, level: "collection", published: false, language: "en",
    values: { reference_code: "MS-1", title }, createdAt: at, updatedAt: at,
  };
}

test("XML 1.0 supports supplementary characters and XML whitespace while escaping markup", () => {
  const text = "\t\n\r \uD7FF\uE000\uFFFD\u{10000}𠮷\u{10FFFF}";
  assert.equal(escapeXml(text + "<&>\"'"), text + "&lt;&amp;&gt;&quot;&apos;");
  for (const code of [0, 8, 11, 12, 14, 31, 0xd800, 0xdfff]) {
    assert.throws(() => escapeXml("A" + String.fromCharCode(code) + "B"), /XML 1\.0 cannot represent U\+/);
  }
});

for (const hex of ["FFFE", "FFFF"]) {
  const title = "Papers " + String.fromCharCode(Number.parseInt(hex, 16));
  const error = { message: "XML 1.0 cannot represent U+" + hex + ". Remove that character or choose another format." };

  test("catalog XML rejects the whole batch for U+" + hex + " while JSON preserves the title", async () => {
    const file = new File(["id,title\nA,Correspondence\nB," + title + "\n"], "records.csv", { type: "text/csv" });
    const review = await reviewImport(file);
    assert.equal(review.blocked, false, review.summary);
    for (const format of ["dublin-core", "mods", "marcxml"]) {
      assert.throws(() => formatRecords(review.records, format), error, format);
    }
    assert.equal(JSON.parse(formatRecords(review.records, "laclab-json")).records[1].title, title);
  });

  test("EAD rejects U+" + hex + " while the schema package preserves the title", () => {
    const units = [collection(title)];
    for (const format of eadFormats) {
      assert.throws(() => formatArchive(schema, units, format), error, format);
    }
    assert.equal(JSON.parse(formatArchive(schema, units, "schema-package")).records[0].values.title, title);
  });
}

test("EAD explains how to keep archival IDs that cannot be used as XML names", () => {
  const units = [collection("Papers", "123:MS")];
  for (const format of eadFormats) {
    assert.throws(() => formatArchive(schema, units, format), /record IDs must start with a letter and use only letters.*Choose the schema package to keep the original IDs\./, format);
  }
  assert.equal(JSON.parse(formatArchive(schema, units, "schema-package")).records[0].id, "123:MS");
});
