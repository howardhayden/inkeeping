import {
  activeRevision, incidentNoteIds, isHoldExpired, makeId, recordEvidenceDisposition, retainRevisions,
  revisionStateDigest, validateWorkspaceSnapshot, type Workspace, type Incident, type Revision,
} from "./lab-core.ts";
import { backupEvidence } from "./backup-successor.ts";
import { EVIDENCE_TIME_BASIS, canonicalDigest } from "./evidence-authority.ts";
import { consumeWorkspaceBackupReview, reviewWorkspaceBackup, type WorkspaceBackupReviewSnapshot } from "./workspace-backups.ts";

export type TeamPolicy = { role: string; policy: string; route: "file" | "room" };
export type Difference = { key: string; field: string; local: unknown; incoming: unknown; editable: boolean };
export type Choice = "local" | "incoming" | { text: string };
export type Resolutions = Record<string, Choice>;
type Entity = { id: string };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function requireShareable(workspace: Workspace) {
  if (workspace.holdTier === "session" || isHoldExpired(workspace)) throw new Error("Session-only and expired copies cannot sync.");
}

export function hasEarlierHold(candidate: Workspace, other: Workspace) {
  if (!candidate.expiresAt) return false;
  if (candidate.expiresAt !== other.expiresAt) return !other.expiresAt || candidate.expiresAt < other.expiresAt;
  // Equal deadlines can still have different renewal periods.
  return parseInt(candidate.holdTier!, 10) < parseInt(other.holdTier!, 10);
}

// Audit entries and receipt decisions belong to the receiving desk. They must
// never trigger another transmission on their own.
export function sharedState(w: Workspace) {
  return {
    digest: activeRevision(w).digest,
    incidents: w.incidents.map(i => ({ ...i, noteIds: incidentNoteIds(i) })),
    links: w.changeLinks ?? [],
    holdTier: w.holdTier ?? "none", expiresAt: w.expiresAt ?? null,
  };
}
export function sharedId(w: Workspace) { return canonicalDigest(sharedState(w)); }

export async function readTeamFile(file: File) {
  const review = await reviewWorkspaceBackup(file);
  if (review.blocked) throw new Error(review.summary);
  const snapshot = await consumeWorkspaceBackupReview(review);
  if (!snapshot) throw new Error("The incoming backup could not be verified. Keep both copies and review the original file.");
  requireShareable(snapshot.workspace);
  return snapshot;
}

// Each branch orders its own notes. Keep that order even when two notes have
// the same timestamp. Only break ties between independent additions by ID.
function mergeNotes(base?: Incident, local?: Incident, incoming?: Incident) {
  const text = new Map<string, string>();
  const after = new Map<string, Set<string>>();
  const count = new Map<string, number>();
  const noteIds = base ? [...incidentNoteIds(base)] : [];
  const inherited = new Set(noteIds);
  for (const incident of [base, local, incoming]) {
    if (!incident) continue;
    const ids = incidentNoteIds(incident);
    let previous: string | undefined;
    for (const [index, id] of ids.entries()) {
      const value = incident.notes[index];
      if (text.has(id) && text.get(id) !== value) throw new Error("An existing incident note changed. Keep both backups for separate review.");
      text.set(id, value);
      if (inherited.has(id)) continue;
      if (!after.has(id)) after.set(id, new Set());
      if (previous && !after.get(previous)!.has(id)) {
        after.get(previous)!.add(id);
        count.set(id, (count.get(id) ?? 0) + 1);
      }
      previous = id;
    }
  }
  const ready = [...after.keys()].filter(id => !count.has(id));
  while (ready.length) {
    const id = ready.sort().shift()!;
    noteIds.push(id);
    for (const next of after.get(id)!) {
      const remaining = count.get(next)! - 1;
      count.set(next, remaining);
      if (!remaining) ready.push(next);
    }
  }
  if (noteIds.length !== text.size) throw new Error("The incident logs disagree on note order. Review both backups separately.");
  return { noteIds, notes: noteIds.map(id => text.get(id)!) };
}

