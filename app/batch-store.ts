import { scanBatch, SELECTION_LIMIT, WINDOW_SIZE, type BatchPreview, type BatchProgress, type BatchRow, type BatchSummary } from "./batch-parser.ts";

const PREFIX = "in-keeping-stage-";
const encoder = new TextEncoder();

export function batchName() {
  return PREFIX + Date.now() + "-" + crypto.randomUUID();
}

export function removeBatch(name: string) {
  // A browser can withdraw storage access mid-session. The worker key is
  // discarded on termination even if deletion is no longer permitted.
  try { if (name.startsWith(PREFIX)) indexedDB.deleteDatabase(name); } catch { /* Clean up on a later scan. */ }
}

async function openStore(name: string): Promise<IDBDatabase> {
  // An abnormal exit may leave encrypted pages without their one-use key.
  // Never close another tab's live connection to finish a cleanup.
  if (indexedDB.databases) {
    for (const db of await indexedDB.databases().catch(() => [])) {
      if (!db.name?.startsWith(PREFIX)) continue;
      const stamp = Number(db.name.slice(PREFIX.length).split("-")[0]);
      if (stamp > 0 && stamp < Date.now() - 86_400_000) removeBatch(db.name);
    }
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("pages");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

type Page = { iv: Uint8Array<ArrayBuffer>; encrypted: ArrayBuffer };
export type BatchResult = { offset: number; count: number; rows: BatchPreview[]; all?: number[] };

export async function stageBatch(file: File, name: string, progress: (value: BatchProgress) => void) {
  const db = await openStore(name);
  const index: string[] = [];
  const missing: number[] = [];
  const starts: number[] = [];
  let summary: BatchSummary;
  let key: CryptoKey;
  try {
    // Keys stay in this dedicated worker and never enter browser storage.
    key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    summary = await scanBatch(file, async rows => {
      const start = rows[0].ordinal;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: encoder.encode(String(start)) }, key, encoder.encode(JSON.stringify(rows)),
      );
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("pages", "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        tx.objectStore("pages").add({ iv, encrypted }, start);
      });
      starts.push(start);
      for (const row of rows) {
        index.push([row.title.slice(0, 256), row.reference.slice(0, 128)].join("\n").toLowerCase());
        if (!row.title || !row.reference) missing.push(row.ordinal);
      }
    }, progress);
  } catch (error) {
    db.close();
    removeBatch(name);
    throw error;
  }
  // Lookup by ordinal uses the page's first source number as its IDB key.
  // A very long row can shorten a page, so pages need not be equal in size.
  function pageFor(ordinal: number) {
    let left = 0, right = starts.length;
    while (left + 1 < right) {
      const middle = (left + right) >>> 1;
      if (starts[middle] <= ordinal) left = middle;
      else right = middle;
    }
    return starts[left];
  }
  let cached: { start: number; rows: BatchRow[] } | undefined;
  async function read(ordinal: number) {
    if (!Number.isInteger(ordinal) || ordinal < 1 || ordinal > index.length) throw new Error("Record number outside the staged file.");
    const start = pageFor(ordinal);
    if (cached?.start !== start) {
      const page = await new Promise<Page>((resolve, reject) => {
        const request = db.transaction("pages").objectStore("pages").get(start);
        request.onsuccess = () => request.result ? resolve(request.result) : reject(new Error("A staged page is missing. Choose the file again."));
        request.onerror = () => reject(request.error);
      });
      const bytes = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: page.iv, additionalData: encoder.encode(String(start)) }, key, page.encrypted,
      );
      cached = { start, rows: JSON.parse(new TextDecoder().decode(bytes)) };
    }
    return cached.rows[ordinal - start];
  }

  let query = "", gapsOnly = false, matches: number[] | undefined;
  async function search(text: string, gaps: boolean, offset: number): Promise<BatchResult> {
    const term = text.trim().normalize("NFC").toLowerCase();
    if (term !== query || gaps !== gapsOnly) {
      query = term;
      gapsOnly = gaps;
      matches = gaps ? missing : undefined;
      if (term) {
        if (matches) matches = matches.filter(n => index[n - 1].includes(term));
        else {
          matches = [];
          for (let i = 0; i < index.length; i++) if (index[i].includes(term)) matches.push(i + 1);
        }
      }
    }
    const ids = matches;
    const count = ids?.length ?? index.length;
    const rows: BatchPreview[] = [];
    for (let i = offset; i < Math.min(offset + WINDOW_SIZE, count); i++) {
      const { ordinal, title, reference } = await read(ids ? ids[i] : i + 1);
      rows.push({ ordinal, title, reference });
    }
    const all = count <= SELECTION_LIMIT ? ids ?? Array.from({ length: count }, (_, i) => i + 1) : undefined;
    return { count, offset, rows, all };
  }

  async function extract(ordinals: number[]) {
    if (!ordinals.length || ordinals.length > SELECTION_LIMIT || new Set(ordinals).size !== ordinals.length) {
      throw new Error("Select between 1 and 1,000 distinct rows.");
    }
    const ext = summary.format.startsWith("MARC") ? "mrk" : summary.format === "TSV" ? "tsv" : "csv";
    const lines = summary.header ? [summary.header] : [];
    let bytes = encoder.encode(summary.header).length + (summary.header ? 1 : 0);
    for (const ordinal of [...ordinals].sort((a, b) => a - b)) {
      const { body } = await read(ordinal);
      bytes += encoder.encode(body).length + 1;
      if (bytes > 5 * 1024 * 1024) throw new Error("Selection exceeds 5 MiB. Select fewer rows.");
      lines.push(body);
    }
    const base = file.name.replace(/\.(?:mrc\.txt|[^.]+)$/i, "").slice(0, 90);
    const mime = { mrk: "text/plain", tsv: "text/tab-separated-values", csv: "text/csv" };
    return new File([lines.join("\n"), "\n"], `${base}.selection.${ext}`, { type: mime[ext] });
  }
  return { summary, search, extract, close() { db.close(); removeBatch(name); } };
}

export type BatchRequest =
  | { kind: "start"; file: File; name: string }
  | { kind: "search"; id: number; text: string; gaps: boolean; offset: number }
  | { kind: "select"; ordinals: number[] };
export type BatchReply =
  | { kind: "progress"; progress: BatchProgress }
  | { kind: "ready"; summary: Omit<BatchSummary, "header">; lastParseMs: number }
  | { kind: "results"; id: number; result: BatchResult }
  | { kind: "selection"; file: File }
  | { kind: "error"; message: string; fatal: boolean };
