import { createContext, useContext, useMemo, useRef, useState } from "react";
import type { CatalogLayout } from "./lab-core";
import { activateBrowserFile } from "./browser-file-activation";
import { ARCHIVE_EXCHANGE_FORMATS, hasCustomEadValues } from "./archival-schemas";
import { EXCHANGE_FORMATS } from "./record-formats";
import { ReadingSheet } from "./workspace-guide";
import { useReadingChange } from "./reading-motion";
import { conversionError, conversionFileTypes, convertMetadata, readConversionFile, sourceLabel, suggestedFormat, type FileReview } from "./metadata-conversion";

export const ConverterContext = createContext<(source?: FileReview) => void>(() => {});
export function ConvertButton({ review, disabled, inReview }: { review?: FileReview; disabled?: boolean; inReview?: boolean }) {
  const open = useContext(ConverterContext);
  return <button type="button" className="chain-action convert-command" id={inReview ? "convert-import" : undefined}
    aria-haspopup={inReview ? undefined : "dialog"} disabled={disabled}
    onClick={event => { event.currentTarget.focus(); open(review); }}>{review ? "Convert this file" : "Convert a file"}</button>;
}

export function FileConverter({ initial, onClose }: { initial?: FileReview; onClose: () => void }) {
  return <ReadingSheet title="Convert a file" fallback="#import-command" onClose={onClose}>
    <ConversionForm initial={initial} />
  </ReadingSheet>;
}

export function ConversionForm({ initial }: { initial?: FileReview }) {
  const [review, setReview] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initial ? conversionError(initial) : "");
  const sequence = useRef(0);
  async function read(files: FileList) {
    const ticket = ++sequence.current;
    const file = files[0];
    setReview(undefined);
    setError("");
    if (!file || files.length !== 1) {
      setError("Choose one file at a time.");
      setBusy(false);
      return;
    }
    setBusy(true);
    try {
      const next = await readConversionFile(file);
      if (ticket !== sequence.current) return;
      const issue = conversionError(next);
      if (issue) setError(issue);
      else setReview(next);
    } catch (cause) {
      if (ticket === sequence.current) setError(cause instanceof Error ? cause.message : "Could not read the file.");
    } finally {
      if (ticket === sequence.current) setBusy(false);
    }
  }
  return <div className="converter" onDragOver={event => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      event.currentTarget.dataset.drop = "true";
    }} onDragLeave={event => {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) delete event.currentTarget.dataset.drop;
    }} onDrop={event => {
      event.preventDefault();
      delete event.currentTarget.dataset.drop;
      void read(event.dataTransfer.files);
    }}>
      <p className="converter-intro">Convert catalog or archival metadata in this browser. No verification needed. Your workspace stays as it is.</p>
      <div className="converter-file">
        <label className="choose-file">
          <span>{review ? "Change file…" : "Choose a file…"}</span>
          <input type="file" accept={conversionFileTypes} aria-label="Choose a file to convert" aria-describedby="conversion-limits"
            onChange={event => {
              const input = event.currentTarget;
              if (input.files?.length) void read(input.files);
              input.value = "";
            }} />
        </label>
        {review ? <bdi>{review.filename}</bdi> : <span>or drop one here</span>}
      </div>
      <p className="conversion-limit" id="conversion-limits">Up to 5 MiB · IN KEEPING catalog JSON up to 32 MiB</p>
      <div role="status" aria-atomic="true" className={busy ? "conversion-status" : "sr-only"}>
        {busy ? "Reading file…" : review && !error ? `${review.filename}, ${sourceLabel(review)}, ${"units" in review ? review.units.length : review.records.length} records` : ""}
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
      {review && !error ? <ConversionResult key={review.digest + review.filename} review={review} /> :
        <details className="converter-formats">
          <summary>Supported formats</summary>
          <p>Catalog · {EXCHANGE_FORMATS.map(item => item.label).join(", ")}.</p>
          <p>Archives · EAD 4.0, EAD3, EAD 2002, AtoM CSV, ArchivesSpace CSV and IN KEEPING schema packages. DCTAP is a schema output.</p>
          <p>For a simple CSV, start with a title column. You can also include id, creators, year, format and location.</p>
        </details>}
    </div>;
}

