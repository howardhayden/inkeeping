import assert from "node:assert/strict";
import { File } from "node:buffer";
import test from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { applyImport, createBlankWorkspace, MAX_FILE_BYTES, MAX_RECORDS, reviewImport } from "../app/lab-core.ts";
import { readLegacyConversion } from "../app/legacy-conversion.ts";
import { conversionError, convertMetadata, readConversionFile } from "../app/metadata-conversion.ts";
import { EXCHANGE_FORMATS } from "../app/record-formats.ts";

globalThis.DOMParser = DOMParser;

// Examples of the export profiles in 8448f74 and 5de7470.
const dc = `<?xml version="1.0" encoding="UTF-8"?>
<collection xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:record>
    <dc:identifier>H:1</dc:identifier>
    <dc:title>Hâvre &amp; tide</dc:title>
    <dc:creator>Lou Bell</dc:creator>
    <dc:type>Book</dc:type>
    <dc:subject>Oceans</dc:subject>
    <dc:subject>Harbors</dc:subject>
    <dc:identifier>doi:10.5555/tide</dc:identifier>
    <dc:identifier>https://library.example.org/tide</dc:identifier>
  </dc:record>
</collection>`;
const csl = {
  id: "H:1", type: "book", title: "Hâvre & tide", author: [{ family: "Bell", given: "Lou" }], editor: [],
  issued: { "date-parts": [[2020, 3, 4]] }, DOI: "10.5555/tide", ISBN: "", ISSN: "",
};
const graph = {
  "@type": "Book", "@id": "urn:lacl:H:1", identifier: ["H:1", { "@type": "PropertyValue", propertyID: "doi", value: "10.5555/tide" }],
  name: "Hâvre & tide", author: [{ "@type": "Person", name: "Lou Bell" }], contributor: [], about: ["Oceans", "Harbors"],
};
const jsonld = (...records) => JSON.stringify({ "@context": "https://schema.org", "@graph": records });
const file = (data, name, type = "") => new File([data], name, { type });

async function read(input) {
  const current = await reviewImport(input);
  const upgraded = await readConversionFile(input);
  assert.equal(conversionError(upgraded), "");
  assert.equal(upgraded.digest, current.digest);
  assert.equal(upgraded.bytes, input.size);
  assert.equal(upgraded.filename, input.name);
  for (const record of upgraded.records) assert.equal(record.source.digest, current.digest);
  return upgraded;
}

test("old Dublin Core, CSL, and Schema.org writer profiles convert with original IDs and cannot be applied as workspace reviews", async () => {
  const workspace = await createBlankWorkspace();
  for (const input of [
    file(dc, "early.dc.xml", "application/xml"),
    file(JSON.stringify([csl]), "early.csl.json", "application/json"),
    file(jsonld(graph), "early.jsonld", "application/ld+json"),
  ]) {
    const result = await read(input);
    assert.equal((await reviewImport(input)).blocked, true);
    const converted = await reviewImport(convertMetadata(result, "laclab-json").file);
    assert.equal(converted.blocked, false, converted.summary);
    const [record] = converted.records;
    assert.equal(record.id, "H:1");
    assert.equal(record.title, "Hâvre & tide");
    assert.deepEqual(record.identifiers, [{ scheme: "doi", value: "10.5555/tide" }]);
    if (result.format === "csl-json") {
      assert.deepEqual(record.creators, ["Bell, Lou"]);
      assert.equal(record.metadata.issued, "2020-03-04");
    } else {
      assert.deepEqual(record.creators, ["Lou Bell"]);
      assert.deepEqual(record.metadata.subjects, ["Oceans", "Harbors"]);
    }
    if (result.format === "dcxml") assert.deepEqual(record.links, ["https://library.example.org/tide"]);
    for (const target of EXCHANGE_FORMATS) {
      const output = await readConversionFile(convertMetadata(result, target.value).file);
      assert.equal(conversionError(output), "", target.value);
      assert.equal(output.records[0].id, "H:1", target.value);
    }
    const rejected = await applyImport(workspace, result);
    assert.equal(rejected.audit.at(-1).outcome, "rejected");
    assert.equal(rejected.activeRevisionId, workspace.activeRevisionId);
  }
});

