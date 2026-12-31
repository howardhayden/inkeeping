import { prepareLegacySlotForReview } from "./lab-core.ts";
import { readLegacySlot, type LegacySlot } from "./lab-storage.ts";
import { makeWorkspaceBackup, reviewWorkspaceBackup, WORKSPACE_BACKUP_MIME, type WorkspaceBackupReview } from "./workspace-backups.ts";

export { deleteLegacySlot, inspectLegacySlotForDeletion, listLegacySlots, type LegacySlot, type LegacySlotDeletion } from "./lab-storage.ts";

/** Create a review capability in memory. Never promote, move or overwrite the old slot. */
export async function reviewLegacySlot(slot: LegacySlot): Promise<WorkspaceBackupReview> {
  const { value } = await readLegacySlot(slot);
  const workspace = await prepareLegacySlotForReview(value, slot);
  const backup = await makeWorkspaceBackup(workspace);
  return reviewWorkspaceBackup(new File([backup], `legacy-slot-${slot}.in-keeping-workspace-backup.json`, { type: WORKSPACE_BACKUP_MIME }));
}
