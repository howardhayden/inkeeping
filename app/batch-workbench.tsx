import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { SELECTION_LIMIT, WINDOW_SIZE, type BatchProgress, type BatchSummary } from "./batch-parser.ts";
import { catalogChannel } from "./batch-channel.ts";
import { batchName, removeBatch, type BatchReply, type BatchRequest, type BatchResult } from "./batch-store.ts";
import { useDialogLeaving } from "./dialog-presence";
import { ListSearch } from "./search-fields";
import { focusWhenScrollable } from "./keyboard";
import "./batch-workbench.css";

type Props = {
  file?: File;
  disabled?: boolean;
  onReview: (file: File) => void;
  onParsed?: (stats: { recordCount: number; lastParseMs: number; format: string }) => void;
};

export function BatchWorkbench({ file, disabled, onReview, onParsed }: Props) {
  const [source, setSource] = useState({ file, input: file, serial: 0 });
  const panel = useRef<HTMLDetailsElement>(null);
  // An external drop and an internal file choice both start a new session.
  if (source.input !== file) setSource({ file, input: file, serial: source.serial + 1 });
  function choose(next?: File) {
    setSource({ file: next, input: file, serial: source.serial + 1 });
    if (!next) panel.current?.querySelector("summary")?.focus();
  }
  return <details ref={panel} className="import-formats batch" open={Boolean(source.file)}>
    <summary>Inspect a large catalog</summary>
    <p>CSV, TSV, KBART or UTF-8 MARC (.mrk, .mrc) · up to 500,000 records and 512 MiB. Closing import clears this temporary local index.</p>
    <label className="choose-file">
      <span>{source.file ? "Replace catalog…" : "Choose large catalog…"}</span>
      <input type="file" aria-label="Choose large catalog" accept=".csv,.tsv,.kbart,.mrk,.mrc,.mrc.txt"
        disabled={disabled} onChange={event => {
          const next = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (next) choose(next);
        }} />
    </label>
    {source.file && <BatchSession key={source.serial} file={source.file} disabled={disabled}
      onParsed={onParsed} onClear={() => choose()} onReview={selection => {
        if (panel.current) panel.current.open = false;
        onReview(selection);
      }} />}
  </details>;
}

// Five visible rows plus overscan. Cap the physical track independently so
// half a million items fit even in engines with a low CSS height ceiling.
const visible = 5;
const rowRem = 3.25;
const trackLimit = 50_000;
const empty: BatchResult = { count: 0, rows: [], offset: 0 };
const count = (n: number) => n.toLocaleString("en-US");

