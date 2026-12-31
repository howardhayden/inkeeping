import { canonicalDigest } from "../../app/evidence-authority.ts";

// Both pre-archive and archival slot formats preceded terminal state binding.
export async function legacy({ archived = false, count = 2 } = {}) {
  const createdAt = "2026-08-31T00:00:00.000Z";
  const content = {
    records: [], config: { resolverBase: "", proxyPrefix: "", defaultPickupLocation: "", memberCode: "" },
    ...(archived ? { archiveSchemas: [], archiveUnits: [] } : {}),
  };
  const revision = { id: "REV-1", parentId: null, createdAt, label: "Empty baseline", digest: await canonicalDigest(content), ...content };
  const audit = [];
  for (let sequence = 1; sequence <= count; sequence++) {
    const event = {
      sequence, at: createdAt, role: "Local operator", action: sequence === 1 ? "Initialize" : "Review",
      target: revision.id, outcome: "accepted", previousHash: audit.at(-1)?.hash ?? "GENESIS",
    };
    audit.push({ ...event, hash: await canonicalDigest(event) });
  }
  return {
    schema: "library-access-continuity-lab", version: 1, name: "Reading room", createdAt, updatedAt: createdAt,
    activeRevisionId: revision.id, revisions: [revision], incidents: [], audit,
  };
}
