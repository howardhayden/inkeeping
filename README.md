# IN KEEPING

[Open IN KEEPING](https://inkeep.ing/) · [Staff guide](docs/STAFF_GUIDE.md) · [Project on hah.dev](https://hah.dev/projects/in-keeping/) · [License](LICENSE)

IN KEEPING is an operational, browser-local workbench for library systems continuity. It gives librarians one bounded place to quarantine exchange files, compare source evidence with normalized records, define archival schemas, maintain cross-department operating registers, record incidents, make reversible changes, and prepare handoff documents when an authoritative platform is incomplete, unavailable, or changing.

It is not a game, simulation, ILS, ERM, archival management system, preservation repository, identity provider, proxy, or institutional system of record. It does not call vendor APIs or fetch imported URLs. The main site serves static assets. The optional Rooms site also relays encrypted transfers. Workspace processing and persistence occur in the browser.

The name describes the work rather than a product category. “In keeping” joins custodial responsibility, continuity, and fitness to context without turning the project into an acronym. The legacy storage namespace remains stable so earlier browser-local work is not stranded by the name.

IN KEEPING was inspired by MDLS Fall 2023 at UC.

## Working with a team or a large catalog

Start locally without an account. For a shift handoff, **Team** in the toolbar opens [manual transfer, shared files and live rooms](docs/TEAM.md). Save a named copy before hosting. A colleague can open a new handoff in a blank tab. Incoming updates remain unverified. Conflicting fields wait for an explicit choice.

- **Different devices** can use [rooms.inkeep.ing](https://rooms.inkeep.ing/) without configuring a server. On [inkeep.ing](https://inkeep.ing/), choose **Team → Open IN KEEPING Rooms (new tab)**. Both people must use the Rooms site. The link leaves your saved copy on the main site. The host creates an invitation. The guest sends a private reply. Verify its sender before choosing **Connect guest**. See [Live rooms](docs/ROOMS.md) for the steps, limits and how to move a local save.
- For tabs in one browser profile, use **Invite another tab**. Static hosting retains direct WebRTC rooms. Staff networks can also run an optional [private server](docs/ROOMS.md#private-https-installation).
- **Team → In this room** lists the host, guests and your own role. A linked file shows recent roles instead. These are self-reported job functions. See the [workbench security review](docs/WORKBENCH_SECURITY.md) before sharing.
- **Team → Hold** sets a session-only copy or a 7, 30 or 90 day deadline. The default has no deadline. At expiry, export, renew or purge the locked copy. [Changes → Revision history](docs/HISTORY.md) follows a record or set without a rolling 20-revision cutoff.
- **Import → Inspect a large catalog** streams [CSV, TSV, KBART and MARC](docs/LARGE-BATCHES.md) into a temporary index with a 500,000-row and 512 MiB ceiling. Search and select a working set. Full admission and editing still have a 1,000-record limit.
- **Team → Send feedback** previews optional aggregate diagnostics before you open a GitHub or email draft or copy it. No feedback server is involved.

[Institutional hosting](docs/INSTITUTIONAL.md) remains a design for a future paid order. The local edition has no hosted database or account gate.

## First use

Choose **Convert a file** on Overview to [change metadata formats](docs/IMPORTS.md#convert-a-file-without-importing-it) without importing or verifying records. Select or drop a file, choose a format and download it. From any view, open **Find** and type `convert`. From an import review, choose **Convert this file**. The original file, workspace, drafts and audit history stay unchanged.

Choose **Explore sample data** to practice. Try a stage on Overview to narrow the issue list. Findings come from record checks. Incidents are problems staff track. Choose **Find** and type `Coastal adaptation` to see the catalog record and its incident together. You can also enter a service title, an archival reference or work terms such as `subscriptions` or `conservation`. Every view has a short **Guide**.

Text with a dotted underline can be edited in place or selected as a command. Applying an edit or adding a link changes the open tab. To keep the work, choose **Save workspace…** beside the change confirmation. Name the copy and wait for confirmation before closing the tab. To return, open **Saved workspaces** in the same browser profile and choose the copy by name. [Follow an incident through the workspace](docs/SYSTEM_CHAIN.md).

For older files, saved slots or familiar commands that have moved, see [Finding an earlier IN KEEPING workflow](docs/VERSION_HISTORY.md). To check what readers see, open **Public discovery** from a populated Overview or Records. This local preview sends no requests.

## Operating model

Startup is blank. Choose **Explore sample data** on the empty Overview or **Sample data** in Import. Both require an explicit action. A working copy begins in memory. The operator explicitly creates a named workspace or accepts a first team handoff to persist it. Local edits require a save. While connected, incoming changes can be saved under the sharing permission. Large-file inspection uses a separate temporary encrypted index.

```text
untrusted file → bounded parser → quarantine review → explicit evidence disposition
                                                             ↓ admit-unverified only
                              destination revalidation → unverified-evidence revision
                                                             ↓
                              named saved workspace → click-time output verification
```

Adding catalog or archival data to the workspace or opening a reviewed backup requires an explicit `admit-unverified`, `reject`, or `withdraw` disposition. The decision binds the selected source, structural review and canonical payload digest, parser profile, entity scope, and the operator's claimed origin/custody, role, rationale, policy reference, and browser-clock time. A separate content-bound application record says whether that exact decision was applied or not applied, why, and—when applied—which revision ID and state digest resulted. Reject, withdraw, destination conflict, and capacity refusal therefore remain in the workspace instead of disappearing merely because no content revision was created. These decisions deliberately have no local “verified,” “trusted,” or “authoritative” state. `admit-unverified` is the only disposition that can apply an import or replace the working session with a reviewed backup. A withdrawal cannot launder retained active content; historical decisions remain reportable even after their scoped content is removed.

The workbench opens with the sidebar and System chain folded. The first toolbar button opens the numbered sidebar. Light Jost, green text commands, fine underlines and branching menus follow hah.dev. Dropdowns keep native selection, keyboard and validation behavior. Browsers without customizable select support use their own pickers. **Find** (⌘K or Ctrl+K) searches the seven views, catalog records, incidents, service entries and archival descriptions in the working copy. **Back** and **Forward** follow the views visited in this tab since loading the app. Drop one file onto the empty Overview or use **Import** to review it. **Continue** opens the decision form. **Back to review** keeps the draft. Expand [System chain](docs/SYSTEM_CHAIN.md) above the issue list to see six stages in three pairs. Two short strokes and the word **Blocked** identify an interruption. The flow can be paused. Jost is self-hosted under the included [SIL Open Font License](public/fonts/OFL.txt).

Records, Services, Archives and Incidents share a resizable list and inspector. Click a title, service value, or incident next action to edit it in place. Return finishes a single line and keeps focus there. Escape restores the value on entry or at the last single-line Return. Other drafts stay intact. **Edit record** and **Update incident** also open their editors. In an editor, ⌘Return or Ctrl+Enter applies a change to this tab after validation. Use ⌘S or Ctrl+S to open workspace options and explicitly save in this browser. **Guide** includes keyboard instructions for the current view.

## Implemented surface

- Overview starts with **Blocking** when the queue includes both blockers and other issues. Select **All** for the complete list, **Findings** or **Incidents** for one kind, or choose a stage in the System chain. Focus a stage to highlight matching rows. Use Up and Down to move through the list, open a result to inspect its evidence, then return to the highlighted row.
- Link revisions to incidents or the staff Technical report in **06 Changes**. The incident timeline shows the path and timing for the selected association.

- Source preservation: catalog and archival reviews offer a native package containing exact source bytes and the complete review. Import can reopen it, verify digests and recover the original file. Packages must be downloaded separately from workspace backups; see [source preservation](docs/SOURCE_PRESERVATION.md).

- Catalog import: MARCXML, MARC mnemonic, OAI Dublin Core XML, MODS XML, IN KEEPING JSON, CSL-JSON, Schema.org JSON-LD, RIS, strict bounded BibTeX, CSV, and TSV.
- Catalog output: IN KEEPING JSON, OAI Dublin Core XML batch, MODS XML, CSL-JSON, Schema.org JSON-LD, RIS, BibTeX, CSV, TSV, MARC mnemonic, and MARCXML.
- Archival records: versioned custom schemas for description, accession, authority, agent, repository, digital object, rights, event, subject, and location records using 16 explicit field kinds.
- Archival exchange: EAD 4.0, EAD3, EAD 2002, AtoM description CSV, an ArchivesSpace archival-object crosswalk CSV, DCTAP, and a lossless schema package.
- Operating registers: 16 typed records across Collections, Electronic Resources, Discovery, Preservation/Conservation, Technical Services, Special Collections/Archives, Data Services, and Rare Books/Manuscripts.
- State: revision history by record and set within the 25 MiB workspace budget, 5,000 linked audit events, 500 incidents, 500 change links, 50 named local workspaces, optimistic multi-tab concurrency, a current and one prior internally validated, manifest-digest-bound generation, and explicit recovery.
- Documents: system inventory, configuration register, incident ticket, vendor escalation, change request, postmortem, rollback runbook, access-control matrix, continuity checklist, Technical Report HTML, Public Notice HTML, and a full workspace backup.

Catalog review and the Technical Report preserve two complete catalog blocks: **Original input** (bounded reconstructed source evidence) and **New output** (the canonical catalog record). Archive and service sections instead label **Entered active values** and **Canonical active record** because those models do not retain a separate per-record original-source version. The Technical Report renders the active workspace state and revision/audit indexes; it is not a complete historical record and does not establish authenticity, custody, or evidentiary completeness.

**Working files** use applied changes from this tab. Choose **Export** in Records for one record or **Catalog and operational exports** in Reports for the whole catalog and staff drafts. Archives and Services also offer working downloads. They require no named save or verification. Finish or discard edits first. Working copies, sample files and staff drafts carry distinct filenames. Review privacy, visibility and [crosswalk losses](docs/INTEROPERABILITY.md#converting-between-formats) before sharing any file.

**Verified exports** and public notices retain the ordinary outward artifact checks. Imported or restored content stays unverified. IN KEEPING does not convert that external decision into a local trusted status. The output barrier follows unverified evidence into the active revision; removing the scoped entities ends the active barrier without deleting the historical decision, while withdrawal alone never releases retained content. Locally entered archive and service records have no source-level authority binding and are conservatively blocked from ordinary outward families.

An unsigned local continuity receipt is diagnostic comparison material only; matching one cannot unlock ordinary outward output. For an ordinary outward action, the exact named saved generation must instead match a P-256 signed witness chain whose terminal is named by a trust policy, and the policy must match the exact current SHA-256 obtained through a separate trust channel. The policy file cannot authorize itself. Save, rename, and reload clear this process-local external proof, and a later generation needs a newly signed terminal and current policy verification.

For verified exports the interface renders from the reopened saved snapshot and constructs the immutable file before final activation. It then repeats the saved-state, external-continuity, evidence, and exact artifact-byte checks and opens one readonly IndexedDB transaction across the manifest, generation, and local-anchor stores. The storage layer accepts only that `File` plus an open/download disposition; it exposes no arbitrary activation callback. The synchronous browser activation request runs only after the exact saved workspace and anchor have matched while that snapshot remains held. Earlier writes are observed and later writes to those stores wait until the activation request returns. This fence does not prove that the browser or operating system persisted or opened the file, prevent a later write, provide continuing freshness, or grant publication authority. A Technical Report, plaintext workspace backup, and unsigned local receipt remain explicit diagnostic, recovery, or comparison artifacts.

## Security and privacy boundary

Local mode uses no analytics, automatic telemetry, cookies, remote fonts or imported-URL requests. Choosing a shared file permits plaintext writes to the selected location. Joining a live room permits encrypted transfers of the saved workspace to the paired browsers. Feedback leaves the tab only when you choose a destination. Cloudflare may process ordinary request metadata at both sites. On the Rooms site it can also see socket addresses, timing and transfer sizes. IndexedDB and downloaded workspace backups are plaintext and rely on browser profile, device, filesystem, and institutional controls for confidentiality.

Imports remain untrusted after structural review and explicit application. Controls include fatal UTF-8, byte and cardinality limits, a linear XML pre-scan, exact official XML namespaces, DTD/entity/processing-instruction rejection, exact DTO reconstruction, prototype-key rejection, public-HTTPS validation without requests, formula neutralization, exact successful-review binding, content-bound unverified disposition, apply-time destination revalidation, atomic IndexedDB writes, and state/payload digests. Structural validity and internal SHA-256 links detect defined mismatch; they do not establish truth, authorship, custody, completeness, authority, trusted time, or nonrepudiation. An externally signed continuity witness establishes only checkpoint correspondence under the selected, exactly pinned policy. IN KEEPING does not establish the policy's custody, the signer's institutional authority, the baseline's truth or completeness, or trusted chronology. Workspace backups exclude the separately stored local continuity checkpoint, and an unsigned continuity receipt is comparison evidence rather than a workspace backup or authenticity proof.

See [Security](SECURITY.md), [Threat model](docs/THREAT_MODEL.md), and [Privacy and data governance](docs/PRIVACY_AND_DATA_GOVERNANCE.md) before using non-synthetic records.

## Owner-authorized development

These commands are for the Owner and expressly authorized collaborators or
agents performing assigned project work. Repository availability and build
instructions are not an independent grant to run, modify, redistribute,
self-host, or reuse the implementation.

Required runtime: Node.js 22.13 or later. Exact dependencies are locked.

```sh
npm ci
npm run dev
```

Production assurance:

```sh
VITE_SITE_URL=https://inkeep.ing npm run release:check
```

That gate runs lint, all TypeScript surfaces, a static production build, the deterministic unit and contract suite, the complete dependency audit, artifact validation, and a Wrangler dry run. The generated public artifact is `dist/client`; `dist/server` is only the minimal adapter required for ChatGPT Sites checkpointing.

## Production topology

The canonical origin [inkeep.ing](https://inkeep.ing/) uses [the static configuration](wrangler.jsonc). Cloudflare Workers Builds installs the lockfile, runs the release gate and deploys `dist/client` as Workers Static Assets. This site has no application Worker or data binding. See [Deployment](docs/DEPLOYMENT.md) for the repository, DNS, origin cutover and live response checks.

The [Rooms configuration](rooms.wrangler.jsonc) targets only [rooms.inkeep.ing](https://rooms.inkeep.ing/). It adds a Worker, rate limiter and one Durable Object that forwards encrypted frames in memory. Each site has separate browser storage and disables public preview and `workers.dev` aliases. See the [Rooms release procedure](docs/DEPLOYMENT.md#rooms-release) and [hosted browser test results](docs/releases/2027-01-01-rooms.md).

## Documentation map

### Staff workflows

- [Trace a failed article request and practice a shift handoff](docs/STAFF_GUIDE.md)
- [Skills in practice](docs/STAFF_GUIDE.md#skills-in-practice) and [the professional competency crosswalk](docs/review/COMPETENCY_CROSSWALK.md)
- [Team files and conflict review](docs/TEAM.md) and [live rooms](docs/ROOMS.md)
- [Revision history and holds](docs/HISTORY.md) and [large catalog inspection](docs/LARGE-BATCHES.md)

### Product and engineering

- [Product scope](docs/PRODUCT_SCOPE.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Data model](docs/DATA_MODEL.md)
- [Import contract](docs/IMPORTS.md)
- [Record and data formatting](docs/DATA_FORMATS.md)
- [Interoperability](docs/INTEROPERABILITY.md)
- [Standards and references](docs/STANDARDS_AND_REFERENCES.md)
- [Sample data](docs/SAMPLE_DATA.md)

### Assurance and governance

- [Security engineering](docs/SECURITY.md)
- [Threat model](docs/THREAT_MODEL.md)
- [Privacy and data governance](docs/PRIVACY_AND_DATA_GOVERNANCE.md)
- [Risk register](docs/RISK_REGISTER.md)
- [Red-team evidence register](docs/RED_TEAM_REGISTER.md)
- [Accessibility](docs/ACCESSIBILITY.md)
- [Testing](docs/TESTING.md)
- [Main-site release checks](docs/releases/2027-01-01-workbench.md) and [hosted Rooms checks](docs/releases/2027-01-01-rooms.md)
- [Historical validation report](docs/VALIDATION_REPORT.md)
- [Traceability matrix](docs/TRACEABILITY_MATRIX.md)

### Deployment and stewardship

- [Deployment](docs/DEPLOYMENT.md)
- [Operations and recovery](docs/OPERATIONS.md)
- [Release and maintenance](docs/RELEASE_AND_MAINTENANCE.md)
- [Performance and reliability](docs/PERFORMANCE_AND_RELIABILITY.md)
- [Architecture decisions](docs/decisions/README.md)

### Review dossier

- [SUNY Albany review dossier](docs/review/SUNY_ALBANY_REVIEW_DOSSIER.md)
- [Review evidence matrix](docs/review/REVIEW_EVIDENCE_MATRIX.md)
- [Evaluation protocol](docs/review/EVALUATION_PROTOCOL.md)
- [Data management and ethics](docs/review/DATA_MANAGEMENT_AND_ETHICS.md)
- [Competency crosswalk](docs/review/COMPETENCY_CROSSWALK.md)

Repository policy is in [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [SUPPORT.md](SUPPORT.md), [CHANGELOG.md](CHANGELOG.md), and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Current licensing is governed by [LICENSING.md](LICENSING.md), [LICENSE](LICENSE), and [LICENSE-MAP.json](LICENSE-MAP.json).

## Licensing

The [project record on hah.dev](https://hah.dev/projects/in-keeping/#project-license) links to the software license and lists the portfolio text terms separately. Section 5 of the [license](LICENSE) covers your own inputs and ordinary reports, backups and exports. Follow the [data handling guidance](docs/PRIVACY_AND_DATA_GOVERNANCE.md) when records include material supplied by others.

IN KEEPING is proprietary under the
[`Hayden Kiley Proprietary Product and Source License 1.1`](LICENSE)
(`LicenseRef-Hayden-Proprietary-1.1`). An Official Product may be used only
within its intentionally offered free scope or a purchased entitlement. Public
source availability permits inspection under the controlling terms, not a
general right to build, modify, redistribute, self-host, or reuse the
implementation. This policy applies prospectively. Permissions validly attached
to earlier distributed copies remain governed by their own terms and do not
automatically attach to later copies or snapshots. Third-party terms, platform
rights, and statutory exceptions retain their own scope. See
[`LICENSING.md`](LICENSING.md),
[`WORKFLOW-BOUNDARIES.md`](WORKFLOW-BOUNDARIES.md), and
[`LICENSE-MAP.json`](LICENSE-MAP.json) for scope and historical limits.
