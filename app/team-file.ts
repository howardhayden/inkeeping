import { MANIFEST_STORE, openDatabase, TEAM_STORE } from "./lab-storage.ts";
import { isHoldExpired, validateWorkspaceSnapshot, type Workspace } from "./lab-core.ts";
import { makeWorkspaceBackup } from "./workspace-backups.ts";
import { requireShareable } from "./team-merge.ts";

export type SavedDesk = { id: string; token: string };
export type SharedHandle = FileSystemFileHandle & {
  requestPermission: (options: { mode: "readwrite" }) => Promise<PermissionState>;
};
type FilePicker = {
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<SharedHandle>;
  showOpenFilePicker?: () => Promise<SharedHandle[]>;
};
export const pickers = () => window as Window & FilePicker;
export function fileSupport() { return !!(pickers().showOpenFilePicker && pickers().showSaveFilePicker); }

// The latest saved generation *is* the coalesced outbox. Hold onto the last
// shared base separately so editing offline can never displace it. A pending
// branch stays pinned until resolved or explicitly disconnected.
export type Checkpoint = {
  route: "file" | "room";
  base: Workspace;
  handle?: SharedHandle;
  pending?: File;
  parent?: string;
};
export async function teamCheckpoint(desk: SavedDesk, next?: Checkpoint | null): Promise<Checkpoint | undefined> {
  // Private WebKit contexts may reject IndexedDB File/Blob writes. Freeze
  // bounded bytes before the transaction, then check the saved token inside it.
  const limit = 26 * 1024 * 1024;
  if (next?.pending && next.pending.size > limit) throw new Error("This handoff exceeds the backup limit.");
  const value = next?.pending ? { ...next, pending: await next.pending.arrayBuffer() } : next;
  const db = await openDatabase();
  try {
    const result = await new Promise<Checkpoint | undefined>((resolve, reject) => {
      const tx = db.transaction([TEAM_STORE, MANIFEST_STORE], next === undefined ? "readonly" : "readwrite");
      let result: Checkpoint | undefined;
      tx.onabort = () => reject(tx.error ?? new Error("The saved copy changed. Reopen it before reconnecting."));
      tx.oncomplete = () => resolve(result);
      const manifest = tx.objectStore(MANIFEST_STORE).get(desk.id);
      manifest.onsuccess = () => {
        if (!manifest.result || manifest.result.token !== desk.token || (next !== null && isHoldExpired(manifest.result))) {
          tx.abort();
          return;
        }
        const store = tx.objectStore(TEAM_STORE);
        if (next === null) store.delete(desk.id);
        else if (next) {
          try { store.put(value, desk.id); }
          catch {
            tx.abort();
            reject(new Error("This browser could not save the handoff. Use a manual backup instead."));
          }
        }
        else {
          const read = store.get(desk.id);
          read.onsuccess = () => { result = read.result; };
        }
      };
    });
    if (result) {
      // Keep older checkpoints readable. A recovered file is still subject
      // to the normal envelope, history and merge checks before applying.
      const pending: unknown = result.pending;
      if (pending !== undefined) {
        if (pending instanceof ArrayBuffer && pending.byteLength <= limit) {
          result.pending = new File([pending], "pending.inkeeping.json", { type: "application/json" });
        } else if (!(pending instanceof File) || pending.size > limit) throw new Error("Invalid pending handoff.");
      }
      result.base = await validateWorkspaceSnapshot(result.base);
      if (result.route !== "file" && result.route !== "room") throw new Error("This link is invalid. Forget the link to start again.");
    }
    return result;
  } finally { db.close(); }
}

export function stamp(file: File) { return file.lastModified + "/" + file.size; }
export async function writeTeamFile(handle: SharedHandle, workspace: Workspace, expected: File, current: () => boolean, fileRoles?: string[]) {
  requireShareable(workspace);
  const text = await makeWorkspaceBackup(workspace, undefined, fileRoles);
  // An exclusive local writer plus a fresh content check catches a changed
  // file even when a sync provider reuses its timestamp. Network drives do
  // not provide a distributed compare-and-swap operation.
  const options = { keepExistingData: false, mode: "exclusive" };
  const stream = await handle.createWritable(options);
  try {
    await stream.write(text);
    const before = await handle.getFile();
    if (stamp(before) !== stamp(expected) || await before.text() !== await expected.text() || !current()) {
      throw new Error("The shared file or local copy changed during the write. Check again to reconcile.");
    }
    requireShareable(workspace);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => undefined);
    throw error;
  }
  const written = await handle.getFile();
  if (written.size > 26 * 1024 * 1024 || await written.text() !== text) throw new Error("Another writer changed this file. Check again before continuing.");
  return stamp(written);
}
