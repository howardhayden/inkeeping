import { Fragment, useMemo, useState } from "react";
import { plainKey } from "./keyboard";
import { Route } from "./chain-art.tsx";
import {
  HEALTH, STAGES, STAGE_NAME, ZONES, changeTiming, describePath, incidentTimeline, orderedLinks, revisionDelta, upstreamPath,
  type ChangeLink, type Diagnostics, type Stage,
} from "./system-chain.ts";
import { checkRecords, type Incident, type Revision } from "./lab-core.ts";

export function formatTime(time: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "medium" }).format(new Date(time));
}

const stationStatus = { blocked: "Blocked", review: "Review", clear: "Clear", empty: "No data" };

const stagePurpose: Record<Stage, string> = {
  source: "Start with the title and identifiers in a library record.",
  normalize: "Check how incoming fields become a title, format and edition.",
  discovery: "Check what readers can find and which details appear in search.",
  request: "Follow the link or request option a reader can use.",
  auth: "Check the sign-in route for access to online collections.",
  fulfillment: "Check whether a reader can pick up or open the requested item.",
};

function stageSummary(row: Diagnostics[Stage]) {
  if (row.health === "empty") return stagePurpose[row.stage];
  const { findings, incidents, count, missing, blockers } = row;
  return [
    ...(findings.length ? [`${findings.length} finding${findings.length === 1 ? "" : "s"}`] : []),
    `${incidents.length} open incident${incidents.length === 1 ? "" : "s"}`,
    `${count} affected record${count === 1 ? "" : "s"}`,
    ...(missing ? [`${missing} missing record ID${missing === 1 ? "" : "s"}`] : []),
    ...(blockers && blockers < incidents.length + findings.length ? [`${blockers} blocker${blockers === 1 ? "" : "s"}`] : []),
  ].join(" · ");
}