test("older Schema.org exports with a repeated link or transitional URN preserve the primary identity once", async () => {
  const url = "https://library.example.org/tide";
  const linked = { ...graph, "@id": url, url };
  const offline = { ...graph, "@id": "urn:in-keeping:H:2", identifier: ["H:2"], name: "Open water" };
  const input = file(jsonld(linked, offline), "early.json");
  assert.equal((await reviewImport(input)).blocked, false);
  const result = await read(input);
  assert.deepEqual(result.records.map(record => record.id), ["H:1", "H:2"]);
  assert.deepEqual(result.records[0].links, [url]);
  assert.deepEqual(result.records[1].identifiers, []);
});

test("only full writer profiles qualify for repair, with no partial batch or unrelated JSON/XML fallback", async () => {
  const text = JSON.stringify([csl]);
  for (const input of [
    file(text, "early.json", "application/xml"),
    file(text.replace('"ISBN":""', '"ISBN":"123","ISBN":""'), "duplicate.csl.json"),
    file(JSON.stringify([{ ...csl, ISBN: " " }]), "spaces.json"),
    file(JSON.stringify([{ ...csl, ISSN: null }]), "missing.json"),
    file(JSON.stringify([csl, { id: "H:2", title: "Elsewhere" }]), "mixed.json"),
    file(JSON.stringify([{ ...csl, doi: "other" }]), "alias.json"),
    file(JSON.stringify([{ ...csl, genre: "Book" }]), "modern.csl.json"),
    file(jsonld({ ...graph, "@id": "urn:lacl:H:2" }), "mismatch.jsonld"),
    file(jsonld({ ...graph, identifier: ["H:1", "H:2"] }), "ambiguous.jsonld"),
    file(jsonld(graph).replace("https://schema.org", "https://other.example.org"), "context.jsonld"),
    file(dc.replace("dc:record>", 'dc:record id="untrusted">'), "attribute.dc.xml"),
    file(dc.replace("Hâvre", "<dc:creator>nested</dc:creator>"), "nested.dc.xml"),
    file(dc.replace("Hâvre", '<x:title xmlns:x="urn:fake">nested</x:title>'), "foreign.dc.xml"),
    file(dc.replace("<collection", "<!DOCTYPE collection><collection"), "doctype.dc.xml"),
    file(dc.replace("<dc:record>", "mixed<dc:record>"), "text.dc.xml"),
    file(dc.replace("H:1", "not a safe id"), "bad.dc.xml"),
    file("id,title\na,Book\n", "book.csv"),
  ]) {
    const current = await reviewImport(input);
    assert.equal(await readLegacyConversion(input, current), current, input.name);
  }
});

test("conversion rechecks access links, identity, shape and original resource limits", async () => {
  for (const input of [
    file(dc.replace("library.example.org", "localhost"), "unsafe.xml"),
    file(JSON.stringify([{ ...csl, URL: "https://localhost/test" }]), "unsafe.json"),
    file(JSON.stringify([{ ...csl, author: Array(51).fill(csl.author[0]) }]), "oversized.json"),
    file(jsonld({ ...graph, "@id": "https://localhost/test", url: "https://localhost/test" }), "unsafe.jsonld"),
    file(jsonld(graph, graph), "duplicate.jsonld"),
    file(JSON.stringify(Array(MAX_RECORDS + 1).fill(csl)), "too-many.json"),
    file(JSON.stringify([csl]).padEnd(MAX_FILE_BYTES + 1), "too-large.json"),
  ]) {
    const result = await readLegacyConversion(input, await reviewImport(input));
    assert.ok(conversionError(result), input.name);
    assert.throws(() => convertMetadata(result, "csv"));
  }
});
