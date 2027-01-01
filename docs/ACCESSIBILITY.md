# Accessibility

## Status

IN KEEPING is designed toward WCAG 2.2 Level AA, but this repository does **not** claim conformance or certification. Source inspection and deterministic regression tests cover selected semantic and layout contracts. No completed assistive-technology/browser matrix, independent audit, or production usability study is recorded in this document.

Accessibility is a release requirement because import review, save/recovery, incident management, and public communication are safety-relevant workflows. A passing build does not replace manual evaluation.

## Implemented interface structure

### Landmarks, headings, and navigation

- The application document declares English.
- A visible-on-focus skip link moves focus to the main work area.
- The shell uses header, labeled primary navigation, and one focusable main region.
- Each major view has an identified level-one heading.
- Navigation buttons expose the current view with `aria-current="page"`. The compact **Workspace menu** exposes its expanded state. Escape returns focus to its trigger.
- Empty states collapse instead of reserving an arbitrarily tall canvas.

### Controls and names

- Forms use native `button`, `input`, `select`, `textarea`, `fieldset`, `legend`, `details`, and `summary` elements.
- Visible labels wrap or are programmatically associated with inputs.
- Icon-only close/dismiss controls have accessible names.
- Download and saved-workspace controls name the actual record, format, report, current session, or selected saved workspace rather than exposing repeated unlabeled “Download,” “Open,” or “Delete” actions.
- Toggle-like rows expose selection through `aria-pressed`; primary navigation exposes page state.
- Disabled controls remain native disabled controls and, where necessary, reference explanatory text with `aria-describedby`.

### Status and error communication

- Import and backup results use `role="alert"` when blocked and `role="status"` when ready.
- A polite, atomic live region announces global operation messages.
- Storage quarantine has an alert heading, live candidate status, explicit selection, and named reconstruction action.
- Open **Convert a file** on Overview or use **Find** and type `convert`. The labeled file picker provides a keyboard alternative to dropping. The sheet announces the detected format and record count or an error. **Preview** expands to a focusable region. Escape returns to the invoking control, including a partially edited value or the original import review.
- Verified export controls expose explanatory text when a named clean save, signed witness set, trust policy, exact current policy SHA-256 obtained through the separate channel, or resulting `trusted-match` is missing; when a draft/operation or storage quarantine remains; or when active operator-admitted-unverified evidence or unattributed catalog/archive/service content remains. Unsigned local receipts are identified as diagnostic only. Storage, recovery, signature/topology/policy, evidence-authority, artifact-mutation, and final-fence failures are announced through the global operation status instead of silently activating a file.
- Field errors are associated with the relevant form and use alert semantics.
- Pagers expose a polite `start–end of total` status.
- Status is expressed in text as well as color. Each record finding has a visible severity word, included in the description when focus lands on the finding.

### Focus and keyboard behavior

