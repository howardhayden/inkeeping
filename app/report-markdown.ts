import type { Workspace } from "./lab-core.ts";
import { affectedIds, describePath, orderedLinks } from "./system-chain.ts";
import {
  boundedReport, noticeDraftData, publicNoticeData, technicalReportData,
  type ReportAuditState, type TechnicalReportContext,
} from "./report-documents.ts";

export const TECHNICAL_MARKDOWN_FILENAME = "in-keeping-technical-report.md";
export const PUBLIC_MARKDOWN_FILENAME = "in-keeping-public-notice.md";
export const NOTICE_DRAFT_MARKDOWN_FILENAME = "in-keeping-staff-notice-draft.md";
export const MARKDOWN_MIME = "text/markdown;charset=utf-8";

// Keep each operator value on one line. Escape markup and automatic links,
// including in diagnostic reports from a snapshot with a failed integrity check.
function inline(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/gu, " ")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replace(/([\\`*_{}()[\]#!|~])/g, "\\$1")
    .replaceAll("://", "&#58;//").replace(/\b(www)\./gi, "$1&#46;").replaceAll("@", "&#64;");
}

export async function makeTechnicalReportMarkdown(
  workspace: Workspace,
  auditState: ReportAuditState = "not-checked",
  generatedAt = new Date().toISOString(),
  context: TechnicalReportContext = {},
): Promise<string> {
  const report = await technicalReportData(workspace, auditState, generatedAt, context);
  const { revision, findings, incidents, unsupportedClosures } = report;
  const links = report.snapshotValid ? orderedLinks(workspace.changeLinks).filter(link => link.report) : [];
  const config = (value: string) => value ? inline(value) : "Not configured";
  const lines = [
    "# " + inline(workspace.name),
    "",
    "**Technical report · Staff only**",
    "",
    "This summary includes internal configuration. Review it before sharing. Open the HTML report for full records and audit history.",
    "",
    "- " + report.reportState,
    "- Revision · " + inline(revision.id),
    "- Digest · " + inline(revision.digest),
    "- Updated · " + inline(workspace.updatedAt),
    "- Generated · " + report.timestamp + " · Browser clock",
    "- Integrity · " + (report.snapshotValid ? "Internally consistent. Authenticity is unverified." : "Mismatch detected. Change links withheld."),
    "- Saved copy reported by this session · " + inline(report.savedCopyStatus),
    "- Local continuity · " + inline(report.continuityStatus) + " · " + inline(report.continuityReason),
    "- External checkpoint · " + inline(report.externalContinuity.status) + " · " + inline(report.externalContinuity.reason),
  ];
  if (report.sampleContaminated) lines.push("- Sample data · For practice only.");
  if (report.activeEvidence.blocked) lines.push("- Unverified sources · " + inline(report.activeEvidence.reason));
  if (unsupportedClosures.length) lines.push("- Incomplete closure details · " + unsupportedClosures.map(item => inline(item.id)).join(", "));

  lines.push("", "## Inventory", "",
    "- Catalog records · " + revision.records.length,
    "- Archival schemas · " + report.schemas.length,
    "- Archival records · " + report.units.length,
    "- Service records · " + report.serviceRecords.length,
    "- Incidents · " + incidents.length + " total, " + report.openIncidents.length + " open",
    "- Findings · " + findings.length,
    "- Audit events · " + workspace.audit.length,
    "", "## Findings", "");
  if (!findings.length) lines.push("No findings recorded.");
  for (const finding of findings) {
    const ids = affectedIds(finding).map(inline).join(", ") || "Workspace";
    lines.push(`- ${finding.severity.toUpperCase()} · ${finding.code} · ${inline(finding.label)} · ${ids}`);
  }

  lines.push("", "## Incidents", "");
  if (!incidents.length) lines.push("No incidents recorded.");
  for (const item of incidents) {
    const next = item.state === "resolved" ? "Closure criterion" : "Next action";
    lines.push(`- ${inline(item.id)} · ${inline(item.state)} · ${inline(item.title)} · ${next} · ${inline(item.nextAction)}`);
  }

  if (links.length) {
    lines.push("", "## Change timeline", "", "Staff linked these events. Timing alone cannot establish a cause.", "");
    for (const link of links) {
      const incident = incidents.find(item => item.id === link.incidentId);
      const change = link.retired ? "Retired revision" : "Revision";
      lines.push(`- ${link.changedAt} · ${incident ? inline(incident.id) : "Report only"} · ${describePath(link, incident)} · ${change} ${inline(link.revisionId)} · ${inline(link.revisionDigest)}`);
    }
  }

  lines.push("", "## Configuration", "",
    "- Resolver · " + config(revision.config.resolverBase),
    "- Proxy · " + config(revision.config.proxyPrefix),
    "- Pickup · " + config(revision.config.defaultPickupLocation),
    "- Member · " + config(revision.config.memberCode),
    "");
  return boundedReport(lines.join("\n"));
}

// Notice renderers get only a projected service list and handling metadata.
// No workspace fields can enter the body through string interpolation.
function noticeMarkdown({ services, timestamp, draft, mark, status }: Awaited<ReturnType<typeof publicNoticeData>>) {
  const lines = [
    "# Library service update",
    "",
    draft ? "**" + mark + "**" : "**Draft public information · Approval required**",
    "",
    status + ".",
    "",
  ];
  if (draft?.incomplete) lines.push("Some resolved incidents have incomplete closure details. Confirm service conditions with staff.", "");
  if (services.length) {
    for (const [name, copy] of services) lines.push(`- **${name}** · ${copy}`);
    lines.push("");
  } else if (!draft?.incomplete) {
    lines.push("This does not show that every service was checked or working.", "");
  }
  lines.push(
    "Contact library staff if you still cannot find, open or request an item. Ask for an accessible alternative if needed. Keep passwords and sensitive account details private.",
    "",
    "Generated locally · " + timestamp + " · Browser clock",
    "",
    draft ? "This staff draft is unverified. Do not publish." : "Confirm current service conditions and obtain institutional approval before publication.",
    "");
  return boundedReport(lines.join("\n"));
}

export async function makePublicNoticeMarkdown(workspace: Workspace, generatedAt = new Date().toISOString()): Promise<string> {
  return noticeMarkdown(await publicNoticeData(workspace, generatedAt));
}

export async function makeNoticeDraftMarkdown(workspace: Workspace, generatedAt = new Date().toISOString()): Promise<string> {
  return noticeMarkdown(await noticeDraftData(workspace, generatedAt));
}
