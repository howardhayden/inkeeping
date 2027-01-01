import assert from "node:assert/strict";
import test from "node:test";
import "fake-indexeddb/auto";
import { scanBatch, WINDOW_SIZE } from "../app/batch-parser.ts";
import { batchName, stageBatch } from "../app/batch-store.ts";
import { reviewImport } from "../app/lab-core.ts";

function splitFile(input, name, width = 1) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let offset = 0;
  return { name, size: bytes.length, stream() {
    return new ReadableStream({
      pull(controller) {
        if (offset === bytes.length) return controller.close();
        const next = Math.min(bytes.length, offset + width);
        controller.enqueue(bytes.slice(offset, next));
        offset = next;
      },
    });
  } };
}

async function staged(t, file) {
  const result = await stageBatch(file, batchName(), () => {});
  t.after(result.close);
  return result;
}

test("quoted CSV streams over quote, CRLF and UTF-8 boundaries and enters standard review as a derived extract", async t => {
  const file = splitFile('\ufeffid,title,creators\r\nA,"The ""ocean"", new\rsnow",Caio\r\nB,Sa\u0303o Paulo,Anna\r\nC,,Marie', "table.csv");
  const batch = await staged(t, file);
  assert.equal(batch.summary.recordCount, 3);
  assert.equal(batch.summary.missing, 1);
  assert.deepEqual((await batch.search("", true, 0)).rows.map(r => r.ordinal), [3]);
  assert.equal((await batch.search("SÃO", false, 0)).rows[0].reference, "B");
  assert.equal((await batch.search("ocean", false, 0)).rows[0].title, 'The "ocean", new\rsnow');
  const selection = await batch.extract([2, 1]);
  assert.equal(selection.name, "table.selection.csv");
  const review = await reviewImport(selection);
  assert.equal(review.blocked, false, review.summary);
  assert.deepEqual(review.records.map(r => r.id), ["A", "B"]);
  await assert.rejects(batch.extract([1, 1]), /distinct rows/);
  await assert.rejects(batch.extract([5]), /outside/);
});

test("a KBART projection preserves typed IDs, literal formula prefixes, lists and quarantines unsafe URLs", async t => {
  const file = splitFile("publication_title\tpublication_type\tonline_identifier\ttitle_url\tfirst_author\tnotes\n" +
    "=Science\tserial\t1234-5679\thttps://example.org/one\tFirst; Last\tRead | later\n" +
    "Other\tmonograph\t\thttp://example.org/two\t\t", "journal.tsv", 3);
  const batch = await staged(t, file);
  assert.equal(batch.summary.format, "KBART");
  const review = await reviewImport(await batch.extract([1]));
  assert.equal(review.blocked, false, JSON.stringify(review.findings));
  const record = review.records[0];
  assert.equal(record.title, "=Science");
  assert.deepEqual(record.identifiers, [{ value: "1234-5679", scheme: "issn" }]);
  assert.deepEqual(record.creators, ["First; Last"]);
  assert.deepEqual(record.metadata.notes, ["Read | later"]);
  assert.deepEqual(record.links, ["https://example.org/one"]);
  assert.equal((await reviewImport(await batch.extract([2]))).blocked, true);
});

function marcRecord(id, title) {
  const fields = [["001", id], ["245", "10\x1fa" + title]];
  const base = 24 + fields.length * 12 + 1;
  let content = "", directory = "";
  for (const [tag, text] of fields) {
    directory += tag + String(Buffer.byteLength(text) + 1).padStart(4, "0") + String(Buffer.byteLength(content)).padStart(5, "0");
    content += text + "\x1e";
  }
  const size = base + Buffer.byteLength(content) + 1;
  return String(size).padStart(5, "0") + "nam a22" + String(base).padStart(5, "0") + " i 4500" + directory + "\x1e" + content + "\x1d";
}

test("binary MARC validates byte offsets before projecting a UTF-8 mnemonic extract", async t => {
  const title = "Économie $2 \\ archive";
  const content = marcRecord("A", title) + marcRecord("B", "Map");
  const batch = await staged(t, splitFile(content, "cases.mrc"));
  assert.equal(batch.summary.recordCount, 2);
  assert.equal((await batch.search("Éco", false, 0)).rows[0].title, title);
  const selection = await batch.extract([1, 2]);
  assert.equal(selection.name, "cases.selection.mrk");
  const review = await reviewImport(selection);
  assert.equal(review.blocked, false, JSON.stringify(review.findings));
  assert.deepEqual(review.records.map(r => r.title), [title, "Map"]);
  const mnemonic = await staged(t, splitFile(await selection.text(), "cases.mrk", 2));
  assert.equal(mnemonic.summary.recordCount, 2);
  assert.equal((await mnemonic.search("Map", false, 0)).rows[0].reference, "B");
  await assert.rejects(scanBatch(splitFile(content.slice(0, -1), "broken.mrc"), async () => {}, () => {}), /incomplete/);
  await assert.rejects(scanBatch(splitFile(content.replace("nam a", "nam  "), "legacy.mrc"), async () => {}, () => {}), /MARC-8/);
});

test("scan boundaries reject ambiguous, malformed and oversized data, including failures after staging starts", async () => {
  for (const [body, pattern] of [
    ["title,title\nBook,Title", /unique/], ["title,id\nBook", /cells/], ['title\n"Book', /unfinished/],
    ['title\n"Book"raw', /closing quote/], ["title\n\x01", /control/], ["title\n" + "a".repeat(8193), /8,192/],
    [new Uint8Array([65, 255]), /UTF-8/], ["title\n" + "Book\n".repeat(520) + "bad,row", /cells/],
  ]) {
    await assert.rejects(stageBatch(splitFile(body, "broken.csv", 256), batchName(), () => {}), pattern);
  }
  await assert.rejects(scanBatch({ name: "catalog.csv", size: 512 * 1024 * 1024 + 1 }, async () => {}, () => {}), /512 MiB/);
});

test("100k records stream into indexed pages, limit visible rows and extract across the full file", async t => {
  const lines = ["id,title"];
  for (let i = 1; i <= 100000; i++) lines.push("ID" + i + ",Catalog entry " + i);
  const source = new File([lines.join("\n")], "sample.csv");
  const progress = [];
  const batch = await stageBatch(source, batchName(), value => progress.push(value));
  t.after(batch.close);
  assert.equal(batch.summary.recordCount, 100000);
  assert.ok(progress.length >= 100);
  const window = await batch.search("", false, 511);
  assert.equal(window.rows.length, WINDOW_SIZE);
  assert.equal(window.rows[0].reference, "ID512");
  assert.equal(window.rows.at(-1).reference, "ID543");
  const match = await batch.search("entry 100000", false, 0);
  assert.equal(match.count, 1);
  assert.equal(match.rows[0].ordinal, 100000);
  const result = await reviewImport(await batch.extract([100000, 1, 25000]));
  assert.deepEqual(result.records.map(r => r.id), ["ID1", "ID25000", "ID100000"]);
  await assert.rejects(batch.extract(Array.from({ length: 1001 }, (_, index) => index + 1)), /1,000/);
});
