# Hand off a shift

Start in one tab. When you are ready, open **Team** in the toolbar. On a small screen, use the people icon or the hold countdown. **Hold** controls the local deadline. **Send feedback** prepares a draft. Opening the panel alone shares nothing.

Keep a named local copy and an independently protected backup. A handoff contains the saved workspace, including its history, configuration, evidence and free-text notes. It excludes the large catalog staging area, original source packages, unfinished forms and independent continuity proofs. Review sensitivity before connecting. An incident may have a short public summary while the associated workspace still contains restricted data.

## See who is sharing

Open **Team** to see the roles at the top of the panel. Enter a job function such as *Cataloging* or *Systems*. Omit personal names and contact details. Roles are self-reported and never establish identity or grant permissions. Verify a person independently before sharing sensitive work.

- **Live room** shows the host and each connected guest, including colleagues with the same role. **You** marks your seat. The toolbar shows a participant count and its accessible label and hover text include the roles. After the first encrypted transfer, roles update as people join and leave, without requiring an edit or save.
- **Shared file** shows up to eight recent, distinct role labels in the file. The newest label reflects the latest registration or saved change. Joining or reconnecting with a new role writes that label after review, even if you make no edits. Other desks see it on their next successful file check. A file cannot tell you who is currently online. Disconnecting does not remove labels from the file. Ordinary manual backups omit this header.
- **Local** keeps the work in this browser. Opening Team alone or typing your role before pairing or linking sends nothing. A role or policy reference recorded in a workspace evidence decision remains part of that workspace and its backups, separate from any live list.

## A desk-to-desk exercise

1. In a blank tab, explore the sample and open **System chain**. Pick a blocking finding and look up the affected title in Records. Check the service stage and the linked incident.
2. In Incidents record what failed, which access route you checked, who owns the next action and how that person can tell when service has recovered. Link the proposed revision to the incident in Changes. Save a workspace named after the shift.
3. Choose a transfer below. Have the next desk read back the same title, failure point and next action. Ask them to add a note and save. Check the result before leaving.
4. For a narrower handoff, use the staff report or a working file in Reports. Keep the full backup separately. A receiving catalog, service platform or ticketing system remains in charge of production changes.

## Choose a transfer

**Manual.** Choose Team → Manual handoff → Download backup. Use an approved private channel. The receiver opens Reports → Local workspaces, reviews the backup and records a decision. This path works without native file pickers or a live connection.

**Shared folder.** Use a browser that supports both file pickers in a secure context. A file must be accessible on the device, including through a mounted network share or a synchronized folder. The app does not sign in to a drive provider.

1. On the sending desk, save a named workspace. Under Team enter the operator role and policy or ticket. Check the permission statement for this session. Choose **Link shared folder file** and create a new empty `.inkeeping.json` file in an approved location. The file is plaintext. Use folder permissions to limit who can read or change it.
2. On the receiving desk start with a blank tab. Enter the role and policy, confirm the permission and choose **Open shared file**. Grant read and write access. Review the counts and origin, then choose **Save as new unverified workspace**. If the name already exists, open the earlier desk and reconnect or rename the earlier copy first.
3. Save applied edits locally. Each linked desk checks the file about every three seconds. **Check now** requests a fresh read. An unfinished form, unsaved edit or stale tab pauses automatic application. Closing the sheet leaves sharing active. **Disconnect file** stops this session. After reopening the named copy, repeat the permission step and choose **Reconnect file**. **Forget link** removes the saved handle, baseline and any waiting branch after confirmation.
4. A local writer stages its file, checks the prior timestamp, size and exact content before closing, then checks the written copy. A provider may still create conflicting copies or reorder deliveries across devices. This protocol has no global file lock. Keep both originals and reconcile provider conflicts separately before resuming.

**[Live room](ROOMS.md).** On [inkeep.ing](https://inkeep.ing/), choose **Team → Open IN KEEPING Rooms (new tab)**. Both people use [rooms.inkeep.ing](https://rooms.inkeep.ing/) with no server setup. The link does not transfer data. To bring a saved desk, [review a backup](ROOMS.md#working-on-different-devices) on the Rooms site. The host saves a named copy and creates an invitation. The guest opens the link in a fresh tab or uses the corresponding saved team copy and prepares a reply. Both must enter a role and policy reference and confirm sharing. Verify the sender of the reply before choosing **Connect guest**. The guest reviews the first copy. Cloudflare relays encrypted updates and can see connection metadata. Keep the host tab open. Each desk retains its saved copy when the room closes. See [connection choices and steps](ROOMS.md) for the full handoff.

One workspace can remember one route at a time. Forget the old link before moving to a new route. When switching from a team file to an older app that cannot read the role header, use an ordinary manual backup from the current app.

## When copies differ

The latest saved generation serves as one local outgoing change set. The team store keeps the last common snapshot and, when needed, a pending branch. Reconnecting compares the two active states against that base. Incoming files and peer messages pass through the same backup quarantine, structure, digest and audit checks. The session permission admits applicable updates as **unverified**, records the evidence decision and clears outward verification on save. An operator must explicitly choose a first incoming workspace.

- Separate entities and different fields on the same entity can merge. Incident notes have individual IDs and preserve their order within each branch. Existing log entries with incompatible text stop automatic reconciliation.
- When the same field changed in both copies, choose **Your offline version**, **Shared version** or, for supported text fields, **Combine text**. Review all choices before **Save reconciled revision**. If the local workspace changed during review, save it and compare again. The application revalidates the result and checks the saved generation before committing.
- An incoming shorter hold takes precedence. A longer hold cannot silently renew a shorter one. Disconnect to manage divergent local retention policies. An expired or session-only copy cannot sync.
- A shared change produces a local revision with its own parent. Incoming revision bodies referenced by links are retained when needed. The application records the incoming checkpoint. Each desk retains its own audit sequence. Back up both desks to preserve both original histories.
- On transient file errors the check interval increases to at most a minute. A stale tab, invalid backup, missing parent, transfer limit or unknown lineage requires review. Keep both files. Never resolve a failed check by replacing the only saved copy.

## Feedback

Choose **Team → Send feedback** and select a role. Name, institution and note are optional. Inspect the read-only JSON or turn off diagnostics. The browser constructs the draft locally. A GitHub draft URL discloses its contents to GitHub when opened, even before submission. The email action opens a draft with the recipient left for you to choose. Copying uses the system clipboard. Review free text yourself. It is never appropriate to include restricted records, credentials or private vulnerability reports.

See [holds and history](HISTORY.md), [large catalogs](LARGE-BATCHES.md) and the [institutional design](INSTITUTIONAL.md).