function BatchSession({ file, disabled, onReview, onParsed, onClear }: Props & { file: File; onClear: () => void }) {
  const [progress, setProgress] = useState<BatchProgress>({ bytes: 0, records: 0 });
  const [summary, setSummary] = useState<Omit<BatchSummary, "header">>();
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [gaps, setGaps] = useState(false);
  const [selected, setSelected] = useState(new Set<number>());
  const [result, setResult] = useState(empty);
  const [extracting, setExtracting] = useState(false);
  const [active, setActive] = useState(0);
  const [top, setTop] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const worker = useRef<ReturnType<typeof catalogChannel> | null>(null);
  const request = useRef(0);
  const id = useId();
  const leaving = useDialogLeaving();
  const locked = disabled || extracting || leaving;
  const offset = Math.max(0, Math.floor(top / 8) * 8 - 8);
  const track = Math.min(result.count, trackLimit);
  const renderTop = result.count > trackLimit
    ? top * (track - visible) / (result.count - visible) + result.offset - top
    : result.offset;

  const receive = useEffectEvent((reply: BatchReply) => {
    if (leaving) return;
    switch (reply.kind) {
      case "progress": setProgress(reply.progress); break;
      case "ready":
        setSummary(reply.summary);
        onParsed?.({ format: reply.summary.format, recordCount: reply.summary.recordCount, lastParseMs: reply.lastParseMs });
        break;
      case "results": if (reply.id === request.current) setResult(reply.result); break;
      case "selection": setExtracting(false); onReview(reply.file); break;
      case "error":
        setExtracting(false);
        setError(reply.message);
        if (reply.fatal) setSummary(undefined);
        break;
    }
  });

  useEffect(() => {
    if (leaving) return;
    let disposed = false;
    let name = "";
    function stop() {
      disposed = true;
      worker.current?.stop();
      worker.current = null;
    }
    function failed() {
      if (disposed) return;
      receive({ kind: "error", fatal: true, message: "Temporary catalog storage or workers are unavailable. Try a smaller file through Choose a file." });
      stop();
    }
    try {
      if (!globalThis.indexedDB || !globalThis.crypto?.subtle) throw new Error();
      name = batchName();
      const job = new Worker(new URL("./batch.worker.ts", import.meta.url), { type: "module" });
      worker.current = catalogChannel(job, data => {
        if (!disposed) receive(data);
      }, () => removeBatch(name));
      worker.current.postMessage({ kind: "start", file, name });
    } catch {
      queueMicrotask(failed);
    }
    return stop;
  }, [file, leaving]);

  useEffect(() => {
    if (!summary) return;
    const id = ++request.current;
    const timer = setTimeout(() => {
      worker.current?.postMessage({ kind: "search", id, text, gaps, offset } satisfies BatchRequest);
    }, text && !offset ? 130 : 0);
    return () => clearTimeout(timer);
  }, [summary, text, gaps, offset]);

  function resetWindow() {
    request.current++;
    if (viewport.current) viewport.current.scrollTop = 0;
    setTop(0);
    setActive(0);
    setResult(empty);
  }
  function toggle(ordinal: number) {
    if (locked) return;
    const next = new Set(selected);
    if (next.has(ordinal)) next.delete(ordinal);
    else if (next.size === SELECTION_LIMIT) {
      setError("Select up to 1,000 records at a time.");
      return;
    } else next.add(ordinal);
    setError("");
    setSelected(next);
  }
  function selectMatches() {
    const next = new Set([...selected, ...result.all ?? []]);
    if (next.size > SELECTION_LIMIT) {
      setError("This would select over 1,000 rows. Narrow the search or clear your previous selection.");
      return;
    }
    setError("");
    setSelected(next);
  }
  function navigate(event: React.KeyboardEvent<HTMLDivElement>) {
    if (locked || !result.count) return;
    const target = event.currentTarget;
    const keys: Record<string, number> = { ArrowDown: active + 1, ArrowUp: active - 1,
      Home: 0, End: result.count - 1, PageUp: active - visible, PageDown: active + visible };
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      const row = result.rows[active - result.offset];
      if (row) toggle(row.ordinal);
    } else if (Object.hasOwn(keys, event.key)) {
      event.preventDefault();
      const next = Math.min(result.count - 1, Math.max(0, keys[event.key]));
      setActive(next);
      if (result.count > visible && (next < top || next + 1 > top + visible)) {
        const start = next < top ? next : next - visible + 1;
        target.scrollTop = (target.scrollHeight - target.clientHeight) * start / (result.count - visible);
        setTop(start);
      }
    }
  }
  const current = result.rows[active - result.offset];
  return <div className="batch-session">
    <div className="batch-actions">
      <bdi>{file.name}</bdi>
      <button type="button" className="secondary-button" onClick={onClear} disabled={disabled}>
        {summary || error ? "Clear catalog" : "Cancel scan"}
      </button>
    </div>
    {!summary && !error && <div role="status">
      <progress aria-label="Scanning catalog" max={file.size || 1} value={progress.bytes} />
      <span>{count(progress.records)} records processed</span>
    </div>}
    {error && <p role="alert" className="field-error">{error}</p>}
    {summary && <>
      <p role="status">{summary.format} · {count(summary.recordCount)} records · {count(summary.missing)} missing a title or reference</p>
      <div className="batch-filters">
        <ListSearch label="Search staged catalog" placeholder="Find a title or reference" value={text} maxLength={128}
          disabled={locked} onValue={value => { setText(value); resetWindow(); }} onEnterList={() => viewport.current?.focus()} />
        <label><input type="checkbox" disabled={locked} checked={gaps} onChange={event => { setGaps(event.target.checked); resetWindow(); }} /> Missing fields only</label>
      </div>
      <p id={id} className="batch-hint">Use arrows to move and Space to select. Scroll to browse.</p>
      <div ref={viewport} role="listbox" tabIndex={0} className="batch-viewport" aria-label="Catalog records"
        aria-multiselectable="true" aria-describedby={id} aria-disabled={locked}
        aria-activedescendant={current ? id + "-" + current.ordinal : undefined} onKeyDown={navigate}
        onScroll={event => {
          const el = event.currentTarget;
          const distance = el.scrollHeight - el.clientHeight;
          const next = distance ? Math.max(0, Math.min(1, el.scrollTop / distance)) * (result.count - visible) : 0;
          setTop(next);
          if (active < next - 0.5 || active >= next + visible) setActive(Math.round(next));
        }}>
        <div className="batch-track" style={{ height: track * rowRem + "rem" }}>
          <div className="batch-window" style={{ top: renderTop * rowRem + "rem" }}>
            {result.rows.slice(0, WINDOW_SIZE).map((row, index) =>
              <div key={row.ordinal} id={id + "-" + row.ordinal} role="option"
                aria-selected={selected.has(row.ordinal)} aria-posinset={result.offset + index + 1} aria-setsize={result.count}
                data-active={row.ordinal === current?.ordinal || undefined}
                onClick={() => { viewport.current?.focus({ preventScroll: true }); setActive(result.offset + index); toggle(row.ordinal); }}>
                <span>{count(row.ordinal)}</span>
                <span><bdi>{row.title || "Missing title"}</bdi><bdi>{row.reference || "No reference"}</bdi></span>
              </div>)}
          </div>
        </div>
      </div>
      <div className="batch-actions">
        <p role="status">{count(result.count)} {result.count === 1 ? "match" : "matches"} · {count(selected.size)} selected across filters</p>
        {result.all && result.all.length > 1 && <button type="button" className="secondary-button"
          disabled={locked || result.all.every(n => selected.has(n))} onClick={selectMatches}>Select all matches</button>}
      </div>
      {current && <div key={current.ordinal} role="group" aria-label="Current catalog record" className="batch-current" ref={focusWhenScrollable}>
        <span>{count(current.ordinal)} · </span><bdi>{current.title || "Missing title"}</bdi> · <bdi>{current.reference || "No reference"}</bdi>
      </div>}
      <div className="batch-actions">
        <button type="button" disabled={!selected.size || locked} onClick={() => {
          setError("");
          setExtracting(true);
          worker.current?.postMessage({ kind: "select", ordinals: [...selected] } satisfies BatchRequest);
        }}>{extracting ? "Preparing…" : "Review selected records"}</button>
        <button type="button" className="secondary-button" disabled={!selected.size || locked}
          onClick={() => { setSelected(new Set()); setError(""); }}>Clear selection</button>
      </div>
      <p>Review checks a new extract of up to 1,000 records and 5 MiB. Keep the original file separately.
        {summary.format === "KBART" && " KBART maps title, IDs, URL, author, publisher, format, coverage dates and notes. Other columns stay out of the extract."}
        {summary.format === "MARC 21" && " Binary records convert to MARC mnemonic."}</p>
    </>}
  </div>;
}
