# Finding an earlier IN KEEPING workflow

## What was reviewed

The comparison covers the nine saved Sites versions, 58 commits reachable from the GitHub history examined, one additional earlier local commit (`3cd91c1`) and 30 intermediate local snapshots. The GitHub set includes eight branch heads, 31 pull request heads and five available merge refs. There were no tags. Several refs and local snapshots contain identical code. GitHub contained five distinct application trees and the local snapshots contained 19 distinct TypeScript trees.

The review compared exported operations, parsers, writers, storage layouts and visible controls, then followed the workflows behind renamed or moved commands. The starting Git commit for the local changes is `0b4f15c`. This is a map of the available source history. Deleted, inaccessible versions and unrecorded experiments cannot be evaluated.

## What to use now

| Earlier version | What librarians can do in the current interface |
| --- | --- |
| Sites `3ae57b9` | Explore the six practice incidents. Open a case from Overview. Use **Public discovery** for a reader’s view. Run local catalog checks under **System chain → Workspace details**. Download an escalation note from an incident’s **Notes**. |
| Sites `8c93ab5` | Start blank or reset to sample data. Search and filter records, inspect identifiers and findings, create and update incidents, add notes, edit configuration, compare and restore revisions. Use **Reports** for catalog packets, Markdown reports, local workspaces, safeguards, integrity checks and recent events. Earlier A/B/C saves have a separate review path. |
| Sites `af5f694` | In **Records → Comparison**, read the original fields, normalized output and definitions. Expand **Normalization trace** when source rule values exist. A linked case can show the corresponding record comparison. |
| Sites `bbf48cb` | Correct metadata in place, compare fields and preview or download a single formatted record. Convert an entire file from Overview or download the current catalog from Reports. All nine operational documents remain in **Catalog and operational exports**. |
| Sites `8448f74` | Create and edit archival schemas, fields, typed records and hierarchies. Review an archival file and download the typed package, DCTAP field definitions or supported descriptive exchanges. Custom fields can be carried into a working EAD file as labeled notes by explicit choice. |
| Sites `92b56e1` | Open or download notebook HTML reports. The separate **Markdown downloads** disclosure retains text handoffs. Both use the same staff and public content decisions. |
| Sites `5e69e5e`, `5de7470` | Work with service registers, inspect the full catalog and archival workbenches, and manage named workspaces, backups, persistence, saved times and deletion. The current sidebar, keyboard navigation, inline forms and folded System chain stay in place. |
| Sites `40f9788` and Git `b07a8bc`, `cafa07f`, `89ebc4e` | Review import evidence, record admission, rejection or withdrawal, inspect recovery and quarantine, verify continuity and use verified outputs. Save and reopen a named copy, compare checkpoints, duplicate a session or restore into a new lineage. |
| Git `f8275cf` | Download a source-preservation package from review. Recover the exact source bytes and review the file again. A converted file or catalog packet serves a different purpose. |
| Git `88a9cb8` through `0b4f15c` and local iterations | Filter by stage, inspect downstream impact, follow links between changes, cases and staff reports, return to the same filtered list, find an entry across registers and retain a draft on canceled navigation. Keep the focused layout, optional motion, Guide, sidebar controls and save sheet. |

## Convert files without opening a workspace

Use **Overview → Convert a file**, type `convert` in **Find**, or choose **Convert this file** in a review. Select a file, choose an output format and download. A catalog batch can be narrowed to one record. No save, verification, incident or evidence decision is required.

- Catalog choices include IN KEEPING JSON, OAI Dublin Core XML, MODS, CSL-JSON, Schema.org JSON-LD, RIS, BibTeX, CSV, TSV, MARC mnemonic and MARCXML.
- Archival descriptions can travel between native schema packages, EAD 4.0, EAD3, EAD 2002, AtoM CSV and ArchivesSpace CSV when their data fits. DCTAP CSV describes the fields. Other archival record types use native packages for typed data.
- The compatibility reader recognizes earlier Dublin Core wrappers, empty CSL identifier slots and JSON-LD local identifiers. Convert these files to current IN KEEPING JSON to retain local IDs for a new import. A transformed review cannot admit a file to the workspace.
- For earlier catalog tools, choose IN KEEPING JSON and enable **Use earlier LACL JSON**. For the first two readers only, select **Basic fields** to omit contributors and extended metadata. Unsupported formats and identifier schemes stop the download. **Reports → Catalog and operational exports → Catalog packet** adds the workspace label and revision ID. Only a workspace backup keeps the full workspace.
- Labeled EAD notes lose field types and mappings. Inspect them for restricted values before sharing. The option affects only the requested conversion or working file. The default and verified EAD writers retain strict field checks.

Read [format coverage and limits](INTEROPERABILITY.md#converting-between-formats) before exchanging real data. Keep the original.

## Recover an earlier copy

Open **Review earlier slots** on a blank Overview or **Reports → Workspace backup** in the browser profile and origin that holds the old data. The shortcut appears only when earlier slots exist. Choose the slot and review the detached copy. Opening it requires an explicit unverified decision and confirmation. Save under a name to keep subsequent work. The original stays in place. **Manage earlier slots** offers separate confirmed deletion. New saves use named workspaces with conflict checks and recovery generations.

A full backup can start a new log linked to the previous terminal hash. Keep the original backup or slot for its complete event history. A hash link cannot recreate old events. See [operating guidance](OPERATIONS.md#recover-an-earlier-browser-slot).

## Scope and evidence

The first prototype displayed controls for checks, opening an incident, exporting an escalation note and requesting a title. The first three now use actual local records. The request control had no submission path. The reader preview reports eligibility and sends no patron request. It excludes suppressed and hidden records, staff notes, local identifiers and access links. No role switch publishes the catalog.

Former drawing components, discarded visual drafts and unused hosting sign-in helpers were implementation details. New named saves replace writing into fixed slots. Current file limits, safety checks, explicit workspace admission, public notice restrictions and verified export checks still apply.

Compatibility testing replayed 48 original browser saves in isolated IndexedDB and 12 historical catalog exports. The original LACL readers were also exercised with new packets. The exercises included empty and sample workspaces, revisions, sparsely populated metadata and archival profiles. The maintained tests cover [old file readers](../tests/legacy-conversion.test.mjs), [slots](../tests/legacy-slots.test.mjs), [full audit logs](../tests/backup-successor.test.mjs), [exchange choices and templates](../tests/version-history.test.mjs), [Markdown](../tests/report-markdown.test.mjs), [reader preview](../tests/browser/discovery-preview.mjs), [keyboard recovery](../tests/browser/legacy-recovery.mjs) and [restored controls](../tests/browser/restored-workflows.mjs). These checks use synthetic data. They do not certify external library products, live hosting or spoken screen reader output.
