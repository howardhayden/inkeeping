# Changelog

This project follows Semantic Versioning for application releases. Interchange and storage schemas retain their own explicit versions.

## Unreleased

### Added

- [IN KEEPING Rooms](https://rooms.inkeep.ing/) lets one host and up to three guests share a workbench without installing a server. Each guest needs a private invitation and host-approved reply. The optional relay forwards encrypted messages in memory. [Private rooms and local tabs](docs/ROOMS.md) remain available.
- [Hosted browser checks](docs/releases/2027-01-01-rooms.md) cover the live site, ordinary DNS lookup, certificate validation, guest replies, shared edits and departures.
- VoiceOver announces the field name and full date on entry to a native date control. Leaving or closing a room moves keyboard focus to the notice about retained copies.
- Keyboard focus through pairing and error recovery, clearer groups, and reflow fixes at narrow widths. Pending changes persist as bounded bytes to accommodate private WebKit sessions.

- Self-reported roles for room participants and recent roles on linked files, with separate host, guest and current-user labels.
- Shared inline controls and consistent fog transitions across pages, linked readers and sheets. Reduced motion and forced colors keep navigation immediate.
- [Sharing and release checks](docs/WORKBENCH_SECURITY.md) for competing tabs, saved generations, direct channel descriptions, worker message validation, processing deadlines and source-to-build integrity.

- Optional [team handoffs](docs/TEAM.md) through a linked file or a direct encrypted room, with unverified evidence review, offline reconciliation and pinned conflicts.
- [Workspace deadlines and per-record history](docs/HISTORY.md), including explicit expiration review and a compatible IndexedDB upgrade. The previous rolling 20-revision cutoff has been removed.
- [Streaming catalog inspection](docs/LARGE-BATCHES.md) in a same-origin worker with temporary indexed storage, windowed rows and reviewed extracts.
- An opt-in feedback draft with aggregate diagnostics, a visible preview and an option to omit diagnostics.

- [Compatibility with earlier workflows](docs/VERSION_HISTORY.md) includes a reader preview, catalog rechecks, normalization traces, incident escalation notes, recent audit events, Markdown handoffs and blank staff templates.
- Earlier Dublin Core, CSL-JSON and JSON-LD files can be converted locally. Earlier LACL catalog packets and labeled custom EAD notes are optional downloads.
- A/B/C browser slots can be reviewed as detached copies or deleted individually after confirmation. Full backup logs can continue in a linked successor.

- **Convert a file** creates a local catalog or archival download without workspace admission, a decision form, or verification. Preview a batch or select an individual catalog record. MARCXML is available for output as well as input.
- Working copies for records, catalogs, archives and service registers, plus operational drafts and a redacted staff notice. Verified exports and public notices retain their existing checks.

- Keyboard guidance, a shortcut past the system chain and five keyboard-only library workflows that check recovery and staff files. List activation opens the selected entry. Applying a note stays in Notes. VoiceOver’s Control–Option modifier is reserved on Apple devices.
- Practice from empty views, direct controls for title edits, notes and visibility, a save command beside each applied edit and a chooser for reopening named browser copies.
- **Find** lets staff look up incidents by catalog title, distinguish copies by location and visibility, and open service and archive entries directly. A collection can have an assigned local ID alongside its reference code.
- Incident timelines show when staff last updated the local copy. The downloaded Technical report has section shortcuts, related titles and timing context for staff-selected changes.
- First-visit guidance, task search across service registers, and a workspace save sheet available without leaving the current item. Import decisions, full revision restores, and export blockers explain their consequences before action.
- Interactive System chain with six stages, a shared issue queue, distinct affected record counts, recent changes and a pausable flow animation.
- Staff links between retained revisions, incidents and the Technical report timeline. Incident paths distinguish upstream changes from other associations.

- Catalog and archival review downloads now offer native source-preservation packages with exact original bytes, metadata, complete review snapshots and SHA-256 integrity checks. Import includes a recovery workflow that verifies the package and downloads the original source without applying stored review claims.

### Maintenance

- Pointer and touch navigation now share the same fog transition across the seven work areas, Find, the compact menu and linked items. In-place changes reveal only the affected reader or results. Team uses the same sheet transition as the other dialogs.

- Updated affected build tooling and locked transitive dependencies to address dependency-audit findings before release.

### Changed

- Updated the current license, notice, citation and site attribution to Hayden Kiley. The original 1.1 license remains in the historical archive.
- Gave the reading room a timber roof lantern, a double-height reading window and rows of illuminated bookshelves.
- Restored light Jost across the workspace. Records and Incidents now have section controls and in-place editing. Services and Archives share the adjustable divider. Changes pairs history with the active editor, and Reports keeps document actions and local workspace controls together.
- Replaced raised actions with text commands. Search fields use a soft lower shadow. Native dropdowns grow a branch of choices in supporting browsers. Escape dismisses a menu without dismissing its editor.
- Made values directly editable in the inspector, configuration, workspace and intake forms. A green branch follows the current row. Record details and service access settings expand on demand. Escape can undo one field without losing the rest of a draft.
- Added single-file drop, a separate decision step for catalog imports, protected disposition drafts and keyboard submission for ordinary edits. Service time fields display local time and retain the full original instant on unrelated edits.
- Improved orientation and focus when moving between Overview, record findings and incidents. Related records can be inspected from a duplicate finding.
- IndexedDB v4 keeps existing generations and blocks older readers. A failed readback after a committed save now offers a fresh open and clears prior proof.

- Normalized the active proprietary policy to the canonical 1.1 text and
  copy-specific historical boundary while retaining the 1.0 commercial baseline
  as historical evidence.
- Aligned package, citation, license-map, documentation, and generated-SBOM
  validation surfaces with `LicenseRef-Hayden-Proprietary-1.1`.
- Retained the exact superseded 1.0 terms under `LICENSES/HISTORICAL/` as
  hash-pinned historical evidence rather than an active grant.
- Established a prospective proprietary commercial baseline while preserving
  valid earlier MIT, PolyForm Noncommercial, Creative Commons, platform, and
  third-party rights within their actual scope.
- Added a fail-closed licensing-policy check to the release gate and stopped
  publishing deployable `dist` output as a GitHub Actions artifact.

## 1.0.0 — 2026-08-20

### Added

- Blank-start browser-local workbench with named IndexedDB workspaces, verified generations, stale-tab rejection, and recovery.
- Catalog quarantine, record comparison, findings, correction revisions, and ten exchange outputs.
- Custom archival schemas, ten archival record types, sixteen field kinds, EAD/DCTAP/AtoM/ArchivesSpace exchange, and hierarchy validation.
- Eight-domain service-register model with sixteen operating record types.
- Incident, configuration, revision, rollback, audit, workspace-backup, Technical Report, and Public Notice workflows.
- Static Cloudflare production topology, strict response policy, GitHub assurance workflows, SBOM generation, governing operating documentation, and an institutional review dossier.
- Shared 100-row pagination with selected-record page reconciliation for large indexes.
- Storage inspection and explicit quarantine reconstruction into a new workspace while retaining the source bytes.

### Security

- Exact XML namespaces and direct MARC/DC structures; bounded linear XML pre-scan before DOM construction.
- Explicit rejection instead of silent array or tagged-line truncation.
- Strict bounded BibTeX parser with nested-brace support and rejection of macros/concatenation.
- Exact RIS and MARC mnemonic line grammars: only one blank separator between complete records is accepted; malformed, leading, repeated, and intra-record blank lines reject.
- Workspace-backup version 2 requires the literal `plaintext-json-not-encrypted` protection marker and the interface identifies downloads as plaintext JSON.
- Custom archive schema and service text must already be canonical NFC without surrounding whitespace; required definitions and values cannot be whitespace-only.
- The application EDTF subset requires valid date atoms, paired bounded set/list delimiters, and real fully numeric calendar dates.
- EAD4, EAD3, and EAD 2002 exports reject populated custom fields, altered populated-core kinds/cardinalities/mappings, and mismatched scalar/array shapes rather than dropping, relocating, or joining values; the lossless schema package remains the preservation path.
- OAI DC rejects semantic attributes, while MODS accepts only a closed, value-validated attribute set and retains accepted attributes as source evidence.
- Archive-editor vocabularies and repeatable values split only on newlines, preserve an empty draft line while typing, and discard only zero-length lines on commit; semicolons and surrounding whitespace remain data for canonical validation.
- No public server runtime, application telemetry, remote import, or workspace-content transmission path.

### Compatibility

- Backup schema is `in-keeping/workspace-backup` version 2. Version 1 `in-keeping/private-workspace-backup` envelopes remain reviewable.
- Legacy browser database and storage namespace remain unchanged to avoid stranding saved work on the same origin.
- EAD, MARCXML, MODS, and OAI Dublin Core support is an internally tested structural profile; official external XSD and receiving-product validation remain release evidence, not repository claims.
