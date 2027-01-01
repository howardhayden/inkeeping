# Revision history and workspace holds

A catalog correction should still be visible after another desk has made dozens of configuration changes. **Changes → Revision history** keeps the full chain that arrived with this workspace and appends new revisions without rotating away the oldest one.

## Find a change

1. In **History for**, choose Catalog records, Service records, Archival records, Archival schemas or Configuration.
2. For a record set, type part of its ID or choose an exact ID. The suggestions include removed records. An exact ID takes precedence over partial matches.
3. Open **Compare values** on a single-record change to see the fields that changed. The first appearance is an addition relative to the retained history. It may predate the start of that history.
4. Return to **All changes** to see the whole sequence and any references that survive from older copies. Each page lists up to 30 revisions.

A set view shows changes to the selected set. An ID view follows that record within the set, even through removal and restoration. Repeated copies of an unchanged record disappear from that view. The underlying workspace keeps complete snapshots so links, comparisons and integrity checks still refer to the same revision bodies.

**Restore affects the entire revision**, including catalog data, configuration, archives and service records. It appends a new revision and leaves incident history intact. To apply a single correction, review the earlier value, return to the record and edit just that field.

Older builds discarded revision bodies after 20 versions. An older backup may therefore contain references with no restorable body. These references remain visible. An earlier backup containing the actual body is required to recover it.

## Plan for capacity

History shares the existing workspace budget. There is no separate rolling quota per record or set. Saving requires a serialized workspace of at most 25 MiB, enough browser storage, and a successful bounded inspection. Adding a revision reserves 2 KiB for the next event before accepting its snapshot. JSON arrays and the audit ledger each support at most 5,000 entries. A dense set can reach the byte or inspection budget first. A capacity error stops the action and leaves the prior revision in place.

Keep a full backup before moving a smaller set into a fresh workspace. A working file can carry selected records but does not carry all history. Starting a successor audit log preserves its predecessor’s terminal hash and still retains the revision bodies. A successor log alone cannot free snapshot space. If the log is full when a hold expires, export an archive and review it as an unverified successor to renew its hold.

## Choose a hold

| Choice | Effect |
| --- | --- |
| No deadline | Existing behavior. An operator may save a named browser copy and delete it later. |
| Session | The open copy stays in memory. Saving to IndexedDB and team sync are disabled. A deliberate backup download can survive the session. |
| 7, 30 or 90 days | A deadline is recorded from the browser clock in full 24-hour days. Reopening or saving does not restart the timer. |

At expiration, editing stops. **Export archive copy** keeps a plaintext JSON copy with its original deadline. **Purge now** removes the named browser copy, including its generations, anchor and team checkpoint. An operator whose policy allows it can explicitly extend the same term. Renewing an expired backup requires the original reviewed file and explicit admission as unverified evidence. The new audit event records the renewal. The source file stays unchanged.

Local expiration locks a copy for review. No background process runs while the browser is closed. The browser clock can change. This feature cannot guarantee destruction or enforce a records schedule against someone with independent copies or device access. Check shared files, staged large batches, downloads, other profiles, devices and backups separately.

## Compatibility and checks

IndexedDB v5 adds a team store and leaves existing saved payloads and continuity anchors in place. Older readers cannot open the upgraded database. Earlier backups that omit both hold fields still open with no deadline. When present, the hold tier and timestamp must agree across the workspace, manifest and backup header. The workspace audit binds both fields.

[Storage tests](../tests/lab-storage.test.mjs), [hold and history tests](../tests/holds-history.test.mjs) and the browser walkthroughs for [history](../tests/browser/revision-history.mjs) and [holds](../tests/browser/workspace-tools.mjs) exercise migration, header tampering, expiry, renewal, team cleanup, filtered history and restoration.
