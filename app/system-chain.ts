import type { Finding, Incident, Revision, Workspace } from "./lab-core.ts";

export const ZONES = [
  { name: "Ingestion", stages: ["source", "normalize"] },
  { name: "Access", stages: ["discovery", "request"] },
  { name: "Delivery", stages: ["auth", "fulfillment"] },
] as const;
export type Stage = (typeof ZONES)[number]["stages"][number];
export const STAGES: Stage[] = ZONES.flatMap(({ stages }) => [...stages]);
export const STAGE_NAME: Record<Stage, string> = {
  source: "Source", normalize: "Normalize", discovery: "Discovery",
  request: "Link / request", auth: "Auth / proxy", fulfillment: "Fulfillment",
};
export function isStage(value: unknown): value is Stage {
  return typeof value === "string" && STAGES.some((stage) => stage === value);
}

export type LinkChoice = {
  revisionId: string;
  revisionDigest: string;
  stage: Stage;
  incidentId: string | null;
  report: boolean;
};

export type ChangeLink = LinkChoice & {
  id: string;
  label: string;
  changedAt: string;
  linkedAt: string;
  retired: boolean;
};

const checks = new Map<string, Stage>([
  ["TITLE_MISSING", "source"], ["ID_INVALID", "source"], ["RECORD_ID_DUPLICATE", "source"],
  ["ISBN_INVALID", "source"], ["DOI_INVALID", "source"], ["IDENTIFIER_DUPLICATE", "source"],
  ["IDENTITY_CARRIER_CONFLICT", "normalize"], ["FORMAT_CONFLICT", "normalize"],
  ["SUPPRESSION_LEAK", "discovery"], ["TITLE_DUPLICATE", "discovery"],
  ["URL_UNSAFE", "request"], ["REQUEST_MISMATCH", "request"],
]);

const services = new Map<string, Stage>([
  ["Electronic access", "auth"], ["Consortium", "auth"], ["Fulfillment", "fulfillment"],
  ["Discovery metadata", "discovery"], ["Accessibility", "discovery"], ["Change control", "discovery"],
]);

export function findingStage(finding: Finding) {
  return checks.get(finding.code);
}

export function incidentStage(incident: Incident) {
  // Incident intake stores the original check code first. Older service
  // incidents have only a service category. Never infer from free text.
  return checks.get(incident.evidence[0]) ?? services.get(incident.service);
}

/** Only compare consecutive retained revisions. Hints never create an association. */
export function revisionDelta(revision: Revision, parent?: Revision) {
  const fields: { label: string; before: string; after: string }[] = [];
  const stages = new Set<Stage>();
  function note(stage: Stage, label: string, before?: unknown, after?: unknown) {
    if (before === after) return;
    stages.add(stage);
    fields.push({ label, before: String(before ?? ""), after: String(after ?? "") });
  }
  if (!parent || parent.id !== revision.parentId) return { stages: [] as Stage[], fields };
  const { config } = revision;
  note("request", "Resolver URL", parent.config.resolverBase, config.resolverBase);
  note("auth", "Proxy prefix", parent.config.proxyPrefix, config.proxyPrefix);
  note("auth", "Member code", parent.config.memberCode, config.memberCode);
  note("fulfillment", "Default pickup", parent.config.defaultPickupLocation, config.defaultPickupLocation);
  const old = new Map(parent.records.map((item) => [item.id, item]));
  if (old.size !== revision.records.length) stages.add("source");
  for (const record of revision.records) {
    const before = old.get(record.id);
    if (!before) { stages.add("source"); continue; }
    if (record.format !== before.format || record.title !== before.title || record.edition !== before.edition
      || JSON.stringify(record.creators) !== JSON.stringify(before.creators)
      || JSON.stringify(record.contributors ?? []) !== JSON.stringify(before.contributors ?? [])) stages.add("normalize");
    if (record.publicVisible !== before.publicVisible || record.suppressed !== before.suppressed) stages.add("discovery");
    if (record.requestable !== before.requestable || JSON.stringify(record.links) !== JSON.stringify(before.links)) stages.add("request");
    if (record.availability !== before.availability || record.location !== before.location) stages.add("fulfillment");
  }
  const previous = new Map(parent.serviceRecords?.map((item) => [item.id, item]));
  const current = new Map(revision.serviceRecords?.map((item) => [item.id, item]));
  for (const id of new Set([...previous.keys(), ...current.keys()])) {
    const before = previous.get(id);
    const after = current.get(id);
    const kind = after?.kind ?? before?.kind;
    if (kind === "metadata-job" || kind === "discovery-profile") {
      note("normalize", `Mapping version · ${id}`, before?.values.mapping_version, after?.values.mapping_version);
    }
    if (kind === "discovery-profile" && JSON.stringify(after) !== JSON.stringify(before)) stages.add("discovery");
    if (kind === "resource-entitlement") {
      note("auth", `Authentication · ${id}`, before?.values.authentication, after?.values.authentication);
    }
  }
  return { stages: STAGES.filter((stage) => stages.has(stage)), fields };
}

