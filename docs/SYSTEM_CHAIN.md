# Triage a service interruption

Overview traces a record from its source to a reader. Choose **Import a file** to begin a review, **Explore sample data** to practice, or **Saved workspaces** to reopen a local copy when one exists. The map reads the current working copy. It never polls a proxy, follows a record URL or tests a patron account.

If you start with an empty **Records**, **Incidents** or **Services** view, choose **Explore sample data** to practice in that view. A returning user with a saved copy can choose **Saved workspaces** instead.

A **finding** flags a record check. An **incident** is a problem staff track. Open a finding in Records to inspect it, correct a value or choose **Create incident** for follow-up.

## Move around the workspace

- With the sidebar open, the first desktop visit to a view shows a short hint when space allows. Choose **Guide** (the question mark on a phone) to read that view’s instructions at any time. No reading history is saved between sessions.
- You can enter library tasks in **Find**. For example, `subscriptions` goes to Electronic Resources, `conservation` to Preservation / Conservation and `orders` to Technical Services. Register changes use the same draft protection as other navigation.
- Choose **Guide** and expand **Using the keyboard** for commands in this view. Tab from the top of the page to **Skip to main content**. From a populated Overview, **Skip to open issues** takes you past the map.
- Choose **Show sidebar** in the toolbar to switch views. Opening it with the keyboard puts focus on the current view. Up and Down move focus. Return opens the focused view. Escape closes the sidebar from within it. In a narrow window, **Workspace menu** opens the same destinations in a drawer.
- Use **Find** (⌘K or Ctrl+K) and type a view name, two-digit number, title or ID. Up and Down choose a match. Return opens it. Escape returns to the original control. Search includes the current copy’s catalog titles, linked incidents, service entries, archival records, reference codes and schema names, even outside the current filters. It skips drafts, incident notes and evidence.
- Try a title the reader knows. In the sample, `Coastal adaptation` finds the catalog record and **ACL-01**. Follow the incident from the record, or select the title on the incident to go back. When copies share a title, check the location and visibility before editing.
- For a new collection in **Archives**, name the schema, then choose **Add first record**. Supply a unique record ID without spaces or use **Assign ID**. A reference such as `MS 208` belongs in **Reference code**. After applying the record, use that code in **Find**.
- **Back** and **Forward** follow the sequence of views opened since the window loaded. Returning to a view retains its current selection and filters where possible. A direct jump clears a filter if it would hide the destination. Search text, record titles and incident IDs stay out of the URL.
- In Records, Services, Archives and Incidents, drag the divider to adjust the reading width. Double-click to reset. If a desktop editor is clean, Up and Down in its list change the item in the reader. With an unsaved draft, these keys move focus and wait for an explicit choice. Right enters the selected item's heading. Left from the heading returns to the list. On a phone, choose an item to read it, then use the list name above the reader to return to that row.

### Search the open copy

**Find** offers an example you can try. Selecting the example fills the search field and selects its text. Type to replace it. After opening a result, press ⌘K or Ctrl+K again to continue from the same entry. Clear search with ×. Closing a search without choosing a result keeps the previous successful search. Switching to a different workspace clears this memory.

| To find | Try this in the sample |
| --- | --- |
| Both locations with the same ISBN | `ISBN 978-0-306-40615-7` |
| One specific copy | `Which books by A. K. Bell are in the Annex?` |
| A title held elsewhere | `author:Bell -location:Annex` |
| Records with an access problem | `available but not requestable` |
| A specific check | `finding:FORMAT_CONFLICT` |
| Cases needing follow-up | `open high priority proxy incidents` |
| A case without a catalog entry | `discovery incidents without a record` |
| Recorded associations after linking | `changes linked to ACL-02` |

Use quotes for a phrase. A minus sign excludes a term. Combine fields such as `author:`, `location:`, `year:`, `format:`, `stage:` and `priority:`. An open incident can be under investigation or monitoring. Use `state:open` for just that state. Find uses the labels and links in the open copy. It does not interpret notes or infer a link from a shared title. Close spelling matches appear only when there is no direct match. Numeric identifiers do not receive spelling corrections.

Up and Down move through the results. Page Up and Page Down move by twelve. Hover previews a row without moving the keyboard selection. Return opens the selected result, including a particular finding when the match identifies a single check. Click a row to open that row instead.

**Records** and **Incidents** use the same field searches within the active format or stage. Down enters the list. Up from its first row returns to the search field. Return in the field opens the first match. Escape there clears the search.

## Edit in place

Click a dotted value or use Tab to reach it. The green branch follows the pointer and returns to the active field when you type. In a single line, Return keeps focus and sets the current draft value as the point to undo to. In a note or list, Return adds a line. Escape restores the value from when you entered the field or last finished the line. Other edits stay in place. Choose **Apply changes** to make a revision in this tab.

