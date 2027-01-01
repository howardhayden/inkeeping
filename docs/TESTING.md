# Testing and release evidence

Source-preservation coverage is in [`tests/source-preservation.test.mjs`](../tests/source-preservation.test.mjs): exact binary/text recovery, complete review snapshots, rejected-source retention, tamper and malformed-envelope rejection, and source/package capacity boundaries. Browser evidence for the initial release is in [the 2026-11-13 candidate record](releases/2026-11-13-source-preservation.md).

For the January 1, 2027 checks, see [main-site deployment and browser results](releases/2027-01-01-workbench.md) and [hosted Rooms handoffs](releases/2027-01-01-rooms.md). Each record identifies the tested version and its coverage limits.

## Policy

Tests establish repeatable evidence for specific requirements. They do not establish that all defects are absent, that a mapping is institutionally correct, that a live deployment matches source, or that the interface is accessible in every user agent.

Source and tests change together. A parser, storage, report, public projection, response policy, or data-limit change is incomplete until its positive, negative, and exact-boundary behavior is represented in tests and linked from [`TRACEABILITY_MATRIX.md`](TRACEABILITY_MATRIX.md).

## Supported toolchain

- Node.js 22.13 or later, enforced by `package.json` engines.
- Exact package versions and the committed npm lockfile.
- TypeScript 5.9 across application, worker/checkpoint adapter, and tooling configurations.
- Node's test runner with experimental TypeScript stripping.
- `fake-indexeddb` for deterministic IndexedDB behavior.
- `@xmldom/xmldom` in the Node test environment for XML DOM behavior.
- Vite production builds and Wrangler strict dry runs.

Browser engines, operating systems, assistive technologies, Cloudflare live delivery, third-party archival/catalog products, and spreadsheet behavior require external validation; they are not simulated by the unit runner.

## Commands

Install exactly the lockfile:

```sh
npm ci
```

Run the complete production acceptance gate:

```sh
npm run release:check
```

The gate expands to:

1. `npm run lint`
2. `npm run typecheck`
   - `typecheck:app`
   - `typecheck:worker`
   - `typecheck:tools`
3. `npm test`
   - verified static production build
   - complete `tests/*.test.mjs` unit/contract run
4. `npm run audit:dependencies` using `npm audit --audit-level=high`
5. `npm run validate:cloudflare`
6. `npm run deploy:dry-run` using strict Wrangler deployment validation

The first failure stops the release command. A release record must preserve command, UTC time, commit SHA, environment, exit status, test totals, and relevant artifact/log locations. [`VALIDATION_REPORT.md`](VALIDATION_REPORT.md) records its identified historical candidate; current adversarial working-tree evidence is recorded separately in [`RED_TEAM_REGISTER.md`](RED_TEAM_REGISTER.md). Neither substitutes for an immutable release record.

The dry-run command is a no-upload packaging, configuration, and binding check. Its wrapper re-executes with repository-local writable `HOME`, `XDG_CONFIG_HOME`, and `TMPDIR` directories, disables Wrangler metrics and log writes, and removes inherited network proxies for that mode. Wrangler then runs with `--autoconfig=false --strict --dry-run --outdir dist/wrangler-dry-run`, so the result does not depend on a developer machine's global Wrangler configuration or proxy settings. This does not validate a Cloudflare account, DNS, TLS, or live response behavior. Preview and production deployment commands retain their authenticated network environment.

Focused commands are useful during development but do not replace `release:check`:

```sh
node --experimental-strip-types --test tests/lab-core.test.mjs
node --experimental-strip-types --test tests/lab-storage.test.mjs tests/list-pagination.test.mjs tests/workspace-backups.test.mjs
node --experimental-strip-types --test tests/json-safety.test.mjs tests/continuity-anchor.test.mjs tests/external-continuity.test.mjs tests/evidence-authority.test.mjs tests/output-freshness.test.mjs
node --experimental-strip-types --test tests/recovery-transition.test.mjs tests/interoperability-evidence.test.mjs tests/spreadsheet-safety.test.mjs
```

## Test-suite inventory

The current source tree contains these suites; counts are registered tests and can change as the candidate changes.