- Native controls supply their normal keyboard interaction.
- Keyboard focus outlines commands and checkboxes. Editable values underline the current label or title. A stronger underline marks focus on a picker. Forced colors restore outlined native fields and system menus.
- The dropdowns use native select, option and optgroup elements. Where the browser supports customizable select, a small triangle marks the trigger. The current option is underlined. A branch and a terminal cursor follow the pointer or keyboard. Escape dismisses an open picker before any editor shortcut can run. Return accepts the highlighted choice. On other browsers the system supplies the menu. Reduced motion disables the reveal, and reduced transparency keeps neighboring values clear.
- Inline values use labeled inputs and textareas. A decorative copy measures wrapping and places the terminal cursor. It is hidden from assistive technology. The browser handles selection, editing within a word, composition and scrolling. The cursor settles after four blinks. Reduced motion keeps it still.
- Return in a single-line inline field keeps focus and sets a new point for undo without submitting. Return in a multiline field inserts a newline. Escape in a changed field restores its value on entry or at the last single-line Return. Other fields keep their edits. Native validation opens any folded section containing an invalid field.
- **Guide** and the workspace status open native modal sheets. Each puts focus on its heading. Escape returns to the opener. An unfinished workspace name requires confirmation on dismissal. First-visit toolbar hints use this window's view history only and are omitted where space is limited.
- Dotted baselines remain visible for text editing before hover. Applying a change leaves it in the tab. A polite status distinguishes draft, tab-only, unsaved, saving and locally saved work. **Return to edit** focuses the first field that needs attention or the available action. It does not apply the edit. Canceling new typing restores the saved state without replaying the previous confirmation. The saved workspace chooser lists names and save times and has a separate route to management controls. The save sheet (⌘S or Ctrl+S) requires an explicit action and cannot silently include unfinished edits.
- Import review and **Find** use native modal dialogs. Escape requests dismissal. Closing a sheet with an unfinished disposition requires confirmation. Closing import review returns focus to Import. Canceling **Find** restores the opener. Returning to an inline field preserves the caret, selection and the value Escape can restore. A second edit clears the previous confirmation. The command field is a combobox with a listbox and an active descendant. Up and Down choose a result. Return opens it. When typing pauses, a short status identifies a catalog copy by location and record ID, or an incident by ID. Each destination keeps its option ID even as its rank changes. If draft disposal is canceled, the search stays open. A title or reference jump moves focus to the relevant record, incident, service entry or archive heading. From a heading, Left returns to the list.
- In the downloaded Technical report, the staff shortcuts move focus to section headings. The shortcuts are omitted in print.
- Open **Find** with ⌘K or Ctrl+K. Toggle the sidebar with ⌥⌘S on Apple devices or Ctrl+Alt+S elsewhere. Opening the sidebar from the keyboard focuses the current view. Press Escape in the sidebar to return to the toolbar button. The workbench leaves Control–Option combinations to VoiceOver on Apple devices. Expand **Using the keyboard** in a view’s guide to check commands. Both have toolbar controls in case the system or browser reserves a shortcut.
- Records, Services, Archives and Incidents share a focusable separator and retain its position in the current window. Left and Right change list width by one percentage point. Home and End select the limits. Return or double-click resets to 33 percent.
- Return or Space on a list row moves focus into its entry. Left from the heading returns to that row. In a wide window, Up and Down in the record, incident, service and archive lists preview the adjacent item when there is no pending edit or operation. Otherwise activation is explicit. Right also enters the selected entry. In a narrow window the reader has a separate list return button.
- Ordinary view changes move focus to the main region named for the destination. In empty views, the practice or saved-copy action is inside the main region. On a populated Overview, a second skip link reaches the issue filters and results. Direct links focus the selected finding, incident heading, change or report entry. Back from a result returns focus to its originating row when available.
- Clicking or tapping a sidebar page, a Find result, an issue or a linked item uses the same fog transition as Back. The destination receives focus as its view appears. Keyboard activation in Find stays immediate. Within a page, only the changed reader or results panel clears. The Team, Hold and Send feedback tabs keep their controls in place. Opening a picker or starting an edit clears the effect. Reduced motion, reduced transparency and forced colors skip the blur.
- **System chain** starts closed. Use Return or Space on the disclosure to show or hide it. Closing it keeps the selected stage visible in the queue heading with **Clear filter** beside it.
- A stage is a native toggle button in a named group. Its accessible name includes health and its description includes the stage summary. Focus or hover previews details. Arrow keys move between stages. Home and End reach the first and last stage. Moving focus preserves the selected filter. Activation filters the shared issue queue. Escape within the chain clears the selection. A polite status announces result totals. **View results** targets the queue heading. The All, Blocking, Findings and Incidents toggle buttons keep their positions when a stage is chosen. Counts update to reflect that stage.
- In the issue filter or a record or incident section control, Left and Right activate adjacent choices. Home and End activate the first and last. Each button communicates its pressed state.
- Clicking the title opens its correction and returns focus to that title on cancellation. Reading the next action and owner with Tab keeps the timeline intact. Clicking or typing opens the editor. Applying a handoff note keeps Notes selected and returns focus to **Add note**. **Edit record** and **Update incident** focus the first field. Cancel and successful saves return focus to the editing command when the item remains visible. Escape asks before abandoning a changed correction or incident update. The control for reviewing access settings focuses the visibility checkbox. The suppression warning describes that checkbox. Service and archive fields have short names, with explanations exposed separately.
- ⌘Return and Ctrl+Enter activate the enabled submit button in record, incident, service, archive, configuration and change-link editors. Native constraint validation runs first. The shortcut excludes import decisions, workspace operations, destructive actions and modal dialogs.
- Results remain native buttons. Use Tab or the Up and Down arrows to move through them, and Home or End to reach the limits of the page. Enter and Space open the focused issue. Back restores focus and a persistent highlight to the originating row when it is still present. Changing filters clears that highlight.
- The [incident path](SYSTEM_CHAIN.md) is an ordered list with text labels. The timeline shows the next action. Separate buttons switch to evidence or notes. Links identify their destinations, and the linking form returns focus when closed.
- Draft-loss guards cover view changes, row selection, filters, page changes, workspace actions, and page unload. Confirmation is not a substitute for autosave, but it prevents silent loss during keyboard or pointer navigation.
- Technical report tables and long preformatted blocks are focusable regions when independent scrolling is needed.

