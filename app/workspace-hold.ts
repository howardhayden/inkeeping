// Times are observations of this browser's clock. A hold controls editing in
// the application. It cannot recall copies exported to independent storage.
const DAYS = { "7d": 7, "30d": 30, "90d": 90 } as const;
export type HoldTier = "none" | "session" | keyof typeof DAYS;
export type WorkspaceHold = {
  /** Both fields are absent on pre-hold snapshots. */
  holdTier?: HoldTier;
  expiresAt?: number | null;
};

export function isHoldExpired(value: WorkspaceHold, now = Date.now()): boolean {
  return typeof value.expiresAt === "number" && value.expiresAt <= now;
}

export function holdFields(tier: HoldTier, now: number): Required<WorkspaceHold> {
  if (tier === "none" || tier === "session") return { holdTier: tier, expiresAt: null };
  if (typeof tier !== "string" || !Object.hasOwn(DAYS, tier)) throw new Error("Choose a valid workspace hold.");
  return { holdTier: tier, expiresAt: now + DAYS[tier] * 86_400_000 };
}

export function validHold(value: object): boolean {
  if (!Object.hasOwn(value, "holdTier") && !Object.hasOwn(value, "expiresAt")) return true;
  const { holdTier, expiresAt } = value as WorkspaceHold;
  if (holdTier === "none" || holdTier === "session") return expiresAt === null;
  return typeof holdTier === "string" && Object.hasOwn(DAYS, holdTier)
    && typeof expiresAt === "number" && Number.isSafeInteger(expiresAt)
    && expiresAt > 0 && expiresAt <= 8_640_000_000_000_000;
}

export function copyHold(value: WorkspaceHold): WorkspaceHold {
  return value.holdTier === undefined ? {} : { holdTier: value.holdTier, expiresAt: value.expiresAt };
}

export function sameHold(a: WorkspaceHold, b: WorkspaceHold): boolean {
  return a.holdTier === b.holdTier && a.expiresAt === b.expiresAt;
}

export function requireActiveHold(workspace: WorkspaceHold): void {
  if (isHoldExpired(workspace)) throw new Error("This workspace hold expired. Extend the hold, export an archive copy or purge the workspace.");
}