export function SystemChain({ revision, counts, data, selected, onSelect, onChange, paused, onPause, welcome }: {
  revision: Revision;
  counts: { findings: number; errors: number; incidents: number };
  welcome: boolean;
  paused: boolean; onPause: (paused: boolean) => void;
  data: Diagnostics; selected: Stage | null; onSelect: (stage: Stage | null, touch?: boolean) => void; onChange: (revision: Revision, turn: boolean) => void;
}) {
  const [preview, setPreview] = useState<Stage | null>(null);
  const [check, setCheck] = useState<{ revision: Revision; message: string }>();
  const shown = preview ?? selected;
  const row = shown && data[shown];
  const peeking = Boolean(preview && preview !== selected);
  const firstResult = selected && !welcome && "attention-title";
  const flowing = STAGES.some((stage) => data[stage].health !== "empty");
  const canPulse = flowing && STAGES.slice(0, -1).some((stage) => data[stage].health !== "blocked");
  const selectedIndex = selected ? STAGES.indexOf(selected) : -1;
  const first = STAGES.find((stage) => data[stage].health === "blocked")
    ?? STAGES.find((stage) => data[stage].health === "review");
  const inspect = (stage: Stage) => {
    document.getElementById(`node-${stage}`)?.focus();
    setPreview(null);
    onSelect(stage);
  };
  return (
    <section className="system-chain" aria-label="System chain" data-paused={paused}
      onKeyDown={(event) => {
        if (event.key === "Escape" && plainKey(event)) {
          if (selected) document.getElementById(`node-${selected}`)?.focus();
          setPreview(null);
          if (selected) onSelect(null);
        }
      }}>
      {!welcome && <header className="chain-heading">
        <p className="chain-scope">Filter by stage · No live monitoring</p>
        {canPulse && <button type="button" className="chain-action flow-toggle" onClick={() => onPause(!paused)}>
          {paused ? "Resume flow" : "Pause flow"}
        </button>}
      </header>}
      <div className="chain-map" onPointerLeave={() => {
        const focused = document.activeElement;
        const keyboardStage = STAGES.find((stage) => focused?.id === `node-${stage}` && focused.matches(":focus-visible"));
        setPreview(keyboardStage ?? null);
      }}>
        <Route data={data} active={flowing} selected={selected} />
        {ZONES.map(({ name, stages }) => (
          <div role="group" aria-label={name} className="chain-zone" key={name}>
            {stages.map((stage) => {
              const current = data[stage];
              const position = STAGES.indexOf(stage);
              const downstream = selectedIndex >= 0 && position > selectedIndex;
              return <Fragment key={stage}>
                <button type="button" className="chain-node" data-health={current.health} data-downstream={downstream}
                  id={`node-${stage}`} data-stage={stage} aria-pressed={selected === stage} aria-controls={welcome ? "stage-description" : "chain-results"}
                  aria-label={welcome ? `${STAGE_NAME[stage]} ${HEALTH[current.health]}` : undefined}
                  aria-describedby={`stage-info-${stage}`}
                  data-preview={preview === stage}
                  onPointerMove={(event) => {
                    // A new map can appear under a stationary pointer after importing.
                    if (event.pointerType === "mouse" && preview !== stage) setPreview(stage);
                  }}
                  onFocus={() => setPreview(stage)} onBlur={() => setPreview(null)}
                  onKeyDown={(event) => {
                    if (!plainKey(event)) return;
                    const offsets: Record<string, number> = {
                      ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1,
                      Home: -position, End: STAGES.length - position - 1,
                    };
                    if (!Object.hasOwn(offsets, event.key)) return;
                    event.preventDefault();
                    const next = STAGES[position + offsets[event.key]];
                    if (next) document.getElementById(`node-${next}`)?.focus();
                  }}
                  onClick={(event) => {
                    event.currentTarget.focus({ preventScroll: true });
                    setPreview(null);
                    onSelect(selected === stage ? null : stage, event.detail > 0);
                  }}>
                  <span className="stage-name">{STAGE_NAME[stage]}</span>
                  {!welcome && <span className="station">{stationStatus[current.health]}</span>}
                </button>
                <span hidden id={`stage-info-${stage}`}>
                  {stageSummary(current)}. {current.recent.map(({ summary }) => summary).join(", ")}
                  {downstream ? ` Downstream of ${STAGE_NAME[selected!]}.` : ""} {welcome ? "" : "Select to filter the queue."}
                </span>
              </Fragment>;
            })}
          </div>
        ))}
      </div>
      <div className="chain-detail" id="stage-description" data-peeking={peeking}
        onPointerEnter={() => { if (peeking) setPreview(null); }}>
        {selected && <div className="detail-actions">
          {firstResult && <button type="button" className="chain-action see-results" onClick={() => {
            const heading = document.getElementById(firstResult);
            heading?.focus({ preventScroll: true });
            heading?.scrollIntoView({ block: "start" });
          }}>View results</button>}
          <button type="button" className="chain-action clear-chain" onClick={() => {
            document.getElementById(`node-${selected}`)?.focus();
            setPreview(null);
            onSelect(null);
          }}>{welcome ? "Close" : "Clear filter"}</button>
        </div>}
        {row ? <>
          <div className="stage-brief">
            <div><strong className={peeking || welcome ? "compact-stage" : "sr-only"}>{peeking && "Preview · "}{STAGE_NAME[row.stage]}</strong>
              <span className="detail-stats">{stageSummary(row)}</span>
            </div>
          </div>
          {row.recent.length > 0 && <div className="recent-changes">
            <span>Recent changes</span>
            {row.recent.map(({ revision, links, summary }) => {
              const date = new Date(revision.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
              const label = `${summary} · ${date}${links.some((link) => link.stage === row.stage) ? " · linked" : ""}`;
              return row.stage === selected
                ? <button type="button" className="chain-action" title={`${formatTime(revision.createdAt)} · ${revision.id}`} key={revision.id} onClick={event => onChange(revision, event.detail > 0)} aria-label={`Open ${label} · ${formatTime(revision.createdAt)} · ${revision.id}`}>{label}</button>
                : <span key={revision.id}>{label}</span>;
            })}
          </div>}
        </> : null}
      </div>
      {!welcome && <details className="chain-key">
        <summary>Workspace details</summary>
        <div className="summary-line">
          <span>{revision.records.length} catalog records</span><span>{revision.serviceRecords?.length ?? 0} service records</span><span>{revision.archiveUnits?.length ?? 0} archival units</span>
          <span>{counts.findings} findings</span><span>{counts.errors} metadata {counts.errors === 1 ? "error" : "errors"}</span>
          <span>{counts.incidents} open {counts.incidents === 1 ? "incident" : "incidents"}</span>
        </div>
        {revision.records.length > 0 && <div className="edit-actions">
          <button type="button" className="chain-action" onClick={() => {
            const findings = checkRecords(revision.records);
            setCheck({ revision, message: `Checked ${revision.records.length} catalog ${revision.records.length === 1 ? "record" : "records"} at ${new Date().toLocaleTimeString()}. ${findings.length} ${findings.length === 1 ? "finding" : "findings"}.` });
          }}>Run checks</button>
          <span role="status">{check?.revision === revision && check.message}</span>
        </div>}
        <p>Each pair covers one part of the route from ingestion through access to delivery. A break marks an error or a high-severity incident. Review means another issue is open. Warnings also hold verified exports.</p>
        <p>Choose a stage to filter the list. Select it again or press Escape to clear it. Movement illustrates the route through this copy. Live services are never contacted.</p>
        {first && <button type="button" className="chain-action start-triage" onClick={(event) => {
          const guide = event.currentTarget.closest("details");
          if (guide) guide.open = false;
          inspect(first);
        }}>Show {STAGE_NAME[first]} issues</button>}
      </details>}
    </section>
  );
}

export type TriageNavigation = {
  record: (id: string, turn: boolean) => void;
  incident: (id: string, linkId: string | undefined, turn: boolean) => void;
  revision: (id: string, incidentId: string | undefined, turn: boolean) => void;
  report: (linkId: string, turn: boolean) => void;
};

function Pathway({ link, incident, onChange }: { link: ChangeLink; incident: Incident; onChange: (turn: boolean) => void }) {
  const path = upstreamPath(link.stage, incident);
  if (!path.length) return <p>Related change at {STAGE_NAME[link.stage]}. No upstream path to this incident.</p>;
  return <ol className="incident-path" role="list" aria-label="Linked change to incident stage" data-length={path.length >= 4 ? "long" : path.length === 3 ? "medium" : "short"}>
    <li><button type="button" className="chain-action" onClick={event => onChange(event.detail > 0)}>06 Changes</button></li>
    {path.map((stage) => <li key={stage}>
      <svg aria-hidden="true" className="trail-thread" viewBox="0 0 90 24" preserveAspectRatio="none">
        <path d="M1 14C28 -1 62 25 89 10" />
      </svg>
      <span>{STAGE_NAME[stage]}</span>
    </li>)}
  </ol>;
}

// Describe the actual edit when its predecessor is still available. A
// retained reference must never borrow a description from a newer revision.
function useChangeNames(revisions: Revision[]) {
  return useMemo(() => new Map(revisions.map((revision, i) => {
    const { fields } = revisionDelta(revision, revisions[i - 1]);
    return [revision.id, fields.length === 1 ? fields[0].label : revision.label];
  })), [revisions]);
}

export function IncidentTrail({ incident, links, revisions, initialLink, navigate }: {
  incident: Incident; links: ChangeLink[]; revisions: Revision[]; initialLink?: string; navigate: TriageNavigation;
}) {
  const names = useChangeNames(revisions);
  const [linkId, setLinkId] = useState(initialLink);
  const linked = orderedLinks(links.filter((item) => item.incidentId === incident.id));
  // Two edits can have the same label, stage and displayed time. Keep the
  // chronological position in the name even in a screen reader’s button list.
  const positions = new Map(linked.map((link, index) => [link.id, index + 1]));
  const selected = linked.find((item) => item.id === linkId) ?? linked.at(-1);
  const timeline = incidentTimeline(incident, linked);
  return <section className="incident-trail" aria-label="Incident change timeline">
    <h3 className="sr-only">Change timeline</h3>
    <p className="incident-as-of">
      Last recorded in this copy <time dateTime={incident.updatedAt}>{formatTime(incident.updatedAt)}</time> · No live check
    </p>
    {selected ? <>
      <Pathway link={selected} incident={incident} onChange={turn => navigate.revision(selected.revisionId, undefined, turn)} />
      <p>{Date.parse(selected.changedAt) > Date.parse(incident.openedAt)
        ? "Recorded after the incident opened. This change may have been a response."
        : "Staff linked these events. Check the evidence before drawing a conclusion."}</p>
      <ol className="change-timeline" role="list">
        {timeline.map(({ event, at, link }) => <li key={link?.id ?? event}>
          <time dateTime={at} title={at} id={link ? `change-time-${link.id}` : undefined}>{formatTime(at)}</time>
          {link ? <div>
            <span hidden id={`change-path-${link.id}`}>
              {changeTiming(at, incident.openedAt)}. {describePath(link, incident)}.
            </span>
            <button type="button" className="chain-action" aria-pressed={selected.id === link.id} onClick={() => setLinkId(link.id)}
              aria-describedby={`change-time-${link.id} change-path-${link.id}`}>
              {names.get(link.revisionId) ?? event} · {STAGE_NAME[link.stage]}
              {linked.length > 1 && <span className="sr-only"> · Change {positions.get(link.id)} of {linked.length}</span>}
            </button>
            <details className="link-origin"><summary>Link details</summary>
              <small>{link.revisionId} · Linked {formatTime(link.linkedAt)}</small>
            </details>
            {selected.id === link.id && <div className="link-actions">
              <button type="button" className="chain-action" onClick={event => navigate.revision(link.revisionId, undefined, event.detail > 0)}>{link.retired ? "View retained reference" : "View change"}</button>
              {link.report && <button type="button" className="chain-action" onClick={event => navigate.report(link.id, event.detail > 0)}>View in Reports</button>}
            </div>}
          </div> : <span>{event}</span>}
        </li>)}
      </ol>
    </> : <p>{incident.updatedAt !== incident.openedAt && <>Opened {formatTime(incident.openedAt)} · </>}No changes linked yet</p>}
  </section>;
}

export function ReportLinks({ links, revisions, incidents, navigate }: {
  links: ChangeLink[]; revisions: Revision[]; incidents: Incident[]; navigate: TriageNavigation;
}) {
  const names = useChangeNames(revisions);
  const cases = useMemo(() => new Map(incidents.map(item => [item.id, item])), [incidents]);
  const shown = orderedLinks(links.filter((item) => item.report));
  return <section className="report-timeline" aria-label="Technical report change timeline">
    <h3>Technical report timeline · {shown.length}</h3>
    {!shown.length ? <p>Select changes in 06 Changes to include them in the staff report.</p> :
      <ol className="change-timeline" role="list">
        {shown.map((link, index) => {
          const incident = link.incidentId && cases.get(link.incidentId);
          const context = `report-context-${link.id}`;
          return <li key={link.id}>
            <div id={context}>
              <time dateTime={link.changedAt} title={link.changedAt}>{formatTime(link.changedAt)}</time>
              {incident && <small>{changeTiming(link.changedAt, incident.openedAt)}.</small>}
            </div>
            <div>
              <button className="chain-action" type="button" id={`report-${link.id}`} aria-describedby={context}
                onClick={event => navigate.revision(link.revisionId, undefined, event.detail > 0)}>
                {names.get(link.revisionId) ?? link.label} · {STAGE_NAME[link.stage]}
                {link.incidentId && <span className="sr-only"> · Incident {link.incidentId}</span>}
                {shown.length > 1 && <span className="sr-only"> · Change {index + 1} of {shown.length}</span>}
              </button>
              <details className="link-origin"><summary>{link.retired ? "Retained reference" : "Revision ID"}</summary><small>{link.revisionId}</small></details>
              {link.incidentId && <button className="chain-action" type="button" onClick={event => navigate.incident(link.incidentId!, link.id, event.detail > 0)}>Incident {link.incidentId}</button>}
            </div>
          </li>;
        })}
      </ol>}
  </section>;
}