| Suite | Registered tests | Principal evidence |
| --- | ---: | --- |
| [`tests/lab-core.test.mjs`](../tests/lab-core.test.mjs) | 68 | Workspace mutation, bound catalog/archive review and warning/decision/outcome evidence, active-provenance assessment, exact XML/JSON quarantine, eight-parser DOI carrier identity, MARC contradictions, all catalog exchanges, rollover/tamper, incident closure, linear revisions |
| [`tests/archival-schemas.test.mjs`](../tests/archival-schemas.test.mjs) | 35 | Custom schemas/record types, archive-package JSON safety, document/agency/reference/repository identity, invisible/technical-ID rejection, EAD URI/agent cardinality, EAD 4/EAD3/EAD 2002 loss preflight, CSV, hierarchy/limits, hostile structures, round trips |
| [`tests/documentation-contracts.test.mjs`](../tests/documentation-contracts.test.mjs) | 6 | Required document set, local-link integrity, hostile-import traceability, backup/interface language, licensing/red-team claims, continuity/evidence/freshness boundaries |
| [`tests/interface-contracts.test.mjs`](../tests/interface-contracts.test.mjs) | 15 | Source/CSS contracts for scrolling, drafts, paging, closure, statuses, shared freshness/evidence/continuity output gates, quarantine UI, named workspaces |
| [`tests/lab-storage.test.mjs`](../tests/lab-storage.test.mjs) | 29 | DB-v5 upgrade, blocked upgrades, legacy reader exclusion, migration/save, token and anchor conflicts, two generations, local continuity baseline/advance/regeneration, exact signed external checkpoint, final three-store readonly activation fence, recovery/quarantine/reconstruction/deletion |
| [`tests/staff-handoff.test.mjs`](../tests/staff-handoff.test.mjs) | 4 | Staff navigation, record identity, change timing and the boundary between staff and public output |
| [`tests/report-documents.test.mjs`](../tests/report-documents.test.mjs) | 20 | Static report contracts, generator self-validation, continuity/evidence disclosures, withdrawal laundering, sample/closure/Public Notice gates, capacity and escaping |
| [`tests/workspace-backups.test.mjs`](../tests/workspace-backups.test.mjs) | 11 | v2 marker/v1 compatibility, raw JSON safety, exact envelope/state, bound capability, non-JSON collision, hostile keys, size/MIME/UTF-8/time boundaries |
| [`tests/continuity-anchor.test.mjs`](../tests/continuity-anchor.test.mjs) | 10 | Explicit baseline, regenerated history, exact-prefix extension, forged-reset rejection, strict DTOs, receipt JSON safety, stale/cross-workspace receipts, continuity/authenticity separation |
| [`tests/evidence-authority.test.mjs`](../tests/evidence-authority.test.mjs) | 10 | No-default dispositions, complete stable warning manifests, exact DTO/digests, copied/tampered claims, fabricated evidence remains unverified, conservative withdrawal status, source-specific application outcomes and revision binding |
| [`tests/external-continuity.test.mjs`](../tests/external-continuity.test.mjs) | 8 | P-256 signature/key/policy-pin validation, exact terminal correspondence, deletion/truncation/duplication/gap/fork/origin-splice/topology attacks, attacker-policy substitution, clock/input reordering |
| [`tests/json-safety.test.mjs`](../tests/json-safety.test.mjs) | 6 | Literal/escape-equivalent duplicate JSON members, object scoping, valid pairs, lone surrogate rejection, unchanged valid data |
| [`tests/output-freshness.test.mjs`](../tests/output-freshness.test.mjs) | 21 | Working copies, stale tabs and late drafts. Exact reopened saved state, dirty/stale/fallback/substitution failures, missing/invalid/mismatched external continuity, active-evidence blocks, withdrawal/manual-assertion attacks, artifact and second-read mutation, single-use/fence failure, draft/operation/storage/session/build races, diagnostic labels |
| [`tests/recovery-transition.test.mjs`](../tests/recovery-transition.test.mjs) | 5 | Explicit non-activation/new-lineage/limitations, actual envelope metadata, unsigned correspondence, exact signed terminal under supplied pin, mutation and fully regenerated internal review attacks |
| [`tests/interoperability-evidence.test.mjs`](../tests/interoperability-evidence.test.mjs) | 7 | Source-controlled case derivation; payload-bound loss/warning reports; exact profile/package/diff/run links and states; missing/swapped/altered/garbage material; contradictory observations and evidence-free passes; raw duplicate-member/surrogate attacks; full commit requirement |
| [`tests/spreadsheet-safety.test.mjs`](../tests/spreadsheet-safety.test.mjs) | 3 | Unicode whitespace/format/bidi/apostrophe/compatibility formula-prefix attacks, benign byte preservation, reversible sentinel handling |
| [`tests/production-contracts.test.mjs`](../tests/production-contracts.test.mjs) | 5 | Static/binding-free production configuration, canonical/deployable HTTPS origin, typecheck/release scripts, response-policy source |
| [`tests/service-register.test.mjs`](../tests/service-register.test.mjs) | 5 | Service definitions, canonical/required text validation, JSON/CSV export, bounded field semantics |
| [`tests/list-pagination.test.mjs`](../tests/list-pagination.test.mjs) | 3 | Shared 100-row maximum, page clamping, selected-row page resolution |
| [`tests/rendered-html.test.mjs`](../tests/rendered-html.test.mjs) | 2 | Built HTML metadata and headers returned by the checkpoint static adapter |
| [`tests/public-url.test.mjs`](../tests/public-url.test.mjs) | 1 | Public credential-free HTTPS policy and literal private/reserved address rejection |
| [`tests/source-preservation.test.mjs`](../tests/source-preservation.test.mjs) | 8 | Exact bytes, review binding, tampering and size boundaries |
| [`tests/system-chain.test.mjs`](../tests/system-chain.test.mjs) | 16 | Workspace search, stage membership, link bounds, exact references, timelines, backup and disclosure boundaries |
| [Metadata conversion](../tests/metadata-conversion.test.mjs) | 8 | 121 catalog and 42 archival format combinations, record selection, schema-only output, restrictions and malformed inputs |
| [MARCXML output](../tests/marcxml-output.test.mjs) | 3 | MARC field preservation, escaping and re-import |
| [XML output](../tests/xml-output.test.mjs) | 6 | XML character limits and archival identifiers |
| [Staff notice drafts](../tests/notice-draft.test.mjs) | 3 | Redaction, staff markings and publication controls |
| [Earlier catalog files](../tests/legacy-conversion.test.mjs) | 4 | Earlier Dublin Core, CSL-JSON and JSON-LD profiles, rejected input and admission boundaries |
| [Earlier browser slots](../tests/legacy-slots.test.mjs) | 6 | A/B/C copies, sparse metadata, damaged chains, retired parents, ledger limits and stale deletion |
| [Full backup recovery](../tests/backup-successor.test.mjs) | 2 | Explicit admission, evidence, predecessor linkage and refused replacement |
| [Markdown handoffs](../tests/report-markdown.test.mjs) | 5 | Staff diagnostics, public projection, formatting and rejection paths |
| [Historical exchange choices](../tests/version-history.test.mjs) | 5 | Typed archival fields, labeled notes, LACL packets and blank templates |
| [Large catalogs](../tests/batch.test.mjs) | 5 | Stream boundaries, malformed data, KBART and MARC conversion, indexing and extracting selected rows |
| [History and holds](../tests/holds-history.test.mjs) | 8 | Expiration, renewal, session limits, backup metadata, filtering and purge |
| [Reconciliation](../tests/team-merge.test.mjs) | 9 | Shared ancestry, notes, simultaneous changes, shorter holds, checkpoints and file replacement |
| [Room transport](../tests/peer-transport.test.mjs) | 5 | Delta reconstruction, invitation expiry, encrypted direction and sequence, burst and frame bounds, stalled transfers |
| [Self-reported roles](../tests/team-roles.test.mjs) | 3 | Role boundaries, room membership, file history and backup review |
| [Workbench security](../tests/workbench-security.test.mjs) | 7 | Worker messages, deadlines, cross-tab locking, generation checks, data-only invitations and release integrity |
| [Pairing](../tests/bound-pair.test.mjs) | 2 | Reply binding, expiry, server policy and scope |
| [Private server](../tests/room-bridge.test.mjs) | 7 | Origin, seat ownership, frame size, rate, teardown, time and capacity |
| [Hosted site](../tests/room-site.test.mjs) | 3 | Origin, socket policy, admission and deployment isolation |
| [Hosted relay](../tests/room-hub.test.mjs) | 7 | Registration, proof order, transfer limits, congestion, expiry and teardown |
| **Total** | **396** | Unit and contract tests in `tests/*.test.mjs` |

