import { openLocalWorkspace } from "./lab-storage.ts";
import { requireShareable } from "./team-merge.ts";
import type { Workspace } from "./lab-core.ts";
import type { SavedDesk } from "./team-file.ts";

// Keep the lock only while this desk is actually linked. Never queue an
// outgoing transfer to start later after the staff member has left.
export type SharingLease = { id: string; release: () => void };
export function acquireSharing(id: string, locks: LockManager | undefined = globalThis.navigator?.locks) {
  return new Promise<SharingLease>((resolve, reject) => {
    if (!locks) return reject(new Error("Automatic sharing needs Web Locks. Use a manual backup in this browser."));
    locks.request("inkeeping/share/" + id, { mode: "exclusive", ifAvailable: true }, lock => {
      if (!lock) return reject(new Error("Another tab is sharing this workspace. Disconnect it there first."));
      return new Promise<void>(release => resolve({ id, release }));
    }).catch(reject);
  });
}

// A tab can miss a change notification. Check the exact persisted generation,
// including its audit and active bytes, before any automatic transmission.
export async function verifyOutgoing(saved: SavedDesk, local: Workspace) {
  requireShareable(local);
  const opened = await openLocalWorkspace(saved.id);
  if (opened.recoveredFromPrevious || opened.token !== saved.token ||
      JSON.stringify(opened.workspace) !== JSON.stringify(local)) {
    throw new Error("This saved workspace changed or needs recovery. Reopen it before sharing.");
  }
  requireShareable(opened.workspace);
}
