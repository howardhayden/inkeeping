import assert from "node:assert/strict";
import { File } from "node:buffer";
import test from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { ARCHIVE_EXCHANGE_FORMATS, formatArchive, makeArchiveSchema } from "../app/archival-schemas.ts";
import { EXCHANGE_FORMATS, formatRecords } from "../app/record-formats.ts";
import {
  conversionError, convertMetadata, readConversionFile, sourceLabel, suggestedFormat,
} from "../app/metadata-conversion.ts";

globalThis.DOMParser = DOMParser;

const read = (text, name = "books.csv", type = "text/csv") => readConversionFile(new File([text], name, { type }));
const books = "id,title,creators,year,format\nA1,Études & études,Mira Chen,2019,Book\nA2,Open water,Jo Rivera,2021,Book\n";
const collection = "legacyId,parentId,identifier,title,levelOfDescription\nROOT,,MS40,Harbor plans,Collection\nMAP,ROOT,MS40-A,Quai côté sud,Item\n";

async function checkOutput(result, target, label) {
  const { file, text, note } = result;
  assert.equal(file.type, target.mime, label);
  assert.ok(file.name.endsWith(".converted." + target.extension), file.name);
  assert.ok(note.length > 0, label);
  assert.ok(text.length > 0, label);
  // Check bytes, including non-ASCII text and any serialized timestamps.
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), Buffer.from(text, "utf8"), label);
}

test("all 11 catalog readers and writers interoperate in all 121 directions", async () => {
  const seed = await read(books);
  assert.equal(conversionError(seed), "");
  const descriptions = review => review.records.map(row => [row.id, row.title, row.creators]);
  const expected = [["A1", "Études & études", ["Mira Chen"]], ["A2", "Open water", ["Jo Rivera"]]];
  assert.equal(new Set(EXCHANGE_FORMATS.map(item => item.value)).size, 11);
  for (const source of EXCHANGE_FORMATS) {
    const input = await read(formatRecords(seed.records, source.value), "catalog." + source.extension, source.mime);
    assert.equal(conversionError(input), "", source.label);
    assert.equal(sourceLabel(input), source.label);
    assert.deepEqual(descriptions(input), expected, source.label);
    for (const target of EXCHANGE_FORMATS) {
      const label = source.label + " → " + target.label;
      const result = convertMetadata(input, target.value);
      await checkOutput(result, target, label);
      const parsed = await readConversionFile(result.file);
      assert.equal(conversionError(parsed), "", label);
      assert.equal(sourceLabel(parsed), target.label, label);
      assert.deepEqual(descriptions(parsed), expected, label);
    }
  }
});

test("all six archival sources convert to every archival target, with DCTAP limited to the schema", async () => {
  const seed = await read(collection, "descriptions.csv");
  assert.equal(conversionError(seed), "");
  assert.equal(seed.format, "atom-csv");
  const sources = ARCHIVE_EXCHANGE_FORMATS.filter(item => item.value !== "dctap-csv");
  assert.equal(sources.length, 6);
  assert.equal(ARCHIVE_EXCHANGE_FORMATS.length, 7);
  for (const source of sources) {
    const text = formatArchive(seed.schema, seed.units, source.value);
    const input = await read(text, "harbor." + source.extension, source.mime);
    assert.equal(conversionError(input), "", source.label);
    assert.equal(sourceLabel(input), source.label);
    for (const target of ARCHIVE_EXCHANGE_FORMATS) {
      const label = source.label + " → " + target.label;
      const result = convertMetadata(input, target.value);
      await checkOutput(result, target, label);
      if (target.value === "dctap-csv") {
        assert.match(result.note, /schema only/i);
        assert.match(result.text, /^shapeID,shapeLabel,propertyID/);
        assert.match(result.text, /,reference_code,/);
        assert.doesNotMatch(result.text, /Quai côté sud|MS40-A/);
        continue;
      }
      const parsed = await readConversionFile(result.file);
      assert.equal(conversionError(parsed), "", label);
      assert.equal(sourceLabel(parsed), target.label, label);
      assert.deepEqual(parsed.units.map(row => [row.id, row.parentId, row.values.reference_code, row.values.title]), [
        ["ROOT", null, "MS40", "Harbor plans"], ["MAP", "ROOT", "MS40-A", "Quai côté sud"],
      ], label);
    }
  }
});

test("the selected record alone is serialized, with a safe name and no edits to the review", async () => {
  const source = await read(books, "../Reading room.csv");
  const before = structuredClone(source);
  assert.equal(suggestedFormat(source), "mods");
  const result = convertMetadata(source, "mods", 1);
  assert.equal(result.file.name, "Reading-room-2.converted.mods.xml");
  assert.doesNotMatch(result.text, /A1|Mira Chen/);
  const single = await readConversionFile(result.file);
  assert.deepEqual(single.records.map(row => row.id), ["A2"]);
  assert.equal(suggestedFormat(single), "csv");
  assert.deepEqual(source, before);
  for (const invalid of [-1, 0.5, 2, NaN]) {
    assert.throws(() => convertMetadata(source, "mods", invalid), /choose a record/i);
  }
  assert.throws(() => convertMetadata(source, "not-a-format"), /catalog format/i);
  assert.throws(() => convertMetadata(source, "ead4"), /catalog format/i);
});