// Each argument has already passed snapshot validation. No user-supplied path
// is interpreted as a JavaScript property expression. Arrays such as MARC
// fields stay atomic, except for the named entity sets and append-only logs.
export function planMerge(base: Workspace, local: Workspace, incoming: Workspace, choices: Resolutions = {}) {
  for (const w of [base, local, incoming]) {
    if (w.audit[0].hash !== base.audit[0].hash) throw new Error("These copies have different origins. Open the incoming backup separately.");
  }
  requireShareable(local);
  requireShareable(incoming);
  const conflicts: Difference[] = [];
  function field(path: string[], old: unknown, mine: unknown, next: unknown): unknown {
    if (same(mine, old)) return next;
    if (same(next, old) || same(mine, next)) return mine;
    if (plain(mine) && plain(next) && plain(old)) {
      const entries = [];
      for (const name of new Set([...Object.keys(old), ...Object.keys(mine), ...Object.keys(next)])) {
        const value = name === "updatedAt" && path.length === 2 && typeof mine[name] === "string" && typeof next[name] === "string"
          ? [mine[name], next[name]].sort().at(-1)
          : field([...path, name], old[name], mine[name], next[name]);
        if (value !== undefined) entries.push([name, value]);
      }
      return Object.fromEntries(entries);
    }
    const key = JSON.stringify(path);
    const editable = typeof mine === "string" && typeof next === "string" &&
      ["title", "nextAction", "ownerRole", "location", "edition", "abstract", "description"].includes(path.at(-1)!);
    const choice = choices[key];
    if (choice === "incoming") return next;
    if (choice === "local") return mine;
    if (editable && choice && typeof choice === "object" && choice.text.trim()) return choice.text.trim();
    conflicts.push({ key, field: path.join(" › "), local: mine, incoming: next, editable });
    return mine;
  }
  function entities<T extends Entity>(label: string, before: T[] = [], mine: T[] = [], next: T[] = []): T[] {
    const index = (values: T[]) => new Map(values.map(item => [item.id, item]));
    const a = index(before), b = index(mine), c = index(next);
    const result: T[] = [];
    // A service edit may move the item to the end of the list. Follow a
    // one-sided reorder exactly. Concurrent reorders use baseline order with
    // new IDs sorted so either desk produces the same revision digest.
    const original = [...a.keys()], ours = [...b.keys()], theirs = [...c.keys()];
    const order = same(ours, original) ? theirs
      : same(theirs, original) || same(ours, theirs) ? ours : original;
    for (const id of new Set([...order, ...[...ours, ...theirs].sort()])) {
      const value = field([label, id], a.get(id), b.get(id), c.get(id));
      if (value !== undefined) result.push(value as T);
    }
    return result;
  }
  function withoutNotes({ ...incident }: Incident) {
    incident.notes = [];
    delete incident.noteIds;
    return incident;
  }
  const incidents = entities("Incidents", base.incidents.map(withoutNotes), local.incidents.map(withoutNotes), incoming.incidents.map(withoutNotes));
  const old = new Map(base.incidents.map(i => [i.id, i]));
  const mine = new Map(local.incidents.map(i => [i.id, i]));
  const other = new Map(incoming.incidents.map(i => [i.id, i]));
  for (const incident of incidents) {
    Object.assign(incident, mergeNotes(old.get(incident.id), mine.get(incident.id), other.get(incident.id)));
  }
  const a = activeRevision(base), b = activeRevision(local), c = activeRevision(incoming);
  const content = {
    config: field(["Configuration"], a.config, b.config, c.config) as Revision["config"],
    records: entities("Catalog", a.records, b.records, c.records),
    archiveSchemas: entities("Schemas", a.archiveSchemas, b.archiveSchemas, c.archiveSchemas),
    archiveUnits: entities("Archives", a.archiveUnits, b.archiveUnits, c.archiveUnits),
    serviceRecords: entities("Services", a.serviceRecords, b.serviceRecords, c.serviceRecords),
  };
  const changeLinks = entities("Links", base.changeLinks, local.changeLinks, incoming.changeLinks);
  return { conflicts, content, incidents, changeLinks };
}

export async function mergeTeamCopy(
  incoming: WorkspaceBackupReviewSnapshot, policy: TeamPolicy,
  branch?: { base: Workspace; local: Workspace; choices?: Resolutions },
): Promise<Workspace> {
  const other = await validateWorkspaceSnapshot(incoming.workspace);
  requireShareable(other);
  let w = other;
  if (branch) {
    const local = await validateWorkspaceSnapshot(branch.local);
    const base = await validateWorkspaceSnapshot(branch.base);
    const { conflicts, content, incidents, changeLinks } = planMerge(base, local, other, branch.choices);
    if (conflicts.length) throw new Error("Choose a value for every conflicting field.");
    const { records, config, archiveSchemas, archiveUnits, serviceRecords } = content;
    const digest = await revisionStateDigest(records, config, archiveSchemas, archiveUnits, serviceRecords);
    // Keep the local lineage intact. Retain the exact source bodies referenced
    // by incoming links before creating the single coalesced working revision.
    const known = new Map(local.revisions.map(r => [r.id, r]));
    const linked = new Set(changeLinks.filter(l => !l.retired).map(l => l.revisionId));
    const revisions = [...local.revisions];
    for (const r of other.revisions) {
      const prior = known.get(r.id);
      if (prior && prior.digest !== r.digest) throw new Error("Revision identity mismatch. Keep both backups for review.");
      if (!prior && linked.has(r.id)) revisions.push({ ...r, parentId: revisions.at(-1)!.id });
    }
    const revision: Revision = {
      ...content, digest, id: makeId("REV"), parentId: revisions.at(-1)!.id,
      createdAt: new Date().toISOString(), label: "Reconcile team handoff",
    };
    w = { ...local, ...retainRevisions({ ...local, revisions }, revision), activeRevisionId: revision.id, incidents, changeLinks };
    // A collaborator cannot lengthen or remove a local hold.
    if (hasEarlierHold(other, local)) {
      w.holdTier = other.holdTier;
      w.expiresAt = other.expiresAt;
    }
  }
  const evidence = await backupEvidence(incoming);
  const result = await recordEvidenceDisposition(w, evidence, {
    decision: "admit-unverified", claimedOrigin: "transferred-copy", actorRoleClaim: policy.role,
    policyReference: policy.policy, atBrowser: new Date().toISOString(), timeBasis: EVIDENCE_TIME_BASIS,
    custodyNote: policy.route === "file" ? "Received through the linked shared file." : "Received in an encrypted live room.",
    rationale: "Accept structurally reviewed team updates as unverified under this session’s opt-in sharing policy.",
  }, "Accept unverified team handoff", {
    outcome: "applied", reason: "workspace-backup-opened",
    detail: "Team backup reconciled as unverified evidence. Source checkpoint " + other.audit.at(-1)!.hash,
    resultingRevisionId: w.activeRevisionId, resultingRevisionDigest: activeRevision(w).digest,
  });
  return validateWorkspaceSnapshot(result);
}