A small triangle follows a dropdown value. Click the value to see its choices. With the menu open, use the arrow keys to explore, Return to choose or Escape to return to the current value. The rest of the draft stays open. In a group of text commands the underline marks the current section. Brackets with an × mark a checked option.

- Choose **Convert a file** on Overview or type `convert` in **Find**. Choose the target format and download the file. A catalog batch can include all records or just one. [Conversion](IMPORTS.md#convert-a-file-without-importing-it) leaves the workspace unchanged and needs no verification.
- To add records to the workspace, drop one catalog file on the empty Overview or use **Import a file**. Review the summary and any findings. **Convert this file** works directly from review. Return with **Back to import** or Escape. Choose **Continue** to record an import decision. **Back to review** keeps what you typed. Dropping a file never applies records.
- In Records, switch between Findings when present, Comparison and Export. Click the title or choose **Edit record** to make a correction. A suppression conflict also offers **Edit visibility** to focus the public visibility setting. Expand **Contributors, edition and links** for secondary fields. For a suppressed record marked public, **Review access settings** takes you to the conflicting controls.
- In Incidents, select Timeline, Evidence or Notes. Choose **Add note** in Notes to start a handoff directly. Applying the note keeps you there. Tab through the next action and owner to read them without opening a draft. Click the next action or owner on the timeline to edit it. The status and note appear underneath. You can still check the evidence or previous notes while you type. **Update incident** opens the same controls. Resolving requires evidence in the same update.
- In Services, choose a register entry and use **Edit title** or select any editable value. Open **Ownership and access** to change the owner, system, workflow or sensitivity. This section starts open for new and restricted entries. Turn on **Field help** for definitions.
- In Archives, select a schema and expand individual fields or open an archival record. A compact window shows the list and editor in turn.
- Left and Right switch choices in the issue filter and the record or incident sections. ⌘Return or Ctrl+Enter invokes the enabled editor action, including configuration and links.

## Keep the working copy

After applying an edit, choose **Save workspace…** in the confirmation line. You can also select the workspace status or press ⌘S or Ctrl+S. If you have an unfinished draft, **Return to edit** goes to the field that needs attention or the available action without submitting anything.

Name the copy and choose **Save in this browser**. For later edits choose **Save changes**. Keep the tab open until the browser confirms the save. To return, choose **Saved workspaces** in the same browser profile and select your copy by name and save time. To manage copies, use **Local workspaces** in Reports. A saved sample stays a sample.

**Download working copy** exports applied changes without a verified save. Use **Records → Export** for one record, **Reports → Catalog and operational exports** for a batch, or the download controls in Archives and Services. Staff drafts and the public notice have separate controls. Verified exports and public notices still require a verified saved copy.

In **Reports**, a current-session backup includes applied changes in the tab. A saved backup uses the selected saved copy. Neither includes unfinished drafts. The files are unencrypted. Opening a backup replaces the current session after confirmation and keeps saved copies separate. The restored content remains unverified.

**Restore** in Changes replaces the catalog records, configuration, archival schemas, archival records and service records in this tab with a new revision. It leaves incident history intact. Use [History for](HISTORY.md) to inspect changes by set and record ID. The filter does not narrow the scope of a restoration.

## Start with one question

**Where does the first recorded problem appear?** When both blocking and other issues are present, Overview starts with **Blocking**. Choose **All** to include everything. The queue shows the affected title or service when available. Expand **System chain** above the list and choose a stage to narrow the investigation. **Workspace details** includes the record totals and a shortcut to the first affected stage. Several independent problems can exist at once.

| Region | Stage | Evidence used to route a finding or incident |
| --- | --- | --- |
| Ingestion | Source | Missing title, unsafe or repeated record ID, malformed DOI, ISBN checksum or duplicate stable identifier |
| Ingestion | Normalize | Conflicting identity carriers or format mapping |
| Access | Discovery | Suppression leak, possible duplicate edition, discovery metadata, accessibility or change control |
| Access | Link / request | Unsafe access URL or requestability mismatch |
| Delivery | Auth / proxy | Electronic access or consortium incident |
| Delivery | Fulfillment | Fulfillment incident |

Incidents opened from a finding retain its check code as the first evidence item. That code takes priority over the service category. An unrecognized category without a known code stays **Unassigned**. Search for it in **05 Incidents**. A free-text title or a nearby timestamp never creates an association.

### Read the map

- **Blocked** means a current error or an unresolved high-severity incident. A pair of short strokes marks this stage, and the outgoing pulse stops here.
- **Review** means another finding or unresolved incident is present. Metadata warnings still hold verified exports. Informational notices alone do not.
- **Clear** means no issues were recorded at this stage. **No data** means there are no active catalog records, associated issues or open incidents to assess. On the first visit, expand **System chain** to see what each stage does before loading data.
- The pulse between stages illustrates the route. Select **Pause flow** to stop the animation. Pausing lasts for the current application session, including trips to another view. The operating system's reduced-motion preference takes precedence.

Hover over a stage or focus it to see its counts and recent changes. Matching rows are highlighted in place. The list keeps its order. Arrow keys move focus along the route. Home and End go to the first and last stage. Click or tap a stage, or press Enter or Space to select it. On a phone, tapping the mark beside the stage works too. The highlight continues toward later stages to show what could be affected. Their individual health marks stay independent. Select again, use **Clear filter** or press Escape within the chain to return to all stages.

**View results** moves focus to the queue heading, which names the selected stage. Fold **System chain** to give the queue more space. The stage stays selected and **Clear filter** appears beside the heading. One queue groups findings and open incidents by severity, then by stage. The four filters stay in place. Their counts follow the stage selection.

- **All** shows every issue at the selected stage, including issues below blocking severity.
- **Blocking** shows only errors and unresolved high-severity incidents. Choosing a stage from this view starts with **All** at that stage. You can then select **Blocking** again.
- **Findings** and **Incidents** show one kind of issue. Choosing a stage preserves this filter when there are matches and falls back to **All** when there are none.
- Choosing an empty filter offers **Show all issues** when the stage has other results.

On a phone, tapping a stage brings the first result into view when both fit. Once a result has focus, use Up and Down to move between rows. Home and End go to the first and last on the current page. Press Enter or Space to open a row.

Counts cover all matching rows before paging. The queue shows up to 12 at a time. Affected records count distinct catalog IDs in the current revision, including every member of a duplicate group. Missing references are counted separately. Incidents without a record ID still count as incidents. Findings and open incidents may describe the same problem.

A finding opens the corresponding issue in Records. Expand **Other findings on this record** to see the remaining checks. For a duplicate, **Inspect** follows the other records with that issue. Open **Record comparison** to check the underlying values. An incident opens its next action, owner and timeline. **Last recorded in this copy** dates the incident entry. Check current service separately. **05 Incidents** can also search across all states, including resolved cases. Browser Back returns to the filtered Overview and highlights the row you opened if it is still in the list. A stage-specific return button offers the same route from Records or Incidents. In a compact view the stage return button is above the list.

## Trace a change

1. Open **05 Incidents**, choose an incident and use **Link a change**. Alternatively, begin at the revision in **06 Changes**.
2. Check the time and expand **Revision details** for the ID and digest. Expand **Compare values** when available to compare configuration, mapping or authentication fields with the previous retained revision.
3. Select **Link change** and confirm the stage. Only a single unambiguous stage is preselected. You can override it. Choose an incident, check **Include in the Technical report timeline**, or do both.
4. Choose **Add link**. Follow the incident to inspect the path. Choose a different linked event to retrace it. A stage later than the incident or an incident without a known stage shows a related change without an upstream path.
5. Select the workspace status or use **07 Reports** to create a named workspace or save your current session. Changes remain in memory until you do. **Unlink** removes an association after confirmation. The underlying incident, revision and audit history remain.

For a practice run, choose **Explore sample data**, then edit the mapping version for **Nightly authority reconciliation** in **03 Services** and choose **Apply changes**. Link that revision to **ACL-02** and include it in the Technical report. The path runs from **06 Changes** through **Normalize** to **Discovery**. Check the event times. The sample incident may predate the edit, which could document a response.

Recent changes show up to two retained revisions with a relevant field difference or an explicit stage link. The revision list works in save order. The timeline orders the recorded change, incident opening and latest update by their browser timestamps, with the time of linking available under **Link details**. A path expresses staff judgment about where to investigate. It cannot prove the cause, sequence on a vendor system or the accuracy of a clock.

## Decide what to share

An incident association is available to its staff ticket and postmortem. The Technical report timeline includes only explicitly checked links. Use the shortcuts at the top of the downloaded staff report to jump to the register you need. **Incidents and linked changes** identifies the field when available and shows whether the change was recorded before or after the incident opened. The report continues to contain the full staff incident, revision and audit registers. The Public notice and vendor escalation receive no change-link details. Unlinking cannot retract an already downloaded file.

Sample data remains separate from production work. Existing evidence, saved-generation and output restrictions still apply. Use the [data model](DATA_MODEL.md) for retention and upgrade details and [testing guide](TESTING.md) for reproducible checks.
