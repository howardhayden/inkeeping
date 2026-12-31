import { makeNoticeDraftMarkdown, MARKDOWN_MIME, NOTICE_DRAFT_MARKDOWN_FILENAME } from "./report-markdown.ts";
import { activeRevision, exportPacket, makeOperationalDocument, type CatalogLayout, type CatalogRecord, type DocumentKind, type Workspace } from "./lab-core.ts";
import { formatArchive, formatEadWithNotes, archiveFilename, archiveMime, type ArchiveExchangeFormat } from "./archival-schemas.ts";
import { formatRecords, exchangeFilename, exchangeMime, type ExchangeFormat } from "./record-formats.ts";
import { formatServiceRegister, serviceFilename, serviceMime, type ServiceExchangeFormat } from "./service-register.ts";
import { makeNoticeDraftHtml, NOTICE_DRAFT_FILENAME, REPORT_MIME } from "./report-documents.ts";

export type WorkingFileRequest =
  | { kind: "record"; record: CatalogRecord; format: ExchangeFormat; preview?: string; layout?: CatalogLayout }
  | { kind: "packet"; layout: CatalogLayout }
  | { kind: "catalog"; format: ExchangeFormat }
  | { kind: "archive"; id: string; format: ArchiveExchangeFormat; customNotes?: boolean }
  | { kind: "services"; format: ServiceExchangeFormat }
  | { kind: "document"; document: DocumentKind; incident?: string }
  | { kind: "notice"; open?: boolean; markdown?: boolean };

export function blankIncidentTemplate(kind: DocumentKind) {
  const templates = {
    "incident-ticket": ["Incident ticket", "Service and impact", "Status and priority", "Opened", "Owner", "Evidence", "Next action", "Activity and closure"],
    "vendor-escalation": ["Vendor escalation", "Affected service", "Impact", "First observed", "Steps to reproduce", "Redacted evidence", "Requested response"],
    postmortem: ["Postmortem", "Impact", "Timeline", "Contributing factors", "Recovery and evidence", "Follow-up actions", "Owners and due dates"],
  };
  if (kind !== "incident-ticket" && kind !== "vendor-escalation" && kind !== "postmortem") throw new Error("Choose an incident document.");
  const [title, ...headings] = templates[kind];
  const body = ["# " + title, "Blank staff template. Remove personal and restricted information before sharing.", ...headings.map(h => "## " + h + "\n\n")];
  return new File([body.join("\n\n")], "in-keeping-" + kind + "-template.md", { type: MARKDOWN_MIME });
}

export function containsSampleData(workspace: Workspace) {
  return workspace.incidents.some(incident => incident.synthetic)
    || activeRevision(workspace).records.some(record => record.source.format === "fixture");
}

// These files describe applied work in the current tab. Keep draft labels
// outside machine-readable exchange data so the destination can still parse it.
export async function makeWorkingFile(workspace: Workspace, request: WorkingFileRequest) {
  const revision = activeRevision(workspace);
  const sample = containsSampleData(workspace);
  const prefix = sample ? "sample-" : "";
  const make = (name: string, text: string, type: string) => ({
    file: new File([text], prefix + name, { type }),
    disposition: request.kind === "notice" && request.open ? "open" as const : "download" as const,
  });
  switch (request.kind) {
    case "record": {
      // Reuse this revision's exact preview, including any generated timestamp.
      if (!request.preview || !revision.records.includes(request.record)) throw new Error("Select a current record.");
      return make(exchangeFilename("working-" + request.record.id, request.format, request.layout), request.preview, exchangeMime(request.format));
    }
    case "packet":
      if (!revision.records.length) throw new Error("Add at least one record to create a catalog packet.");
      return make(exchangeFilename("working-catalog-packet", "laclab-json", request.layout),
        exportPacket(workspace, request.layout), "application/json");
    case "catalog":
      return make(exchangeFilename("working-catalog", request.format), formatRecords(revision.records, request.format), exchangeMime(request.format));
    case "archive": {
      const schema = revision.archiveSchemas?.find(schema => schema.id === request.id);
      if (!schema) throw new Error("Select a current archive schema.");
      const units = revision.archiveUnits?.filter(unit => unit.schemaId === schema.id) ?? [];
      const writer = request.customNotes ? formatEadWithNotes : formatArchive;
      return make("working-" + archiveFilename(schema, request.format), writer(schema, units, request.format), archiveMime(request.format));
    }
    case "services": {
      const text = formatServiceRegister(revision.serviceRecords ?? [], request.format);
      return make(serviceFilename("working", request.format), text, serviceMime(request.format));
    }
    case "document": {
      const text = makeOperationalDocument(workspace, request.document, request.incident);
      const heading = sample ? "Sample data · Staff draft" : "Staff draft · Unverified working copy";
      return make("in-keeping-draft-" + request.document + ".md", heading + "\n\n" + text, "text/markdown");
    }
    case "notice":
      if (request.markdown) return make(NOTICE_DRAFT_MARKDOWN_FILENAME, await makeNoticeDraftMarkdown(workspace), MARKDOWN_MIME);
      return make(NOTICE_DRAFT_FILENAME, await makeNoticeDraftHtml(workspace), REPORT_MIME);
  }
}