export function changedStages(revision: Revision, parent?: Revision) {
  return revisionDelta(revision, parent).stages;
}

export function affectedIds(finding: Finding) {
  return finding.recordIds ?? (finding.recordId ? [finding.recordId] : []);
}

export const HEALTH = {
  blocked: "Blocked", review: "Review", clear: "No issues recorded", empty: "No observations",
};

export function chainDiagnostics(workspace: Workspace, findings: Finding[]) {
  const active = workspace.revisions.at(-1)!;
  const ids = new Set(active.records.map((record) => record.id));
  const open = workspace.incidents.filter((incident) => incident.state !== "resolved");
  const changes = workspace.revisions.map((revision, index) => {
    const { stages: hints, fields } = revisionDelta(revision, workspace.revisions[index - 1]);
    const links = workspace.changeLinks?.filter((link) => link.revisionId === revision.id) ?? [];
    return { revision, hints, links, summary: fields.length === 1 ? fields[0].label : revision.label };
  }).reverse();
  const stages = STAGES.map((stage) => {
    const issues = findings.filter((item) => findingStage(item) === stage);
    const incidents = open.filter((item) => incidentStage(item) === stage);
    const affected = new Set(issues.flatMap(affectedIds));
    for (const incident of incidents) if (incident.recordId) affected.add(incident.recordId);
    const count = [...affected].filter((id) => ids.has(id)).length;
    const blockers = issues.filter((item) => item.severity === "error").length
      + incidents.filter((item) => item.severity === "high").length;
    const health: keyof typeof HEALTH = blockers ? "blocked"
      : issues.length || incidents.length ? "review" : ids.size || open.length ? "clear" : "empty";
    const recent = changes.filter(({ hints, links }) => hints.includes(stage) || links.some((link) => link.stage === stage)).slice(0, 2);
    return [stage, { stage, health, blockers, findings: issues, incidents, count, missing: affected.size - count, recent }] as const;
  });
  return Object.fromEntries(stages) as Record<Stage, (typeof stages)[number][1]>;
}
export type Diagnostics = ReturnType<typeof chainDiagnostics>;

export function upstreamPath(start: Stage, incident: Incident): Stage[] {
  const end = incidentStage(incident);
  if (!end || STAGES.indexOf(start) > STAGES.indexOf(end)) return [];
  return STAGES.slice(STAGES.indexOf(start), STAGES.indexOf(end) + 1);
}

export function describePath(link: ChangeLink, incident?: Incident) {
  if (!incident || link.incidentId !== incident.id) return STAGE_NAME[link.stage];
  const path = upstreamPath(link.stage, incident);
  return path.length ? ["06 Changes", ...path.map((stage) => STAGE_NAME[stage])].join(" → ")
    : `${STAGE_NAME[link.stage]} · related change, no upstream path`;
}

export function orderedLinks(links: ChangeLink[] = []) {
  return [...links].sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt)
    || Date.parse(a.linkedAt) - Date.parse(b.linkedAt));
}

export function changeTiming(changedAt: string, openedAt: string): string {
  const difference = Date.parse(changedAt) - Date.parse(openedAt);
  if (difference > 0) return "Recorded after the incident opened";
  if (difference < 0) return "Recorded before the incident opened";
  return "Same recorded time as the incident opening";
}

export function incidentTimeline(incident: Incident, links: ChangeLink[] = []) {
  const entries: { at: string; event: string; link?: ChangeLink }[] = [
    { at: incident.openedAt, event: "Incident opened" },
  ];
  if (incident.updatedAt !== incident.openedAt) entries.push({ at: incident.updatedAt, event: `Last update · ${incident.state}` });
  for (const link of links) {
    if (link.incidentId !== incident.id) continue;
    entries.push({ at: link.changedAt, event: link.label, link });
  }
  return entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
