import { protectSpreadsheetCell } from "./spreadsheet-safety.ts";

export const BATCH_LIMIT = 500_000;
export const SELECTION_LIMIT = 1_000;
export const WINDOW_SIZE = 32;
export type BatchPreview = { ordinal: number; title: string; reference: string };
export type BatchRow = BatchPreview & { body: string };
export type BatchFormat = "CSV" | "TSV" | "KBART" | "MARC mnemonic" | "MARC 21";
export type BatchSummary = { format: BatchFormat; recordCount: number; header: string; missing: number };
export type BatchProgress = { bytes: number; records: number };

const controls = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
const maxRecord = 256 * 1024;
const kbartHeader = "in_keeping_tabular_version,title,identifiers,links,creators,publisher,format,coverage,notes";
const quote = (cell: string) => /[\t,"\n\r]/.test(cell) ? '"' + cell.replaceAll('"', '""') + '"' : cell;

function projectKbart(headers: string[], cells: string[]) {
  const field = (key: string) => cells[headers.indexOf(key)] ?? "";
  const type = field("publication_type").trim().toLowerCase();
  const format = type === "monograph" ? "Online book" : type === "serial" ? "Serial" : "Other";
  const scheme = type === "monograph" ? "isbn" : type === "serial" ? "issn" : "local";
  const identifiers = [...new Set([field("print_identifier"), field("online_identifier")])]
    .filter(Boolean).map(value => ({ scheme, value }));
  if (field("title_id")) identifiers.push({ scheme: "local", value: field("title_id") });
  const list = (value: string) => JSON.stringify(value ? [value] : []);
  const coverage = [field("date_first_issue_online"), field("date_last_issue_online")];
  return [
    "1", field("publication_title"), JSON.stringify(identifiers), list(field("title_url")),
    list(field("first_author")), field("publisher_name"), format,
    coverage.some(Boolean) ? coverage.join(" / ") : "", list(field("notes")),
  ].map(value => quote(protectSpreadsheetCell(value))).join(",");
}

// Keep CSV state between decoded chunks, including a possible second double quote
// and the LF after a CR. A quoted field may span many lines and chunks.
function tableParser(summary: BatchSummary, separator: "," | "\t") {
  let fields: string[] = [], headers: string[] = [], value = "";
  let quoted = false, closed = false, afterCR = false;
  let title = -1, references: number[] = [], size = 0;
  function finishField() {
    if (fields.length >= 64) throw new Error("A row exceeds 64 columns.");
    fields.push(value);
    closed = false;
    value = "";
  }
  function finishRow() {
    finishField();
    const cells = fields;
    fields = [];
    size = 0;
    if (cells.length === 1 && !cells[0]) return;
    if (!headers.length) {
      headers = cells.map(v => v.trim().toLowerCase().replace(/[ -]+/g, "_"));
      if (headers.some(v => !v) || new Set(headers).size !== headers.length) throw new Error("Use unique, nonempty column headings.");
      if (headers.includes("publication_title")) {
        if (headers.includes("title")) throw new Error("The table has two possible title columns. Keep one.");
        summary.format = "KBART";
      }
      const kbart = summary.format === "KBART";
      title = headers.indexOf(kbart ? "publication_title" : "title");
      if (title < 0) throw new Error("Include a title column, or publication_title for KBART.");
      references = (kbart ? ["title_id", "online_identifier", "print_identifier"] : ["id", "identifiers"])
        .map(name => headers.indexOf(name)).filter(i => i >= 0);
      summary.header = kbart ? kbartHeader : cells.map(quote).join(separator);
      return;
    }
    if (cells.length !== headers.length) throw new Error(`Record ${summary.recordCount + 1} has ${cells.length} cells. Expected ${headers.length}.`);
    return {
      title: cells[title],
      reference: references.map(i => cells[i].trim()).filter(v => v && v !== "[]").join(" · "),
      body: summary.format === "KBART" ? projectKbart(headers, cells) : cells.map(quote).join(separator),
    };
  }
  return function* parse(chunk: string, end: boolean) {
    for (const ch of chunk) {
      if (afterCR) { afterCR = false; if (ch === "\n") continue; }
      if (++size > maxRecord) throw new Error("A record exceeds 256 Ki characters.");
      if (quoted) {
        if (ch === '"') { quoted = false; closed = true; }
        else value += ch;
      } else if (ch === "\n" || ch === "\r") {
        afterCR = ch === "\r";
        const row = finishRow();
        if (row) yield row;
      } else if (ch === separator) finishField();
      else if (ch === '"') {
        if (closed) value += '"';
        else if (value) throw new Error("Unexpected quote in an unquoted field.");
        quoted = true;
        closed = false;
      } else if (closed) throw new Error("Unexpected text after a closing quote.");
      else value += ch;
      if (value.length > 8192) throw new Error("A cell exceeds 8,192 characters.");
    }
    if (end) {
      if (quoted) throw new Error("A quoted field is unfinished.");
      const row = finishRow();
      if (row) yield row;
    }
  };
}

function marcPreview(body: string) {
  const title: string[] = [];
  let reference = "";
  for (const line of body.split("\n")) {
    if (!/^=(LDR|\d{3}) {2}/.test(line)) throw new Error("Expected MARC mnemonic field syntax.");
    if (line.startsWith("=001")) reference = line.slice(6);
    if (!line.startsWith("=245")) continue;
    for (const match of line.slice(8).matchAll(/\$[ab]((?:\\[\\$]|[^$\\]|\\(?![\\$]))*)/g)) {
      title.push(match[1].replace(/\\([\\$])/g, "$1"));
    }
  }
  return { body, title: title.join(" "), reference };
}

function mnemonicParser() {
  let carry = "", body = "";
  return function* parse(chunk: string, end: boolean) {
    const lines = (carry + chunk).split("\n");
    carry = end ? "" : lines.pop()!;
    if (carry.length > maxRecord) throw new Error("MARC line too long.");
    for (const raw of lines) {
      const line = raw.replace(/\r$/, "");
      if (!line || line.startsWith("=LDR  ")) {
        if (body) yield marcPreview(body);
        body = line;
      } else {
        if (!body) throw new Error("Each mnemonic record must start with =LDR.");
        body += "\n" + line;
      }
      if (body.length > maxRecord) throw new Error("MARC record too long.");
    }
    if (end && body) yield marcPreview(body);
  };
}

const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
function marc21(record: Uint8Array) {
  const leader = utf8.decode(record.subarray(0, 24));
  if (!/^\d{5}[ -~]{4}a22\d{5}[ -~]{3}4500$/.test(leader)) throw new Error("Expected a UTF-8 MARC 21 leader with a standard directory. Convert MARC-8 first.");
  const base = Number(leader.slice(12, 17));
  if (base < 37 || base >= record.length || (base - 25) % 12 || record[base - 1] !== 30 || record.at(-1) !== 29) {
    throw new Error("MARC directory or record terminator is invalid.");
  }
  const lines = ["=LDR  " + leader];
  let next = base;
  for (let i = 24; i < base - 1; i += 12) {
    const entry = utf8.decode(record.subarray(i, i + 12));
    if (!/^\d{12}$/.test(entry)) throw new Error("Invalid MARC directory entry.");
    const tag = entry.slice(0, 3);
    const start = base + Number(entry.slice(7));
    const end = start + Number(entry.slice(3, 7));
    if (start !== next || end <= start || end >= record.length || record[end - 1] !== 30) throw new Error("Invalid or nonsequential MARC field offsets.");
    next = end;
    let text = utf8.decode(record.subarray(start, end - 1));
    if (Number(tag) >= 10) {
      if (!/^[ a-zA-Z0-9]{2}\x1f/.test(text)) throw new Error("Expected two MARC indicators and a subfield.");
      text = text.replace(/[\\$]/g, "\\$&").replaceAll("\x1f", "$");
    }
    if (controls.test(text) || /[\n\r]/.test(text)) throw new Error("A MARC field contains unsupported controls.");
    lines.push(`=${tag}  ${text}`);
  }
  if (next !== record.length - 1) throw new Error("MARC directory does not cover every field.");
  return marcPreview(lines.join("\n"));
}

// ISO 2709 lengths and offsets are bytes, never decoded character counts.
function binaryParser() {
  let carry = new Uint8Array(0);
  return function* parse(chunk: Uint8Array, end: boolean) {
    const buffer = new Uint8Array(carry.length + chunk.length);
    buffer.set(carry);
    buffer.set(chunk, carry.length);
    let offset = 0;
    while (offset + 5 <= buffer.length) {
      const prefix = utf8.decode(buffer.subarray(offset, offset + 5));
      if (!/^\d{5}$/.test(prefix) || Number(prefix) < 38) throw new Error("Invalid MARC record length.");
      const next = offset + Number(prefix);
      if (next > buffer.length) break;
      yield marc21(buffer.subarray(offset, next));
      offset = next;
    }
    carry = buffer.slice(offset);
    if (end && carry.length) throw new Error("The last MARC record is incomplete.");
  };
}

function fileFormat(name: string): BatchFormat {
  if (/\.csv$/i.test(name)) return "CSV";
  if (/\.tsv$/i.test(name)) return "TSV";
  if (/\.kbart$/i.test(name)) return "KBART";
  if (/\.(?:mrk|mrc\.txt)$/i.test(name)) return "MARC mnemonic";
  if (/\.mrc$/i.test(name)) return "MARC 21";
  throw new Error("Choose a CSV, TSV, KBART, MRK or MRC file.");
}

export async function scanBatch(
  file: File,
  write: (rows: BatchRow[]) => Promise<void>,
  progress: (value: BatchProgress) => void,
): Promise<BatchSummary> {
  if (!file.size || file.size > 512 * 1024 * 1024) throw new Error("Use a nonempty file up to 512 MiB.");
  const summary: BatchSummary = { format: fileFormat(file.name), recordCount: 0, missing: 0, header: "" };
  const binary = summary.format === "MARC 21" ? binaryParser() : null;
  const parse = summary.format === "MARC mnemonic" ? mnemonicParser() : tableParser(summary, summary.format === "CSV" ? "," : "\t");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const reader = file.stream().getReader();
  let rows: BatchRow[] = [], size = 0, bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      bytes += value?.length ?? 0;
      const text = binary ? "" : decoder.decode(value, { stream: !done });
      if (controls.test(text)) throw new Error("The table contains control characters.");
      for (const row of binary ? binary(value ?? new Uint8Array(), done) : parse(text, done)) {
        if (++summary.recordCount > BATCH_LIMIT) throw new Error("Split files over 500,000 records into smaller batches.");
        const title = row.title.trim().normalize("NFC"), reference = row.reference.trim().normalize("NFC");
        if (!title || !reference) summary.missing++;
        rows.push({ ordinal: summary.recordCount, title, reference, body: row.body });
        size += row.body.length;
        if (rows.length >= 512 || size >= 256 * 1024) {
          await write(rows);
          size = 0;
          rows = [];
          progress({ bytes, records: summary.recordCount });
        }
      }
      if (done) break;
    }
    if (!summary.recordCount) throw new Error("No data records found.");
    if (rows.length) await write(rows);
    return summary;
  } catch (error) {
    await reader.cancel().catch(() => {});
    if (error instanceof TypeError) throw new Error("Could not read this file as UTF-8.", { cause: error });
    throw error;
  } finally {
    reader.releaseLock();
  }
}