The source lists keep ordinary Tab stops. The archival parent chooser uses a native search input and a bounded native select.

## Record comparison semantics

Every catalog comparison is labeled **Original input and new output** and contains two separately titled record blocks. Original source elements use a description list with code, name, value, and an accessible definition referenced by `aria-describedby`. The normalized record is rendered as a complete, readable field set rather than a short generated evidence summary.

Technical Report catalog, archive, and service entries follow the same two-block record pattern. This does not guarantee that a crosswalk is semantically correct; it ensures the evidence needed for review is present and named.

## Viewport, reflow, and scrolling

The application shell uses `100dvh` and hides page-level overflow. The main area is the primary scroll owner. Data-heavy panes—record lists, inspectors, archive trees/editors, service lists/stages, and the import panel—own bounded internal scrolling. CSS uses logical block/inline properties, percentages, `dvh`, `rem`, `min()`, `max()`, `clamp()`, and grid/flex layouts rather than a fixed desktop canvas.

The design intention is:

- no content positioned outside the viewport as a required interaction target;
- one predictable main scroll area plus bounded data panes;
- empty panes that reduce to their content;
- narrow layouts that stack or simplify multi-column regions; and
- horizontally scrollable tables/preformatted records when preserving the record form is more usable than clipping.

These are source-level properties. Manual reflow testing at 320 CSS pixels, 400% zoom, browser text zoom, mobile viewport resizing, and operating-system scrollbar configurations remains required.

Large record, incident, service, and archive indexes use a shared 100-row page contract. The selected row is moved to its containing page after creation/update, preventing a selected detail from becoming disconnected from an invisible list row. Archival parent search shows at most 100 options at once.

## Visual presentation

The workspace pairs bundled variable Jost for headings, values and actions with system monospace for branch labels, menu options and section switches. Large titles use lighter weights than controls. Catalog citations use an italic system serif. Brief reading passages use the upright face. The opening illustration is a local, decorative CSS background and is absent in forced colors. At high text magnification, toolbar actions continue in keyboard order on a second row, narrow record lists put the state below the title and stage health can move below the stage name. Identifiers can use monospace and the platform can supply native picker and shortcut glyphs. The decorative landscape is hidden from assistive technology. The decorative connector lines are excluded from the accessibility tree. Three named groups pair related stages. Text labels identify health independently of color and motion. Selected and downstream stages have distinct treatments in forced colors. The flow control pauses moving lines. Reduced motion stops animated edges, transitions, smooth scrolling and spring displacement. The skip link stays outside the viewport until focused.

Color values and CSS inspection alone are not accepted contrast evidence. Required manual validation includes normal text, large text, focus indicators, hairlines/borders, disabled controls, green/red state surfaces, links, and selected rows under default, high-contrast/forced-color, and user style settings. Information must remain understandable without distinguishing green from red.

## Generated report accessibility

Technical Report and Public Notice HTML files:

- declare English and a light color scheme;
- embed Jost and all CSS, with no remote dependency;
- include a skip link, document header, one main region, an article label, and ordered heading hierarchy;
- use `figure`, `figcaption`, and descriptive text for software/data flows;
- represent diagrams as one ordered semantic path, without crossing lines or an unlabeled SVG;
- use captioned tables inside labeled, focusable scroll regions;
- label Jupyter-style prompt text as decorative where it does not convey record meaning;
- expose Original/New sections and definitions as document structure; and
- include no script, iframe, form, object, embed, or remote URL.

The report renderer is covered by structural tests. It has not been certified in screen readers, office-suite HTML importers, PDF conversion tools, or archival web viewers. Conversion to another format creates a new accessibility review boundary.

## Room and workbench retest

The [keyboard pairing checks](../tests/browser/room-keyboard.mjs) cover both sides of the invitation. Focus moves to the copy action so a private code is not automatically selected. Invalid codes lead to a focused alert. Cancel restores the invitation control and Escape returns to Team. Recent changes also address a second banner landmark, labeled result groups, keyboard access to the scrollable diagnostic preview and overlapping controls at 320 pixels with doubled text.

The January 1 Safari Private Browsing walkthrough used macOS VoiceOver for all five keyboard tasks. The synthetic desk was saved and reopened after each task. A second pass checked spoken output. VoiceOver distinguished the two locations and catalog numbers, announced the reference note editor, distinguished the two incident IDs and identified the starting fields and archive ID controls. The native Safari date stepper initially spoke the segment alone. The field now announces its name and localized date once on entry. A retest spoke the renewal date as June 30, 2027.

