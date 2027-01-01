import type { Revision } from "./lab-core.ts";

export const HISTORY_SETS = {
  records: "Catalog records",
  serviceRecords: "Service records",
  archiveUnits: "Archival records",
  archiveSchemas: "Archival schemas",
  config: "Configuration",
};
export type HistorySet = keyof typeof HISTORY_SETS;

type HistoryItem = { id: string } & Record<string, unknown>;
export type RecordChange = { id: string; before?: HistoryItem; after?: HistoryItem };

function sameValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length
      && left.every((value, i) => sameValue(value, right[i]));
  }
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key)
    && sameValue((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]));
}

/** Walk once per selected set. Keep references to changed records only.
 * In particular, a deletion must stay discoverable by its old ID. */
export function indexHistory(revisions: Revision[], set: HistorySet) {
  const changes = new Map<string, RecordChange[]>();
  const ids = new Set<string>();
  let previous = new Map<string, HistoryItem>();
  for (const revision of revisions) {
    const items: HistoryItem[] = set === "config" ? [{ ...revision.config, id: "Configuration" }] : revision[set] ?? [];
    const current = new Map<string, HistoryItem>();
    const entries: RecordChange[] = [];
    for (const after of items) {
      const { id } = after;
      current.set(id, after);
      ids.add(id);
      const before = previous.get(id);
      if (!sameValue(before, after)) entries.push({ id, before, after });
    }
    for (const [id, before] of previous) if (!current.has(id)) entries.push({ id, before });
    if (entries.length) changes.set(revision.id, entries);
    previous = current;
  }
  return { changes, ids };
}

export function changeSummary(entries: RecordChange[]) {
  if (entries.length === 1) {
    const { before, after, id } = entries[0];
    return `${!before ? "Added" : !after ? "Removed" : "Updated"} · ${id}`;
  }
  return `${entries.length.toLocaleString()} records changed`;
}

function displayValue(value: unknown): string {
  if (value === undefined) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function changedValues({ before, after }: RecordChange) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  return [...keys].filter(key => key !== "id" && !sameValue(before?.[key], after?.[key])).map(key => ({
    label: key.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ").replace(/^./, character => character.toUpperCase()),
    before: displayValue(before?.[key]),
    after: displayValue(after?.[key]),
  }));
}
