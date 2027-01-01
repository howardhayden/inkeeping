import { validRequest } from "./batch-channel.ts";
import { stageBatch, type BatchReply, type BatchRequest } from "./batch-store.ts";

let batch: Awaited<ReturnType<typeof stageBatch>> | undefined;
let active = false;
let closed = false;
const send = (data: BatchReply) => self.postMessage(data);
self.onmessage = async ({ data }: MessageEvent<BatchRequest>) => {
  if (closed) return;
  if (active || !validRequest(data, batch?.summary.recordCount ?? 0)) {
    closed = true;
    send({ kind: "error", message: "Unexpected catalog request. Choose the file again.", fatal: true });
    return;
  }
  active = true;
  try {
    if (data.kind === "start") {
      const start = performance.now();
      let last = 0;
      batch = await stageBatch(data.file, data.name, progress => {
        if (performance.now() - last > 120) {
          send({ kind: "progress", progress });
          last = performance.now();
        }
      });
      const { format, recordCount, missing } = batch.summary;
      send({ kind: "ready", summary: { format, recordCount, missing }, lastParseMs: Math.round(performance.now() - start) });
    } else if (batch && data.kind === "search") {
      send({ kind: "results", id: data.id, result: await batch.search(data.text, data.gaps, data.offset) });
    } else if (batch && data.kind === "select") {
      send({ kind: "selection", file: await batch.extract(data.ordinals) });
    }
  } catch (error) {
    const message = error instanceof DOMException
      ? error.name === "QuotaExceededError" ? "Browser storage is full. Free space or choose a smaller file." : "Could not read temporary browser storage. Try the original file again or use a smaller extract."
      : error instanceof Error ? error.message : "This batch could not be read.";
    closed = data.kind !== "select";
    send({ kind: "error", message, fatal: closed });
  } finally { active = false; }
};