Two private Safari sessions on [Rooms](https://rooms.inkeep.ing/) exercised the hosted relay. Listening checks covered the sharing fields, the invalid-reply alert, the connection count, and the self-reported roles with the guest's own seat identified from the Team button. The joining status and the full roster are separate cues. I repeated the guest departure on the published fix. Focus moved to the room-closed message and VoiceOver spoke the warning about retained copies. The room tests check both the guest and host focus returns. Recheck all three on systems used by staff. This sample does not establish conformance or mobile screen-reader support.

## Main site Rooms link

On January 1, 2027, the [published workbench](releases/2027-01-01-workbench.md) added **Team → Open IN KEEPING Rooms (new tab)**. In fresh Chromium, Firefox and WebKit profiles at 320 and 1280 CSS pixels, the link took keyboard focus, named the new tab and opened [Rooms](https://rooms.inkeep.ing/) with Enter. These six checks followed the Safari VoiceOver walkthrough. The new link has no separate spoken-output result.

Initial contrast readings caught the panel during its transition. Once fonts and motion settled, axe reported no violations and the panel had no horizontal overflow. At 320 pixels, partially visible controls still needed manual review. Scrolling brought the sharing label fully into view. Contrast estimates for the sampled Chromium layout were 12.9 to 1 for the label and 8.1 to 1 for the link.

## Known limitations and non-claims

- An earlier review in Safari Private Browsing used the keyboard with macOS VoiceOver for all five handoffs, including reopening each saved copy. I heard headings, cancellation of a stage menu and local save confirmation. After the changes, I rechecked the copy and incident cues in the accessibility tree and the two-step Escape sequence in an interrupted edit. VoiceOver audio did not consistently follow the test window. Full speech, rotor and braille coverage remain unverified. No results are recorded for NVDA, JAWS, TalkBack or Narrator.
- The five keyboard workflows below use synthetic data in an isolated build. Staff usability and institution-specific deployment and assistive technology checks remain open.
- No automated axe-core, Accessibility Insights, Lighthouse accessibility, or equivalent report is part of the current release gate.
- Interface contract tests inspect source strings and CSS contracts; they are not a browser accessibility tree or interaction test.
- The application uses browser confirmation dialogs for draft/discard and destructive confirmation flows; wording and focus return require browser-specific review.
- Long record values, dense description lists, and independently scrolling panes may require usability adjustment after testing with magnification and screen readers.
- Native select behavior and file input presentation vary by browser/operating system.
- The application language is English; no localization, language switcher, or bidirectional-layout assurance is provided.
- Imported content can contain language changes that are not individually marked with `lang`.
- Accessibility of files after opening in third-party cataloging, spreadsheet, office, or archival software is outside this renderer.
- A disabled Public Notice control has explanatory association, but institution-specific communications guidance is external.
- Authoritative output performs asynchronous IndexedDB validation twice. Browser popup and automatic-download policy may outlive the transient activation associated with the original keyboard or pointer event, so actual new-tab/download behavior and the clarity of a blocked activation require browser-specific testing.
- A successful programmatic anchor click does not expose whether the browser or operating system durably saved or opened the file. Success messaging must not be interpreted as later currency, publication approval, or recipient receipt.

These limitations do not waive accessibility obligations. They identify evidence that must be collected before a conformance statement.

## Manual acceptance protocol

Record results by browser, operating system, viewport, input method, and assistive technology. Retain issue IDs and screenshots/transcripts where permitted.

### Keyboard-only tasks

1. Load a blank workspace and use the skip link.
2. Open and close Import, verify focus return, load Sample data, and review a record.
3. Review Original/New blocks and definitions; apply or reject an import.
4. Search/filter/page records and verify selection stays connected to the visible row.
5. Create and edit an archive schema/record, including parent search.
6. Create/edit service and incident records; add a note and confirm failure does not clear it.
7. Make a configuration draft, attempt navigation, and verify discard protection.
8. Create, save, open, rename, duplicate, back up, and delete a named workspace.
9. Exercise quarantine inspection with a controlled corrupt fixture; verify candidate status and reconstruction naming.
10. From a clean named workspace with an exact signed checkpoint under a separately obtained current policy digest, no pending draft/operation or storage quarantine, and no active operator-admitted-unverified evidence or unattributed catalog/archive/service content, open/download both report types and navigate headings, tables, diagrams, and Original/New blocks. Confirm the Public Notice uses the authoritative saved path while the Technical Report remains visibly diagnostic.
11. Delay or suppress cross-tab notification, change the named generation in another tab before an output click and during a large report build, and confirm the file is not activated and the freshness failure is announced.
12. Exercise unnamed, dirty, drafted, in-flight, recovery, quarantined, local-only/missing/mismatched/stale-receipt continuity, active admitted evidence, and unattributed catalog/archive/service states. Confirm ordinary output explains the block while the bounded Technical Report and current-session recovery backup remain distinguishable diagnostic paths.
13. Test Open and Download after the asynchronous double-open check in every supported browser. Record popup/download blocking, focus placement, announcement, retry route, actual file presence, and behavior when the Blob URL is revoked after its bounded lifetime.

Acceptance requires a logical focus order, visible focus, no keyboard trap, complete accessible names, understandable errors/status, and no silent draft loss.

### Zoom, reflow, and visual checks

Test at 200% and 400% browser zoom, 320-by-256 CSS pixel viewport, increased text size, minimum and large supported viewport heights, reduced motion, Windows forced colors/high contrast, and a color-vision simulation. Confirm that:

- essential controls and headings remain visible or reachable by the correct scroll owner;
- no text or control is clipped without a scrolling mechanism;
- focus is not hidden behind sticky or scrollable content;
- state does not depend on color alone;
- hit targets are usable with pointer and touch where touch is in scope; and
- record blocks/tables remain associated with labels and definitions.

### Assistive-technology matrix

At minimum, the institution should select one Chromium and one non-Chromium browser, plus the screen reader combinations required by its support policy. Test landmarks/headings, form labels/instructions, validation, live regions, expanded state, pressed/current state, pagers, file inputs, details/summary, scroll regions, report tables, and quarantine recovery. Record versions and results; do not infer one platform from another.

## Automated evidence

The [keyboard walkthroughs](../tests/browser/keyboard.mjs) use ordinary keys, starting at the skip link. They cover a reference note, a suppressed catalog record, a subscription renewal, an archival collection and a mapping change linked to an incident. Each saves a named workspace, closes its last tab, reopens the copy and checks the downloaded staff report and backup. Additional cases cover modified keys, immediate search after reopening, a new draft after a save, a suppression conflict, an invalid archive ID and repeated mapping changes with the same display name. They inspect names, descriptions and actual focus. Speech requires a separate listening pass.

The optional [browser scenarios](../tests/browser/system-chain.mjs) run the built client with sample data. They check pointer, keyboard and touch transitions, focus return, a change of input method, reduced motion, selected CSS animation phases, constrained dimensions, save readback and staff report files. See [Testing](TESTING.md) for setup. These scenarios do not exercise screen reader speech or establish whole-application conformance.

| Evidence | What it checks | What it does not check |
| --- | --- | --- |
| [`tests/interface-contracts.test.mjs`](../tests/interface-contracts.test.mjs) | Viewport scroll-owner CSS, native/labeled controls and action names, draft guards, live regions, pagination/selection, bounded parent selector, quarantine surface | Browser accessibility tree, focus execution, screen-reader speech, contrast, touch |
| [`tests/list-pagination.test.mjs`](../tests/list-pagination.test.mjs) | 100-row boundary, hostile/stale page clamping, selected-record page resolution | Render performance and comprehension |
| [`tests/report-documents.test.mjs`](../tests/report-documents.test.mjs) | Report language/structure, skip link, semantic diagrams/tables, no active/remote content, Original/New content | Screen-reader/browser behavior and converted formats |
| [`tests/output-freshness.test.mjs`](../tests/output-freshness.test.mjs) | Named/clean saved-state checks, recovery/token/state substitution, continuity/evidence gates, storage and session errors, and post-construction race rejection | Popup/download completion, announcement comprehension, focus behavior, or later artifact currency |
| [`tests/rendered-html.test.mjs`](../tests/rendered-html.test.mjs) | Production HTML and security response policy | Visual/reflow/accessibility behavior |

Current execution evidence is recorded in [`VALIDATION_REPORT.md`](VALIDATION_REPORT.md). A test file's existence is not evidence that it passed a particular release candidate.

## Defect handling

Accessibility defects use the same release-blocking policy as functional and security defects when they prevent task completion, obscure a destructive action, lose data, or make status/error information unavailable. Fixes require a regression test where automation can represent the failure and a recorded manual retest for behavior automation cannot represent.

Any conformance statement must identify exact version, pages/views, user agents, assistive technologies, exceptions, evaluation method, evaluator, and date. This document alone is not such a statement.
