import { readLegacyConversion } from "./legacy-conversion.ts";
import { assertSafeXmlText } from "./xml-safety.ts";
import { MAX_FILE_BYTES, MAX_NATIVE_PACKET_BYTES, reviewImport, type CatalogLayout, type CatalogRecord, type ImportReview } from "./lab-core.ts";
import { EXCHANGE_FORMATS, exchangeFilename, exchangeMime, formatRecords, type ExchangeFormat } from "./record-formats.ts";
import { ARCHIVE_EXCHANGE_FORMATS, archiveMime, formatArchive, formatEadWithNotes, reviewArchiveImport, type ArchiveImportReview } from "./archival-schemas.ts";

export type FileReview = ImportReview | ArchiveImportReview;
const catalogFileTypes = ".xml,.marcxml,.json,.jsonld,.ris,.bib,.bibtex,.csv,.tsv,.mrk,.mrc.txt,application/xml,text/xml,application/json,application/ld+json,text/plain,text/csv,text/tab-separated-values";
export const conversionFileTypes = catalogFileTypes + ",.ead";
const inputNames: Record<string, string> = {
  "in-keeping-json": "laclab-json", dcxml: "dublin-core", modsxml: "mods", jsonld: "schema-jsonld",
};

export function sourceLabel(review: FileReview) {
  const id = inputNames[review.format] ?? review.format;
  return [...EXCHANGE_FORMATS, ...ARCHIVE_EXCHANGE_FORMATS].find(item => item.value === id)?.label ?? review.format;
}

// Matching identifiers across copies and the capacity of a workspace audit
// are not syntax errors. Never waive parser, shape, URL or record ID errors.
export function conversionError(review: FileReview): string {
  if ("units" in review) return review.blocked || !review.schema ? review.summary : "";
  if (!review.records.length) return review.summary;
  const issue = review.findings.find(finding => finding.severity === "error" &&
    !["IDENTIFIER_DUPLICATE", "WARNING_CAPACITY_EXCEEDED"].includes(finding.code));
  if (issue) return [issue.recordId, issue.label, issue.detail].filter(Boolean).join(" · ");
  return "";
}

export function mayBeArchive(file: File, catalog: ImportReview) {
  return catalog.blocked && file.size > 0 && file.size <= MAX_FILE_BYTES && /\.(csv|ead|json|xml)$/i.test(file.name);
}

export async function readConversionFile(file: File): Promise<FileReview> {
  // A .csv, .json or .xml extension alone cannot identify the family.
  // Only a successful parse with its own closed profile selects a reader.
  if (/\.ead$/i.test(file.name)) return reviewArchiveImport(file);
  const catalog = await readLegacyConversion(file, await reviewImport(file));
  if (!mayBeArchive(file, catalog)) return catalog;
  const archive = await reviewArchiveImport(file);
  if (!archive.blocked || /\.(ead[34]?\.xml|atom\.csv|aspace-ao\.csv|archive-schema\.json)$/i.test(file.name)) return archive;
  return catalog;
}

export function suggestedFormat(review: FileReview) {
  if ("units" in review) {
    if (review.format !== "schema-package") return "schema-package";
    if (!review.units.length) return "dctap-csv";
    return (review.schema?.recordType ?? "description") === "description" ? "atom-csv" : "schema-package";
  }
  return review.format === "csv" || review.format === "tsv" ? "mods" : "csv";
}

export function catalogFormatNote(records: CatalogRecord[], format: ExchangeFormat, layout: CatalogLayout = "current"): string {
  const restricted = records.filter(item => item.suppressed || !item.publicVisible).length;
  const privacy = restricted ? `Includes ${restricted} hidden or suppressed ${restricted === 1 ? "record" : "records"}. Check visibility before sharing. ` : "";
  if (format === "laclab-json" && layout === "basic") return privacy + "Basic fields omit contributors and extended metadata. Keep the original file.";
  if (format === "laclab-json") return privacy + "Keeps the normalized fields. Keep the original file for source details.";
  if (format === "csv" || format === "tsv") return privacy + "Repeated values use JSON lists in cells. Spreadsheet formulas are escaped.";
  return privacy + "Some fields and access settings may be lost. Keep the original file.";
}

export function archiveFormatNote(format: string) {
  if (format === "dctap-csv") return "Schema only. This file describes the fields and contains no records.";
  if (format === "schema-package") return "Keeps the schema, hierarchy and normalized record values.";
  return "Some fields may change or be omitted. Keep the original or a schema package.";
}

// No workspace, decision, checkpoint, storage or network access. The preview
// and download share one serialization, including generated timestamps.
export function convertMetadata(review: FileReview, format: string, index: number | null = null, options: { layout?: CatalogLayout; customNotes?: boolean } = {}) {
  const problem = conversionError(review);
  if (problem) throw new Error(problem);
  const base = review.filename.replace(/(?:\.(?:in-keeping|laclab|csl|archive-schema|mods|dc|ead[34]?|mrc|atom|aspace-ao))?\.[^.]+$/i, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^[.\-_]+|[.\-_]+$/g, "").slice(0, 90) || "metadata";
  if ("units" in review) {
    const target = ARCHIVE_EXCHANGE_FORMATS.find(item => item.value === format);
    if (!target || !review.schema || index !== null) throw new Error("Choose an archival format for this file.");
    const writer = options.customNotes ? formatEadWithNotes : formatArchive;
    const text = writer(review.schema, review.units, target.value);
    const file = new File([text], `${base}.converted.${target.extension}`, { type: archiveMime(target.value) });
    return { file, text, note: archiveFormatNote(format) };
  }
  const target = EXCHANGE_FORMATS.find(item => item.value === format);
  if (!target) throw new Error("Choose a catalog format for this file.");
  if (index !== null && (!Number.isInteger(index) || !review.records[index])) throw new Error("Choose a record in this file.");
  const records = index === null ? review.records : [review.records[index]];
  const text = formatRecords(records, target.value, options.layout);
  const name = exchangeFilename(base + (index === null ? "" : "-" + (index + 1)) + ".converted", target.value, options.layout);
  const file = new File([text], name, { type: exchangeMime(target.value) });
  let note = catalogFormatNote(records, target.value, options.layout);
  const sizeLimit = target.value === "laclab-json" && (options.layout ?? "current") === "current" ? MAX_NATIVE_PACKET_BYTES : MAX_FILE_BYTES;
  if (file.size > sizeLimit) note += " This file exceeds the size limit for reopening here.";
  else if (file.type === "application/xml") {
    try { assertSafeXmlText(text); }
    catch { note += " This XML exceeds local import limits. Convert smaller batches to reopen here."; }
  }
  return { file, text, note };
}
