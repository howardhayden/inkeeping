import assert from "node:assert/strict";
import { File } from "node:buffer";
import test from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { reviewImport } from "../app/lab-core.ts";
import { exchangeFilename, exchangeMime, formatRecords } from "../app/record-formats.ts";

globalThis.DOMParser = DOMParser;
const namespace = "http://www.loc.gov/MARC21/slim";
const readXml = xml => reviewImport(new File([xml], exchangeFilename("Test batch", "marcxml"), { type: exchangeMime("marcxml") }));

test("MARCXML carries repeated identifiers, names and local suppression without interpreting text as markup", async () => {
  const source = await reviewImport(new File([
    "id,title,creators,contributors,format,identifiers,links,suppressed,public_visible\n",
    "R:1,Åland & <notes>,Béla|Clare,Mila,Book,isbn:9780306406157|isbn:9781861972712|issn:1234-5678|doi:10.5555/sample|local:L-05,https://example.org/?a=2&b=3,true,false\n",
    "R:2,Flight,Joanna,,Map,,,false,true\n",
  ], "input.csv", { type: "text/csv" }));
  assert.equal(source.blocked, false, source.summary);
  const [first, second] = source.records;
  first.metadata.notes = ['One "quote" & O’Connell\n</subfield><record> $a \\ $3', "Another"];
  const output = formatRecords([first, second], "marcxml");
  assert.match(output, /Åland &amp; &lt;notes&gt;/);
  assert.match(output, /<datafield tag="024" ind1="7" ind2=" "><subfield code="a">10\.5555\/sample<\/subfield><subfield code="2">doi<\/subfield>/);
  assert.doesNotMatch(output, /input\.csv|<notes>/);

  const doc = new DOMParser().parseFromString(output, "application/xml");
  assert.equal(doc.documentElement.localName, "collection");
  assert.equal(doc.documentElement.namespaceURI, namespace);
  assert.equal(doc.getElementsByTagNameNS(namespace, "record").length, 2);
  const result = await readXml(output);
  assert.equal(result.filename, "Test-batch.marcxml");
  assert.equal(exchangeMime("marcxml"), "application/xml");
  assert.equal(result.format, "marcxml");
  assert.equal(result.blocked, false, result.summary);
  assert.equal(result.records.length, 2);
  for (const [index, actual] of result.records.entries()) {
    const original = source.records[index];
    for (const key of ["id", "title", "creators", "contributors", "identifiers", "links", "format", "suppressed", "publicVisible"]) {
      assert.deepEqual(actual[key], original[key], key);
    }
    assert.deepEqual(actual.metadata.notes, original.metadata.notes);
  }
});

test("MARC mnemonic and XML use the same normalized fields with syntax-specific escaping", async () => {
  const original = '=LDR  00000nam a2200000 i 4500\n=001  TEST\n=245  00$aThe \\$5 voyage\n=720  \\\\$aA & B$ecreator\n=264  \\1$aOslo$bNorth$c2005\n';
  const source = await reviewImport(new File([original], "book.mrk", { type: "text/plain" }));
  assert.equal(source.blocked, false, source.summary);
  const mnemonic = formatRecords(source.records, "marc-text");
  assert.ok(mnemonic.startsWith(original));
  const xml = formatRecords(source.records, "marcxml");
  assert.match(xml, /The \$5 voyage/);
  assert.match(xml, /A &amp; B/);
  const imported = await readXml(xml);
  assert.equal(imported.blocked, false, imported.summary);
  assert.equal(formatRecords(imported.records, "marc-text"), mnemonic);
});

test("MARCXML accepts 512 data fields per record and still rejects excess fields or subfields", async () => {
  const field = count => '<datafield tag="590" ind1=" " ind2=" ">' + '<subfield code="a">Local</subfield>'.repeat(count) + "</datafield>";
  const read = tail => readXml(`<record xmlns="${namespace}"><leader>00000nam a2200000 i 4500</leader><datafield tag="245" ind1="0" ind2="0"><subfield code="a">Test</subfield></datafield>${tail}</record>`);
  const limit = await read(field(1).repeat(511));
  assert.equal(limit.blocked, false, limit.summary);
  for (const over of [field(1).repeat(512), field(1024)]) {
    const rejected = await read(over);
    assert.equal(rejected.blocked, true);
    assert.match(rejected.findings[0].detail, /exceeds field limits/);
  }
});