test("shared ISBNs and warnings do not remove distinct copies or authorize workspace admission", async () => {
  const review = await read("id,title,identifiers\nONE,First copy,isbn:9780306406157\nTWO,Second copy,isbn:9780306406157\n");
  assert.ok(review.blocked);
  assert.ok(review.findings.some(item => item.code === "IDENTIFIER_DUPLICATE"));
  assert.equal(conversionError(review), "");
  const { text } = convertMetadata(review, "laclab-json");
  assert.deepEqual(JSON.parse(text).records.map(row => [row.id, row.identifiers[0].value]), [
    ["ONE", "9780306406157"], ["TWO", "9780306406157"],
  ]);
  assert.ok(review.blocked);

  const rows = Array.from({ length: 1000 }, (_, n) => "COPY-" + n + ",Volume " + n + ",Available");
  const many = await read("id,title,availability\n" + rows.join("\n"));
  assert.ok(many.findings.some(item => item.code === "WARNING_CAPACITY_EXCEEDED"));
  assert.equal(conversionError(many), "");
  assert.equal(JSON.parse(convertMetadata(many, "csl-json").text).length, 1000);
});

test("malformed and unsafe data still fail before conversion, including errors beside a shared ISBN", async () => {
  const mixed = await read("id,title,links,identifiers\nA,Book,https://localhost/private,isbn:9780306406157\nB,Copy,,isbn:9780306406157\n");
  assert.ok(mixed.findings.some(issue => issue.code === "IDENTIFIER_DUPLICATE"));
  assert.ok(mixed.findings.some(issue => issue.code === "URL_UNSAFE"));
  assert.match(conversionError(mixed), /unsafe access URL/i);
  for (const input of [
    mixed,
    await read(""),
    await read("title\nBook", "books.pdf", "application/pdf"),
    await read(books, "books.csv", "application/xml"),
    await read(Uint8Array.of(0xff)),
    await read("id,title\nSAME,One\nSAME,Two\n"),
    await read('{"id":"A","id":"B","title":"Overwritten"}', "books.csl.json", "application/json"),
    await read('<!DOCTYPE ead><ead/>', "collection.ead", "application/xml"),
    await read("legacyId,identifier,title,levelOfDescription\nROW,,Missing code,Collection\n", "archive.atom.csv"),
  ]) {
    assert.ok(conversionError(input), input.filename);
    assert.throws(() => convertMetadata(input, "units" in input ? "schema-package" : "csv"), Error, input.filename);
  }
});

test("privacy and spreadsheet guidance follows the chosen records and output", async () => {
  const review = await read("id,title,suppressed,public_visible\nR1,=2+2,true,false\nR2,Public title,false,true\n");
  assert.equal(conversionError(review), "");
  assert.match(convertMetadata(review, "mods").note, /1 hidden or suppressed record/i);
  assert.doesNotMatch(convertMetadata(review, "mods", 1).note, /hidden or suppressed/i);
  for (const format of ["csv", "tsv"]) {
    const result = convertMetadata(review, format);
    assert.match(result.note, /spreadsheet/i);
    assert.match(result.text, /'=2\+2/);
    const parsed = await readConversionFile(result.file);
    assert.equal(parsed.records[0].title, "=2+2");
    assert.equal(parsed.records[0].suppressed, true);
    assert.equal(parsed.records[0].publicVisible, false);
  }
});

test("archive conversion keeps hierarchy constraints", async () => {
  const archive = await read(collection, "harbor.atom.csv");
  const ead = await read(convertMetadata(archive, "ead3").text, "harbor.ead", "application/xml");
  assert.equal(ead.format, "ead3");
  assert.equal(suggestedFormat(ead), "schema-package");
  assert.throws(() => convertMetadata(archive, "csv"), /archival format/i);
  assert.throws(() => convertMetadata(archive, "ead4", 1), /archival format/i);
  const separateRoots = await read(collection.replace("MAP,ROOT,", "MAP,,"), "forest.atom.csv");
  assert.equal(conversionError(separateRoots), "");
  assert.throws(() => convertMetadata(separateRoots, "ead4"), /exactly one root/i);
  assert.equal(JSON.parse(convertMetadata(separateRoots, "schema-package").text).records.length, 2);
});

test("archival suggestions suit populated descriptions, empty schemas and agent profiles", async () => {
  const archive = await read(collection, "harbor.csv");
  const description = await readConversionFile(convertMetadata(archive, "schema-package").file);
  assert.equal(suggestedFormat(description), "atom-csv");
  const schema = makeArchiveSchema("blank", "Creators", "AUTH");
  const empty = await read(formatArchive(schema, [], "schema-package"), "empty.json", "application/json");
  assert.equal(conversionError(empty), "");
  assert.equal(suggestedFormat(empty), "dctap-csv");
  assert.match(convertMetadata(empty, suggestedFormat(empty)).text, /AUTH#description/);
  schema.recordType = "agent";
  const agent = {
    ...archive.units[0], schemaId: schema.id, schemaVersion: schema.version, level: "other",
    values: { reference_code: "AUTH-01", title: "Mira Chen" },
  };
  const profile = await read(formatArchive(schema, [agent], "schema-package"), "profiles.json", "application/json");
  assert.equal(conversionError(profile), "");
  assert.equal(suggestedFormat(profile), "schema-package");
  assert.equal(JSON.parse(convertMetadata(profile, suggestedFormat(profile)).text).records[0].values.title, "Mira Chen");
  assert.match(convertMetadata(profile, "dctap-csv").text, /AUTH#agent/);
  assert.throws(() => convertMetadata(profile, "atom-csv"), /descriptive record schemas/i);
});