export function LegacyJsonChoice({ value, onChange }: { value: CatalogLayout; onChange: (layout: CatalogLayout) => void }) {
  return <>
    <label className="exchange-choice"><input type="checkbox" checked={value !== "current"} onChange={event => onChange(event.target.checked ? "lacl" : "current")} />
      Use earlier LACL JSON (.laclab.json)</label>
    {value !== "current" && <label className="exchange-choice"><input type="checkbox" checked={value === "basic"} onChange={event => onChange(event.target.checked ? "basic" : "lacl")} />
      Basic fields for the first two versions. Omits contributors and extended metadata.</label>}
  </>;
}

export function CustomNoteChoice({ value, onChange }: { value: boolean; onChange: (enabled: boolean) => void }) {
  return <label className="exchange-choice"><input type="checkbox" checked={value} onChange={event => onChange(event.target.checked)} />
    <span>Include custom fields as labeled EAD notes. Their types and mappings will be lost. Check for private values before sharing.</span></label>;
}

function ConversionResult({ review }: { review: FileReview }) {
  const [format, setFormat] = useState(() => suggestedFormat(review));
  const [index, setIndex] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("");
  const [layout, setLayout] = useState<CatalogLayout>("current");
  const [customNotes, setCustomNotes] = useState(false);
  const archive = "units" in review;
  const count = archive ? review.units.length : review.records.length;
  const choices = archive ? ARCHIVE_EXCHANGE_FORMATS : EXCHANGE_FORMATS;
  const result = useMemo(() => {
    try {
      return convertMetadata(review, format, index, { layout, customNotes });
    } catch (cause) {
      return { error: cause instanceof Error ? cause.message : "Choose a different output format." };
    }
  }, [review, format, index, layout, customNotes]);
  useReadingChange([format, index, layout, customNotes].join(":"), ".converter-preview pre");
  return <div className="conversion-result">
    <div className="conversion-line"><span>From</span><span>{sourceLabel(review)}</span></div>
    <label className="conversion-line"><span>Convert to</span>
      <select value={format} onChange={event => { setFeedback(""); setLayout("current"); setCustomNotes(false); setFormat(event.target.value); }}>
        {choices.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
    </label>
    {format === "laclab-json" && <LegacyJsonChoice value={layout} onChange={next => { setLayout(next); setFeedback(""); }} />}
    {archive && format.startsWith("ead") && hasCustomEadValues(review.units) &&
      <CustomNoteChoice value={customNotes} onChange={enabled => { setCustomNotes(enabled); setFeedback(""); }} />}
    {!archive && count > 1 ? <label className="conversion-line"><span>Include</span>
      <select value={index ?? ""} onChange={event => { setFeedback(""); setIndex(event.target.value === "" ? null : Number(event.target.value)); }}>
        <option value="">All {count} records</option>
        {review.records.map((record, i) => <option key={i} value={i}>{i + 1} · {record.title.slice(0, 100)} · {record.id}</option>)}
      </select>
    </label> : <div className="conversion-line"><span>Records</span><span>{count}</span></div>}
    {!archive && review.findings.length > 0 && <details>
      <summary>File notes ({review.findings.length})</summary>
      <ul>{review.findings.slice(0, 20).map(item => <li key={item.id}>{item.recordId} · {item.label}</li>)}</ul>
      {review.findings.length > 20 && <p>Showing the first 20 notes. All records are included unless you choose one above.</p>}
    </details>}
    {"error" in result ? <p role="alert" className="field-error">{result.error}</p> : <>
      <p id="conversion-note" className="conversion-note">{result.note}</p>
      <details className="converter-preview">
        <summary>Preview{result.text.length > 12000 ? " · first 12,000 characters" : ""}</summary>
        <pre tabIndex={0} role="region" aria-label="Converted file preview">{result.text.slice(0, 12000)}</pre>
      </details>
      <div className="conversion-save">
        <button type="button" aria-describedby="conversion-note conversion-name" onClick={() => {
          try {
            activateBrowserFile(result.file, "download");
            setFeedback("Download requested.");
          } catch { setFeedback("The browser could not start the download. Try again."); }
        }}>Download</button>
        <bdi id="conversion-name">{result.file.name}</bdi>
      </div>
      <p role="status" className="conversion-status">{feedback}</p>
    </>}
  </div>;
}