The total is descriptive, not a quality score. Many parameterized cases run within one test declaration.

## Team and large catalog checks

Run against the built client with an isolated browser profile and the Playwright setup below.

```sh
ENGINE=chromium node --test --test-concurrency=1 tests/browser/{team-sync,peer-room,workspace-tools,revision-history,batch,input-style}.mjs
ENGINE=webkit node --test --test-concurrency=1 tests/browser/{workspace-tools,revision-history,batch,input-style}.mjs
```

The Chromium file test uses a real origin-private file handle with a substituted picker. Test each approved drive separately for permission prompts, collisions and provider behavior. The live server tests bind to loopback and use unmodified browser privacy settings. Run `room-keyboard.mjs` for focus checks, `team-sync.mjs` for independent profiles and `peer-room.mjs` for the tab transport. Run the latter with `TEST_MDNS=1` to separately measure direct discovery on the intended network. For the hosted site, follow [Rooms release checks](DEPLOYMENT.md#rooms-release) with synthetic records. Record which physical devices and networks were used separately from engine coverage. Never ask staff to disable browser privacy features. See [room boundaries](ROOMS.md) and [handoff checks](TEAM.md).

## Earlier workflow checks

The [version history](VERSION_HISTORY.md) maps earlier commands to the current interface. Browser coverage includes [conversion](../tests/browser/conversion.mjs), [working copies](../tests/browser/working-files.mjs), [Public discovery](../tests/browser/discovery-preview.mjs), [reviewing and deleting earlier slots](../tests/browser/legacy-recovery.mjs), and [catalog checks, Markdown, templates and recent events](../tests/browser/restored-workflows.mjs). Use the disposable test profile. The slot tests create and delete synthetic data there.

## Cross-browser rooms

The [room integration test](../tests/rooms-integration.mjs) uses separate Chromium, WebKit and Firefox processes and disposable sample workspaces. Supply `playwright-core` and the three matching engines. Use `WEBKIT_CORE` for a separate Playwright WebKit module or `FIREFOX_PATH` for a matching Firefox executable if necessary.

Run `node tests/rooms-integration.mjs --loopback=http://127.0.0.1:PORT` against the local Rooms Worker, substituting its port. For an approved live check, run `node tests/rooms-integration.mjs --hosted`. The latter targets only the dedicated Rooms site and uses Cloudflare quota. Never supply staff records, real credentials, browser profiles or invitations. The script never changes TLS or browser discovery settings. You can select one host with `--host=webkit`, `--host=firefox` or `--host=chromium`.

The exercise checks asset integrity, the browser connection policy, explicit sharing, link and manual entry, mismatched replies, roster order, saved edits, keyboard focus after departure, closure and reopening. It does not establish performance on another physical device or accessibility with a screen reader.

For a physical-device check, open [Rooms](https://rooms.inkeep.ing/) in the ordinary browser on each device. Record the device models, browser versions and whether the networks differ. Follow the [handoff steps](ROOMS.md#working-through-a-handoff) using a new named sample workspace. Check that each participant sees their own role and the other person's role. Accept the incoming sample on the guest device, apply and save a distinct sample edit, then verify it on the host. Leave the room, confirm the host's roster changes and reopen the guest copy. Keep invitations and reply codes out of evidence. See the [hosted test record](releases/2027-01-01-rooms.md) for the scope of the checks already completed.

## Optional System chain browser checks

Run these separately from the unit count after building `dist/client`. Supply `playwright-core` and matching browser binaries from a local test environment. If necessary set `NODE_PATH` to that environment's `node_modules` directory. The production application has no Playwright dependency.

```sh
ENGINE=chromium node --test tests/browser/system-chain.mjs
ENGINE=webkit node --test tests/browser/system-chain.mjs
ENGINE=chromium node --test tests/browser/keyboard.mjs
ENGINE=webkit node --test tests/browser/keyboard.mjs
ENGINE=chromium node --test --test-concurrency=1 tests/browser/search.mjs tests/browser/pickers.mjs tests/browser/dialogs.mjs tests/browser/inline-focus.mjs
ENGINE=webkit node --test --test-concurrency=1 tests/browser/search.mjs tests/browser/pickers.mjs tests/browser/dialogs.mjs tests/browser/inline-focus.mjs
ENGINE=chromium node --test --test-concurrency=1 tests/browser/conversion.mjs tests/browser/working-files.mjs
ENGINE=webkit node --test --test-concurrency=1 tests/browser/conversion.mjs tests/browser/working-files.mjs
ENGINE=chromium node --test --test-concurrency=1 tests/browser/minimal.mjs tests/browser/reading-motion.mjs tests/browser/dialog-motion.mjs
ENGINE=webkit node --test --test-concurrency=1 tests/browser/minimal.mjs tests/browser/reading-motion.mjs tests/browser/dialog-motion.mjs
```

[Conversion](../tests/browser/conversion.mjs) and [working-file](../tests/browser/working-files.mjs) checks read actual downloads in both engines. They cover keyboard dismissal and focus, retained drafts, replacing and dropping files, archival constraints, single and batch exports, registers, nine operational drafts, and public notice protection.

[These scenarios](../tests/browser/system-chain.mjs) fulfill same-origin requests from disk with the built CSP. They use clean, disposable contexts and synthetic data. An unexpected request, browser exception or console error fails the run. The navigation cases check all seven compact menu destinations, returning from a selected finding or incident, narrow-screen scroll containment, the issue filters and recovery from an empty filter. The window scenarios cover same-view and cross-view keyboard jumps, list and inspector focus, drag and keyboard resizing, history boundaries, canceled draft discard, and returning from a modal drawer when the viewport widens. The motion test samples the active CSS properties during the transition and again after interrupted selection settles. The save fault test interrupts the read following a real write. A second tab saves a change to the same workspace to check the conflict alert and reload. The interface tests cover choosing an import file, opening the backup controls, the initial blocking filter, stable filter positions, stage previews, keyboard movement through results, return highlighting and touch selection that keeps the selected stage and first result visible when both fit. Forced colors are exercised in Chromium. Native assistive technology and hosted delivery require separate checks.

[Layout checks](../tests/browser/minimal.mjs) exercise the sidebar and System chain separately and together on desktop and phone. They check centering, filter recovery, focus after resizing and a quick collapse on a scrolled list. [Reader checks](../tests/browser/reading-motion.mjs) sample both sides of pointer, touch and history transitions through the sidebar, Find, task links and the issue queue. They also check linked navigation between work areas, compact reader focus in both directions, history filters, import review, Team panels, reduced motion and interruption while Find resizes. [Sheet checks](../tests/browser/dialog-motion.mjs) follow the dialog after dismissal and check both backdrop layers for a tint.

[Search scenarios](../tests/browser/search.mjs) follow the exact copy, finding, incident or revision through keyboard and pointer selection, paging, cancellation and unlinking. [Dialog checks](../tests/browser/dialogs.mjs) cover taps, drags across a sheet edge, repeated dismissal and a busy import. [Picker checks](../tests/browser/pickers.mjs) follow the visible menu through entry, reversal and exit, including an immediate Tab past a closing disclosure. [Editing and register checks](../tests/browser/inline-focus.mjs) preserve a partial selection through the save sheet and a caret through Find. They exercise keyboard shortcuts in an open picker and return to a register with both existing and new drafts. Finish the asset build before running these checks. Each browser reads the built assets from disk throughout the test.

The [keyboard-only scenarios](../tests/browser/keyboard.mjs) share the [offline fixture](../tests/browser/fixture.mjs). App interactions use Tab, Shift-Tab, arrows, shortcuts and text entry without programmatic focus or pointer actions. The five roles go through a last-tab close and a return in the same disposable profile. Check the actual files, announcement text, focus and remaining issues. The additional cases check for a repeated confirmation after undo, return to the field holding up an edit, keyboard modifiers and two changes to the same mapping in one incident. Separately listen with the screen reader and browser used by staff, including the stage summary, competing updates and save confirmation. A browser test cannot tell which words are spoken.

The cataloging case checks that the focused finding exposes severity and location. The reference case opens and closes the backup explanation with Space and checks that the name stays in the save sheet. A separate reflow case serves a 200% root font size to the disposable test browser. It checks the title, stage labels, counts, named copy and incident list across narrow and split windows. This simulates text enlargement separately from viewport changes.

Inline editing checks include title and timeline placement, cancellation, changing sections with a draft, restoring a staged value with Escape, single-line and multiline Return, touch, pointer and keyboard handoff, composition events, text selection, reopening a folded validation error, and focus after a service revision. Synthetic composition events exercise caret behavior only. Verify the full input method with an OS keyboard before claiming coverage.

Two menu scenarios exercise native option focus, cancellation inside a draft, keyboard selection, grouped options, reduced motion and 320-pixel touch selection. They use browser versions with customizable select support.

The editor scenarios cover the Jost family and control weights, single-file drop, unfinished decisions, cancel and save, switching inspector sections, reopening the current draft, public visibility conflicts, resolution evidence, field-change indicators, configuration revert and duplicate archive IDs. The archive case creates a schema on desktop and saves a record at 320 CSS pixels.

The librarian walkthroughs exercise same-title catalog copies, incident updates and title links, direct subscription and reference-code searches, assigning an archival ID, draft protection and reopening a saved workspace after a service view reload. The staff report tests cover offline links, escaped titles, relative times and retired revisions.

The first-use cases check first and return visits, a phone workflow without shortcuts from an empty service register to a reopened title, direct note and visibility controls, a delayed IndexedDB save with Escape and unload protection, guide focus, task searches, same-register draft safety and saving from an editor with the status command and keyboard shortcuts. They also exercise a cancelled and completed revision restore, catalog admission, rejection and withdrawal, AtoM archive review, and an unencrypted backup download followed by cancelled and completed replacement. All fixtures are synthetic. These checks measure interface behavior. Staff comprehension requires separate observation.

For an upgrade rehearsal, use the previous build to save synthetic data in a disposable profile. Load the new build on the same origin, compare the saved generation with the original, and save a link. Verify the older reader cannot open or replace the newer generation. Reopen with the current build and confirm the link. Keep this exercise separate from staff profiles.

## Assurance patterns

### Exact boundaries

Security-relevant maxima must be tested at the largest accepted value and the first rejected value. Current examples include:

- XML element count at 100,000/100,001;
- XML depth at 256/257;
- per-element XML attributes at 64/65;
- XML counted node/attribute allocation at 100,000/100,001;
- catalog native-packet behavior above 5 MiB and below the 32 MiB ceiling, including a disguised non-packet rejection;
- canonical arrays at their maxima and one item beyond in representative import paths;
- RIS and MARC retained evidence at 1,024 and 1,025;
- BibTeX fields at 1,022 and 1,023, accounting for 1,024 total evidence elements;
- pagination at 100 rows and the next page;
- storage inspection at 100/101 manifests and 256/257 generation keys; and
- archival EDTF groups at 2/100 members, with malformed delimiters and impossible full dates rejected; and
- backup marker presence/mismatch and envelope validation;
- external witness set at 256/257 entries and exact 64-byte raw P-256 signatures; and
- evidence warning set at its accepted maximum and first rejected count.

Only tests that assert both sides of a boundary support an “exact maximum” claim.

### Fail-closed malformed input

Negative fixtures must assert all three outcomes where relevant:

1. `blocked` or a rejected promise;
2. zero admitted records/no mutated active revision; and
3. an operator-facing bounded error indicating the failed rule.

Current cases cover DTD/entity input, invalid namespaces, same-namespace extension structure, hidden mixed content, unsupported attributes, invalid ordering, prototype keys, duplicate decoded JSON members, lone surrogates, unknown fields, future versions, MIME mismatch, invalid UTF-8/control characters, malformed delimited quoting, Unicode-hidden formulas, deceptive JSON-LD contexts/graph overrides, CSL identity aliases/types, cross-carrier DOI collisions, contradictory MARC/EAD/archive identities, unsafe URLs, malformed line grammars, signed-witness topology/policy/signature attacks, recovery overclaims, and incomplete interoperability evidence. Raw-JSON attacks include catalog/archive roots, workspace backups, continuity receipts, signed witness/policy/recovery/interoperability records, and versioned tabular JSON cells.

### Review binding and record identity

Successful catalog, archive, and workspace-backup review objects are treated as in-memory capabilities. Regression cases clone or coherently substitute decision-relevant fields and require Apply/Open to reject, while an unchanged object from the successful review remains usable. Backup Open also repeats full snapshot validation so non-JSON values such as `NaN` cannot exploit `JSON.stringify` collisions with reviewed `null` values. Apply/Open tests require complete no-default evidence dispositions and complete exact-source/parser warning manifests; they reject injected authority fields, copied decisions, changed source/scope bindings, removed/rewritten warnings, and fabricated content promoted above `operator-admitted-unverified`. Withdrawal-laundering tests ensure a later claim change cannot rehabilitate retained evidence for ordinary output. These bindings show local consistency within one running application process; they do not establish source truth, parser correctness, identity, custody, or protection from compromised application code.

Identity cases reject unsafe supplied catalog primary IDs, verify deterministic source-digest/ordinal IDs only when the source omits one, derive DOI identity across typed/local/URI/resolver carriers, block cross-record and destination collisions symmetrically, and reject duplicate/invisible/missing/technical archival reference codes. Cross-format cases distinguish singular identity carriers from legitimate repeatable evidence in RIS, MARC/MARCXML, MODS, Dublin Core, EAD, JSON-LD, and CSL; MARC mnemonic/XML share 020 and 024 rules. These are syntactic and local-identity safeguards, not authority control or real-world entity resolution.

### No silent reduction

Tests construct oversized creator/contributor/identifier/link and metadata arrays across supported exchange paths. The expected result is import rejection, never `slice`-to-maximum behavior. CSL ranges and JSON-LD multi-value forms are either supported or explicitly rejected. RIS/MARC malformed lines and BibTeX unsupported constructs reject the whole import.

### Round trip and semantic conservation

Round-trip tests cover all 20 normalized catalog record types and canonical array maxima across eleven export formats, plus supported descriptive fields in MODS, RIS, BibTeX, and MARC mnemonic. Versioned CSV/TSV exercises embedded delimiters, formula-leading text, and line breaks. Archival tests cover EAD variants, AtoM, ArchivesSpace, and the lossless schema package.

Round-trip equality is limited to fields the format/profile supports. Strict receiver-profile, compatibility-package, semantic-diff, and run DTO tests establish internal consistency of supplied claims under the source-controlled fixture manifest; they do not prove that the named execution occurred or that referenced external evidence was retained. Even `RECORDED_PASS` is not standards or named-product certification. Institution-specific fixture exchange, actual receiving-product artifacts, human observations, and acceptance remain required.

### Storage fault injection

`fake-indexeddb` tests modify manifests and generations directly to create states the normal UI cannot create:

- stale token;
- corrupt active payload;
- active generation missing immediately before a normal save;
- corrupt or missing manifest-bound prior generation immediately before destructive rotation;
- substituted prior payload;
- active/manifest digest disagreement;
- valid-shaped manifest display metadata that disagrees with the verified active generation;
- active generation at the safe-integer increment boundary;
- recovery save attempted while active state remains healthy or with input different from the verified fallback;
- legacy missing prior digest;
- invalid manifest;
- missing manifest/orphan generation;
- invalid candidate payload/audit; and
- cursor-boundary overflow.
- unanchored baseline acceptance without the exact acknowledgment;
- fully regenerated workspace with unchanged local anchor;
- coherent replacement of workspace, local anchor, and unsigned receipt followed by signed-witness/policy-pin verification;
- stale/cross-workspace receipt replay, witness deletion/truncation/fork/origin splice, attacker-policy substitution, revoked/unknown keys, signature failure, anchor mutation/deletion, and anchor race during save;
- a writer committed before the final readonly activation snapshot and a later writer queued until the synchronous browser activation request completes; and
- attempted in-place recovery of an anchored lineage.

Tests assert not only successful reconstruction but that source manifest/generation bytes remain unchanged and the new workspace receives a different UUID. The pre-transaction freshness check is paired with an optimistic-token recheck inside the write transaction; the tests do not claim protection from an attacker who controls all application code and stored bytes.

### Generated artifacts and response contracts

Build tests inspect produced static HTML and the checkpoint adapter's response headers. Report tests parse structural patterns and prohibit scripts, remote resources, forms, frames, objects, and crossing-line SVG diagrams. Both report generators validate the supplied snapshot themselves; report cases require tampered/sample/finding/unsupported-closure states to remain visible or reject rather than becoming clean authority claims. Production tests ensure `wrangler.jsonc` has no `main` and no D1/R2/KV/Durable Object bindings.

Interface source contracts assert one shared fail-closed gate across verified catalog, archive, service, operational, and public outputs when the workspace is invalid, unchecked, sample-contaminated, lacks an exact signed-chain `trusted-match` under the separately supplied current policy digest, is evidence-unverified/unattributed, or has blocking metadata findings. `output-freshness.test.mjs` exercises the single-use runtime lease: unnamed, dirty, recovery, changed-token, substituted state, storage failure, session mutation, local-only/unsigned/missing/invalid/mismatched external continuity, admitted/manual evidence, artifact mutation, second-read mutation, and fence failure all stop ordinary activation. Storage tests require exact current signed terminal correspondence and exercise the final three-store readonly fence; anchor tests reject a forged successor-looking reset ledger. Evidence/core tests reject source/reason/outcome/warning contradictions and nonexistent current revision targets. The artifact input is the reopened saved snapshot, not the React closure, and its immutable bytes are re-digested. Diagnostic reports distinguish current, stale, unsaved, and not-saved sessions. Informational duplicate notices remain visible without permanently disabling export. Catalog serializers and UI controls also reject a zero-record batch. Incident resolution requires owner, criterion, and closure note; a later owner/criterion change while resolved also requires a contemporaneous note; incident-bound documents require an explicit target. These source/unit checks do not replace browser interaction, semantic review, policy/key governance, or publication approval.

These are repository artifact checks. The live canonical domain requires an independent HTTP header and browser Network-panel capture after deployment.

### Interface contract tests

`interface-contracts.test.mjs` reads TSX and CSS source and asserts selected implementation patterns. It is useful for preventing accidental removal of labels, draft guards, bounded scroll owners, pagination use, recovery wording/actions, and accessible action names.

It is not a DOM-rendering, browser-interaction, accessibility-tree, layout screenshot, or assistive-technology suite. Manual procedures in [`ACCESSIBILITY.md`](ACCESSIBILITY.md) and the external acceptance steps below remain release evidence.

## Determinism and isolation

- Unit tests use fixed fixtures and, for report output, fixed generation timestamps where exact output matters.
- Browser storage tests delete/reset the fake database between scenarios and use direct fixture mutation only inside the test process.
- Imported URLs are never fetched, so parser tests do not depend on a remote host.
- Fonts are compared byte-for-byte between embedded report data and committed assets.
- The build generates site-origin documents from an explicitly validated HTTPS origin.

Tests that use current time or UUIDs assert structure/invariants rather than a literal value. A failure should be reproducible from the lockfile and recorded command.

## Required manual and external validation

Before production acceptance, record results for:

- keyboard-only completion of import, correction, schema, incident resolution with closure evidence, explicit incident-document selection, save, backup, quarantine reconstruction, and report tasks;
- zoom/reflow, text resize, reduced motion, forced colors, and contrast;
- the institution's supported screen reader/browser combinations;
- live canonical-origin response headers and Network-panel confirmation of no application data request;
- Cloudflare, GitHub, Hover, and endpoint account/security configuration;
- backup export, origin migration, source review, actual clean-device destination creation/save/reopen, attachment reconciliation, and source deletion/retention procedure; confirm the recovery-transition record remains `source-reviewed-not-activated` and the destination uses a new lineage;
- final anchored save plus signed witness sequence, governed signing/revocation/key custody, separately distributed exact current policy digest, policy substitution/replay exercise, and retention outside the browser-local control domain;
- fabricated-but-structurally-valid catalog/archive/backup input through admit-unverified, reject, and withdraw paths, confirming no ordinary derivative is available and a withdrawal does not rehabilitate retained content;
- delayed or suppressed cross-tab notification, another-tab change immediately before click, change during a large artifact build, IndexedDB read failure, recovery fallback, and popup/download activation/failure behavior, confirming no browser activation request on detected mismatch and separately observing browser/OS save/open completion;
- representative hostile and normal exports opened/imported by exact institutionally supported catalog, archival, spreadsheet, and discovery product versions; retain the receiver profile, exact package, semantic diff, run observations, and acceptance without relabeling `RECORDED_PASS` as certification;
- time-pressured stale-tab, signed-witness/policy-pin, evidence-warning, output-gate, unsigned-receipt, and conflict-recovery tasks performed by a newly assigned operator;
- Public Notice review by communications/privacy/accessibility owners, including resolved synthetic data, unsupported legacy closures, dirty/unsaved state, and an empty incident register; and
- maximum representative workspace performance on the minimum supported device.

These checks must identify evaluator, date, exact environment/version, fixture, expected result, actual result, issue reference, and disposition. “Looks good” is not auditable evidence.

## Defect and regression policy

1. Reproduce the defect with the smallest safe fixture.
2. Add a failing test at the correct layer.
3. Fix the implementation without weakening unrelated boundaries.
4. Add adjacent boundary/negative cases when the root cause could recur in another format.
5. Run the focused suite, then `npm run release:check`.
6. Update control documents and traceability when behavior or residual risk changes.
7. Retain the issue/PR/release link as change evidence.

Never update an assertion merely to match an unexplained behavior change.

## Release evidence retention

For each production release, retain:

- immutable commit/tag and lockfile;
- CI run and complete logs;
- test totals and failures/retries;
- dependency-audit output or accepted advisory record;
- build artifact digest and Cloudflare dry-run output;
- live header/network capture;
- manual accessibility and interoperability results;
- approver and outstanding accepted risks; and
- rollback target and recovery rehearsal result.

[`VALIDATION_REPORT.md`](VALIDATION_REPORT.md) is an immutable historical summary for its named candidate and 139-test execution, not a rolling current-state status page. Create a new candidate-specific record for each release. External evidence should be linked by stable institutional record identifiers rather than copied into workspace fields when it contains secrets or sensitive details.
