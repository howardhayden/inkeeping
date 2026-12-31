import { useLayoutEffect, useRef, type ReactNode } from "react";
import { apple } from "./keyboard";
import { useDialogDismiss } from "./dialog-dismiss";
import { useDialogLeaving } from "./dialog-presence";
import type { View } from "./workspace-window";
import "./workspace-guide.css";

export const guidance: Record<View, { hint: string; steps: [string, string][] }> = {
  overview: {
    hint: "Findings come from record checks. Incidents are problems staff track.",
    steps: [
      ["Review the catalog", "Use Convert a file to change metadata formats without importing. To check records, choose Import or explore sample data. A finding flags a record to check."],
      ["Trace a problem", "Open System chain and choose a stage to narrow the list. Blocking shows errors and high-severity incidents. Choose All to include other issues at that stage."],
      ["Hand it over", "Open a finding to correct the record or start an incident for staff follow-up. Incidents have an owner and a next action."],
    ],
  },
  records: {
    hint: "Open a finding to correct the record or start an incident.",
    steps: [
      ["Find a record", "Search by title, author, ISBN or location. Try “available but not requestable” to find an access problem. Use Public discovery to check what readers can see."],
      ["Correct a value", "Choose Edit record or select the title. Dotted values are editable. Press Escape in a text field to undo the current edit."],
      ["Ask for follow-up", "If the issue needs investigation, open an incident from the record. For a file, choose Export and download a working copy."],
    ],
  },
  services: {
    hint: "Track subscriptions, preservation and more. Select a dotted value to edit.",
    steps: [
      ["Choose a register", "Use Electronic Resources for licenses and renewals, Preservation / Conservation for treatment, or Technical Services for orders and metadata. Use Find to search by task or entry title."],
      ["Add an entry", "Choose New record in the register, then choose the kind of work. Field help explains the properties."],
      ["Change a value", "Choose Edit title or select a value to change it in place. Apply changes updates this tab. Choose Save workspace to keep it."],
    ],
  },
  archives: {
    hint: "A schema defines the fields for a group of archival records.",
    steps: [
      ["Define the fields", "Choose a starting profile and name the schema. Review the fields before adding records."],
      ["Describe the collection", "Choose Add first record. Enter an ID without spaces or use Assign ID. Put the collection reference in Reference code. Use Find to look it up later."],
      ["Track processing work", "Use the Special Collections / Archives register in Services for accessions, restrictions and processing."],
    ],
  },
  incidents: {
    hint: "Track who is investigating a problem and what happens next.",
    steps: [
      ["Start from a record", "Search by catalog title, case number or a question like “Which proxy incidents are open?” To raise a new issue, choose Create incident beside a finding in Records."],
      ["Hand over the work", "Select the owner or next action to edit it. In Notes, choose Add note for the next shift. Record evidence when resolving the incident."],
      ["Investigate a change", "Link a change to trace the route from its stage to the incident. Check the dates before drawing conclusions. A link alone cannot establish cause."],
    ],
  },
  changes: {
    hint: "Compare revisions and link a possible cause to an incident.",
    steps: [
      ["Read a revision", "A revision records one change to the working copy. Check what changed and when."],
      ["Connect the evidence", "Link a revision to an incident at the stage it affected. Choose whether the link belongs in the staff Technical report. In Find, type “changes linked to” and the incident ID to revisit it."],
      ["Restore with care", "Restore copies the whole earlier revision into a new one, including catalog, archive, service and configuration data. It keeps the incident history."],
    ],
  },
  reports: {
    hint: "Save a workspace, prepare a staff handoff or review export checks.",
    steps: [
      ["Keep your work", "Create a named workspace in this browser. After further edits, use Save current session. Clearing browser data can remove saved workspaces."],
      ["Prepare a handoff", "Choose a working copy or staff draft under Catalog and operational exports. Technical reports include staff details and linked changes in both HTML and Markdown."],
      ["Take a backup", "A workspace backup is a separate, unencrypted file. Choose the current session for applied work in this tab or a saved copy for its last save. To recover an earlier slot, review it under Workspace backup."],
    ],
  },
};

export function ReadingSheet({ title, children, onClose, busy, fallback = ".save-status" }: {
  title: string; children: ReactNode; onClose: () => void; busy?: boolean; fallback?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const leaving = useDialogLeaving();
  const heading = useRef<HTMLHeadingElement>(null);
  const dialogEvents = useDialogDismiss(onClose, busy);
  useLayoutEffect(() => {
    if (leaving) return;
    const sheet = dialog.current!;
    sheet.showModal();
    heading.current?.focus();
    return () => {
      sheet.close();
      // A first keystroke can open a sheet without an opener. The status
      // command also moves between the sidebar and toolbar at narrow widths.
      if (document.activeElement === document.body || sheet.contains(document.activeElement)) {
        document.querySelector<HTMLElement>(fallback)?.focus({ preventScroll: true });
      }
    };
  }, [fallback, leaving]);
  return <dialog className="quick-open reading-sheet" ref={dialog} aria-labelledby="reading-heading"
    {...dialogEvents}>
    <div>
      <header>
        <h2 id={leaving ? undefined : "reading-heading"} tabIndex={-1} ref={heading}>{title}</h2>
        <button type="button" className="chain-action" disabled={busy} onClick={onClose}>Close</button>
      </header>
      {children}
    </div>
  </dialog>;
}

export function ViewGuide({ view, title, onClose }: { view: View; title: string; onClose: () => void }) {
  const command = apple ? "Command" : "Control";
  return <ReadingSheet title={title + " guide"} onClose={onClose} fallback=".guide-toggle">
    <dl>{guidance[view].steps.map(([name, detail]) => <div key={name}>
      <dt>{name}</dt><dd>{detail}</dd>
    </div>)}</dl>
    <details className="key-guide" onToggle={event => {
      if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: "nearest" });
    }}>
      <summary>Using the keyboard</summary>
      <p>{command} K opens Find. Type a title, task or ID, use the arrows to choose a match, then press Return. Open Find again to revisit the results or type over the selected query.</p>
      {["records", "incidents", "services", "archives"].includes(view) &&
        <p>In the list, use Up and Down to browse. Return opens the entry. From its heading, Left returns to the list.</p>}
      {view === "overview" && <p>Skip to open issues takes you past the system chain. To filter instead, use the arrows to explore stages and Space to choose one.</p>}
      {view !== "overview" && view !== "reports" && <p>In a single line, Escape undoes typing since you entered the field or last pressed Return. {command} {apple ? "Return" : "Enter"} applies the form to this tab.</p>}
      <p>{command} S opens workspace options. Finish any draft before you save.</p>
    </details>
    <p className="sheet-foot">After you apply an edit, choose Save workspace or Save changes to keep it in this browser. Return through Saved workspaces.</p>
  </ReadingSheet>;
}
