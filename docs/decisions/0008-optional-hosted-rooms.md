# ADR 0008 · Optional hosted rooms

**Status** — Accepted for the optional Rooms site on 2027-01-01. This decision supersedes the single-site assumptions of ADRs 0001, 0002 and 0005 for that site only.

## Context

Direct browser discovery can fail across devices and networks. Staff need to share a saved copy without changing privacy settings, installing a server or opening a public room directory.

## Decision

Keep the binding-free apex site. Serve the optional workbench and relay together on [rooms.inkeep.ing](https://rooms.inkeep.ing/) using [a separate Worker](../../rooms.wrangler.jsonc). Disable alternate origins, Worker observability and application telemetry. Only the dedicated browser transport worker has permission for the same-site socket. Each guest needs a private invitation and a reply approved by the host. The relay forwards encrypted frames in memory.

## Consequences

Each site has separate browser storage. A deliberate backup transfer starts a new local lineage. The host controls the roster and each participant can retain a copy. The provider handles traffic metadata and controls delivery of the application. One shared hub imposes capacity limits. Interruption loses active connections. Reconcile local copies after pairing again. See [Live rooms](../ROOMS.md) and [the threat model](../THREAT_MODEL.md).

## Verification

Review [site admission](../../tests/room-site.test.mjs), [relay limits](../../tests/room-hub.test.mjs) and [reply binding](../../tests/bound-pair.test.mjs). Follow the [Rooms release procedure](../DEPLOYMENT.md#rooms-release) for deployed headers, asset verification and a synthetic handoff.
