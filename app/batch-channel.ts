import { BATCH_LIMIT, SELECTION_LIMIT, WINDOW_SIZE, type BatchProgress } from "./batch-parser.ts";
import type { BatchReply, BatchRequest } from "./batch-store.ts";

// A session owns one dedicated worker. Both sides check the wire shape.
// Only the active operation can finish, with at most one newer query waiting.
const problem = "Catalog processing stopped. Choose the original file again or try a smaller extract.";
const sizeLimit = 512 * 1024 * 1024;
const scanDeadline = 10 * 60_000;
const inactivity = 45_000;
const formats = ["CSV", "TSV", "KBART", "MARC mnemonic", "MARC 21"];
const integer = (n: unknown, max: number, min = 0) => typeof n === "number" && Number.isSafeInteger(n) && n >= min && n <= max;
const text = (s: unknown, max: number) => typeof s === "string" && s.length <= max;
function keys(value: unknown, ...fields: string[]) {
  return value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === fields.length && fields.every(k => Object.hasOwn(value, k));
}
function ordinals(ids: number[], max: number) {
  return Array.isArray(ids) && ids.length <= SELECTION_LIMIT && Object.keys(ids).length === ids.length &&
    ids.every(n => integer(n, max, 1)) && new Set(ids).size === ids.length;
}
export function validRequest(data: BatchRequest, total: number) {
  switch (data?.kind) {
    case "start":
      return !total && keys(data, "kind", "file", "name") && data.file instanceof File &&
        integer(data.file.size, sizeLimit, 1) && text(data.name, 80) &&
        /^in-keeping-stage-\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(data.name);
    case "search":
      return total > 0 && keys(data, "kind", "id", "text", "gaps", "offset") &&
        integer(data.id, Number.MAX_SAFE_INTEGER, 1) && text(data.text, 128) &&
        typeof data.gaps === "boolean" && integer(data.offset, total);
    case "select":
      return total > 0 && keys(data, "kind", "ordinals") && ordinals(data.ordinals, total) && data.ordinals.length > 0;
    default: return false;
  }
}

export function validReply(data: BatchReply, request: BatchRequest, total: number) {
  switch (data?.kind) {
    case "progress": {
      const v = data.progress;
      return request.kind === "start" && keys(data, "kind", "progress") && keys(v, "bytes", "records") &&
        integer(v.bytes, request.file.size) && integer(v.records, BATCH_LIMIT);
    }
    case "ready": {
      const s = data.summary;
      return request.kind === "start" && keys(data, "kind", "summary", "lastParseMs") &&
        keys(s, "format", "recordCount", "missing") && formats.includes(s.format) &&
        integer(s.recordCount, BATCH_LIMIT, 1) && integer(s.missing, s.recordCount) && integer(data.lastParseMs, scanDeadline);
    }
    case "results": {
      const r = data.result;
      if (request.kind !== "search" || !keys(data, "kind", "id", "result") || data.id !== request.id ||
        !keys(r, "offset", "count", "rows", "all") || !integer(r.count, total) || r.offset !== request.offset ||
        !Array.isArray(r.rows) || r.rows.length !== Math.min(WINDOW_SIZE, Math.max(0, r.count - r.offset)) ||
        Object.keys(r.rows).length !== r.rows.length) return false;
      if (r.count <= SELECTION_LIMIT ? !r.all || !ordinals(r.all, total) || r.all.length !== r.count : r.all !== undefined) return false;
      return r.rows.every((row, i) => keys(row, "ordinal", "title", "reference") && integer(row.ordinal, total, 1) &&
        (!i || row.ordinal > r.rows[i - 1].ordinal) && (!r.all || row.ordinal === r.all[r.offset + i]) &&
        text(row.title, 256 * 1024) && text(row.reference, 256 * 1024));
    }
    case "selection":
      return request.kind === "select" && keys(data, "kind", "file") && data.file instanceof File &&
        integer(data.file.size, 5 * 1024 * 1024, 1) && /\.selection\.(csv|tsv|mrk)$/.test(data.file.name);
    case "error":
      return keys(data, "kind", "fatal", "message") && text(data.message, 512) && typeof data.fatal === "boolean" &&
        (data.fatal || request.kind === "select");
    default: return false;
  }
}

export function catalogChannel(worker: Worker, deliver: (result: BatchReply) => void, cleanup: () => void) {
  let active: BatchRequest | undefined, pending: BatchRequest | undefined;
  let last: BatchProgress = { bytes: 0, records: 0 };
  let total = 0, closed = false, started = 0;
  let timer: ReturnType<typeof setTimeout>;
  function stop() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    active = pending = undefined;
    worker.onmessage = worker.onerror = worker.onmessageerror = null;
    worker.terminate();
    cleanup();
  }
  function fail() {
    if (closed) return;
    stop();
    deliver({ kind: "error", message: problem, fatal: true });
  }
  function arm() {
    clearTimeout(timer);
    const remaining = started + scanDeadline - performance.now();
    timer = setTimeout(fail, Math.max(0, Math.min(inactivity, remaining)));
  }
  function postMessage(message: BatchRequest) {
    if (closed) return;
    if (!validRequest(message, total)) return fail();
    if (active) {
      if (message.kind === "start" || (pending?.kind === "select" && message.kind === "select")) return fail();
      if (pending?.kind !== "select") pending = message;
      return;
    }
    active = message;
    started = performance.now();
    arm();
    try { worker.postMessage(message); } catch { fail(); }
  }
  worker.onerror = worker.onmessageerror = fail;
  worker.onmessage = ({ data }: MessageEvent<BatchReply>) => {
    if (closed) return;
    if (!active || !validReply(data, active, total)) return fail();
    if (data.kind === "progress") {
      const p = data.progress;
      if (p.bytes < last.bytes || p.records < last.records) return fail();
      if (p.bytes === last.bytes && p.records === last.records) return;
      last = p;
      arm();
      deliver(data);
      return;
    }
    if (data.kind === "ready") {
      if (data.summary.recordCount < last.records) return fail();
      total = data.summary.recordCount;
    }
    clearTimeout(timer);
    active = undefined;
    if (data.kind === "error" && data.fatal) stop();
    deliver(data);
    if (pending && !closed) {
      const next = pending;
      pending = undefined;
      postMessage(next);
    }
  };
  return { postMessage, stop };
}
