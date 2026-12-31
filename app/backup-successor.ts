import { canonicalDigest, createEvidenceWarningManifest } from "./evidence-authority.ts";
import {
  activeRevision, forkWorkspace, MAX_AUDIT_EVENTS, recordEvidenceDisposition, validateWorkspaceSnapshot,
  type EvidenceDescriptorInput, type EvidenceDispositionInput, type Workspace,
} from "./lab-core.ts";
import { consumeWorkspaceBackupReview, type WorkspaceBackupReview, type WorkspaceBackupReviewSnapshot } from "./workspace-backups.ts";

/** All backup decisions describe the original file, including a rollover. */
export async function backupEvidence(snapshot: WorkspaceBackupReviewSnapshot): Promise<EvidenceDescriptorInput> {
  const { digest, filename, bytes, workspace, envelope: { parserProfile } } = snapshot;
  const warningManifest = await createEvidenceWarningManifest(digest, parserProfile, [{
    severity: "warning", code: "STRUCTURE_ONLY_AUTHORITY_UNVERIFIED", entityId: null,
    label: "Backup structure is not authority",
    detail: "Backup validation and internal consistency do not establish origin, custody, completeness, or truth.",
    occurrenceKey: "semantic-authority-boundary",
  }]);
  return {
    source: { kind: "workspace-backup", filename, format: parserProfile, bytes, sha256: digest },
    review: { structuralStatus: "passed", canonicalPayloadSha256: await canonicalDigest(workspace), parserProfile, warningManifest },
    scope: { kind: "workspace", entityIds: [workspace.activeRevisionId] },
  };
}

/**
 * Only an explicitly admitted full ledger can start a new in-memory lineage.
 * Recheck the original review after confirmation. The predecessor file keeps
 * the full event history. The successor retains its terminal hash and all
 * evidence, without inheriting a local save or continuity checkpoint.
 */
export async function openBackupSuccessor(reviewed: WorkspaceBackupReview, disposition: EvidenceDispositionInput): Promise<Workspace> {
  const decision = structuredClone(disposition);
  if (decision.decision !== "admit-unverified") throw new Error("A successor requires explicit admission as unverified.");
  const snapshot = await consumeWorkspaceBackupReview(reviewed);
  if (!snapshot) throw new Error("The backup review changed. Review the original file again.");
  const original = snapshot.workspace;
  if (original.audit.length !== MAX_AUDIT_EVENTS) throw new Error("Only a full backup ledger needs a successor.");
  const evidence = await backupEvidence(snapshot);
  const successor = await forkWorkspace(original, original.name);
  const next = await recordEvidenceDisposition(successor, evidence, decision, "Open workspace backup as unverified evidence", {
    outcome: "applied",
    reason: "workspace-backup-opened",
    detail: "Opened the full backup in an unverified successor. Its first event records the predecessor's terminal hash.",
    resultingRevisionId: original.activeRevisionId,
    resultingRevisionDigest: activeRevision(original).digest,
  });
  // The evidence registers have their own bounds. Refuse an invalid result
  // before the caller replaces the open session.
  return validateWorkspaceSnapshot(next);
}
