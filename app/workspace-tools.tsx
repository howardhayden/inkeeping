import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { activeRevision, isHoldExpired, type HoldTier, type Workspace } from "./lab-core";
import { FeedbackForm } from "./feedback-form";
import type { ParseMetrics } from "./feedback";
import { TeamSync, type SyncProps, type TeamStatus } from "./team-sync";
import { acceptRoomFragment, hasPeerInvite } from "./peer-room";
import { useDialogDismiss } from "./dialog-dismiss";
import { useReadingChange } from "./reading-motion";
import { makeWorkspaceBackup } from "./workspace-backups";

type Section = "Team" | "Hold" | "Send feedback";
type Props = Omit<SyncProps, "onState" | "backup"> & {
  view: string; metrics?: ParseMetrics; busy: boolean; drafting: boolean;
  onHold: (tier: HoldTier) => Promise<void>;
  onPurge: (remove: boolean) => Promise<void>;
};
const tiers: Record<HoldTier, string> = { none: "No deadline", session: "Session only", "7d": "7 days", "30d": "30 days", "90d": "90 days" };

export function holdLabel(w: Pick<Workspace, "holdTier" | "expiresAt">, now = Date.now()) {
  if (!w.expiresAt) return w.holdTier === "session" ? "Session only" : "No deadline";
  const minutes = Math.ceil((w.expiresAt - now) / 60_000);
  if (minutes <= 0) return "Expired";
  return minutes >= 1440 ? Math.floor(minutes / 1440) + "d " + Math.floor(minutes % 1440 / 60) + "h left"
    : minutes >= 60 ? Math.floor(minutes / 60) + "h " + minutes % 60 + "m left" : minutes + "m left";
}

export async function downloadHandoff(workspace: Workspace) {
  const data = await makeWorkspaceBackup(workspace);
  const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  const a = document.createElement("a");
  a.download = "archive.inkeeping.json";
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function WorkspaceTools({ onHold, onPurge, drafting, view, metrics, busy, ...sync }: Props) {
  const { workspace, desk } = sync;
  // Mount on demand. Keep the transport alive after dismissing its sheet.
  const [visit, setVisit] = useState(() => Number(hasPeerInvite()));
  const [section, setSection] = useState<Section | null>(() => hasPeerInvite() ? "Team" : null);
  const [leaving, setLeaving] = useState<Section | null>(null);
  const [sessionStatus, setStatus] = useState<TeamStatus>({ mode: "Local" });
  const [now, setNow] = useState(() => Date.now());
  const [message, setMessage] = useState("");
  const [selection, setSelection] = useState<HoldTier>();
  const tier = workspace.holdTier ?? "none";
  const expired = isHoldExpired(workspace, now) || isHoldExpired(workspace);
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = expired ? "Hold" : section;
  const content = panel ?? leaving;
  useReadingChange(panel ?? "", ".team-sheet[open] .team-panels", Boolean(panel) && !expired);
  const locked = expired || busy;
  function close() {
    if (locked) return;
    setLeaving(section);
    setSection(null);
  }
  function open() {
    setVisit(n => n + 1);
    setLeaving(null);
    setSection("Team");
    setSelection(undefined);
    setMessage("");
  }
  useEffect(() => {
    function onFragment() {
      if (acceptRoomFragment() && !document.querySelector("dialog[open]")) open();
    }
    window.addEventListener("hashchange", onFragment);
    return () => window.removeEventListener("hashchange", onFragment);
  }, []);
  const events = useDialogDismiss(close, locked);
  useEffect(() => {
    if (!workspace.expiresAt || workspace.expiresAt <= now) return;
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 30_000);
    const alarm = setTimeout(update, Math.max(0, Math.min(workspace.expiresAt - Date.now() + 1, 2_147_000_000)));
    addEventListener("pageshow", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer); clearTimeout(alarm);
      removeEventListener("pageshow", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [workspace.expiresAt, now]);
  useLayoutEffect(() => {
    const sheet = modal.current;
    if (!sheet) return;
    if (!panel) {
      sheet.close();
      // Keep the last view while its inert paint fades. Never retain a
      // feedback draft across visits, even on a rapid close and reopen.
      if (!leaving) return;
      const fade = sheet.getAnimations().filter(effect =>
        "transitionProperty" in effect && effect.transitionProperty === "opacity");
      let active = true;
      void Promise.allSettled(fade.map(effect => effect.finished)).then(() => {
        if (active) setLeaving(null);
      });
      return () => { active = false; };
    }
    if (!sheet.open) sheet.showModal();
    if (expired) heading.current?.focus();
    else sheet.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
    sheet.scrollTop = 0;
  }, [expired, panel, leaving]);

  async function act(action: () => Promise<void>, success: string) {
    setMessage("");
    try {
      await action();
      setSelection(undefined);
      setMessage(success);
    } catch (e) { setMessage(e instanceof Error ? e.message : "That action could not be completed."); }
  }
  const status: TeamStatus = expired || tier === "session" ? { mode: "Local" } : sessionStatus;
  const sharing = status.mode !== "Local";
  const time = holdLabel(workspace, now);
  return <>
    <button type="button" className="chain-action team-toggle" data-shared={sharing || undefined}
      title={status.roles}
      data-attention={status.attention || undefined} aria-haspopup="dialog" aria-label={`Team, hold and feedback · ${status.mode}${status.roles ? " · " + status.roles : ""}${status.attention ? " · Review needed" : ""}${tier !== "none" ? " · Hold " + time : ""}`}
      onClick={open}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2 20v-2a7 5 0 0 1 14 0v2M16 5a3 3 0 0 1 0 6m2 3a5 4 0 0 1 4 4v2"/></svg>
      <span>{status.attention ? "Review" : sharing ? status.mode + (status.people ? " · " + status.people : "") : "Team"}</span>
      {tier !== "none" && <small>Hold · {time}</small>}
    </button>
    {(visit > 0 || expired) && <div className="team-slot" data-present={Boolean(content) || undefined} inert={!panel} aria-hidden={!panel || undefined}>
      <dialog className="quick-open team-sheet" aria-labelledby="team-heading" ref={modal} {...events}>
        <div className="team-sheet-header">
          <h2 id="team-heading" tabIndex={-1} ref={heading}>{expired ? "Workspace hold expired" : content === "Send feedback" ? "Send feedback" : "Workspace options"}</h2>
          {!expired && <button type="button" className="chain-action" onClick={close} disabled={busy}>Close</button>}
        </div>
        {!expired && <div className="team-sections inspector-sections" role="group" aria-label="Workspace tools">
          {(["Team", "Hold", "Send feedback"] as const).map(item => <button key={item} type="button" className="chain-action"
            aria-pressed={content === item} onClick={() => { setMessage(""); setSection(item); }}>{item}</button>)}
        </div>}
        <div className="team-panels">
          <div hidden={content !== "Team"}>
            {tier === "session" ? <p>Session-only work stays in this tab. To share, change the hold and save a local workspace.</p>
              : !expired && <TeamSync {...sync} onState={setStatus} backup={() => downloadHandoff(workspace)} />}
          </div>
          {content === "Hold" && <section>
            <h3><bdi>{workspace.name}</bdi> · {time}</h3>
            {workspace.expiresAt && <p>Deadline on this device · <time dateTime={new Date(workspace.expiresAt).toISOString()}>{new Date(workspace.expiresAt).toLocaleString()}</time></p>}
            {expired ? <p>Editing and sharing are locked. An archive keeps applied changes in plaintext. Purging removes this copy and its local team checkpoint. Files and copies on other devices stay intact.</p> :
              <>
                <p>At the deadline, editing and sharing stop until you extend the hold or purge the workspace. Downloads remain under your care.</p>
                <label className="property-row"><span>Workspace hold</span><select value={selection ?? tier} disabled={busy} onChange={e => setSelection(e.target.value as HoldTier)}>
                  {Object.entries(tiers).map(([value, name]) => <option value={value} key={value}>{name}</option>)}
                </select></label>
                {(selection ?? tier) === "session" ? <p>Keep applied work in this tab only. Closing or reloading it discards this copy. Earlier named copies remain saved.</p>
                  : <p>{desk ? "Changing this hold saves applied changes in this browser." : "The hold travels in your backup. Save a named workspace to reopen it here."}</p>}
                {drafting && <p>Finish any open edit before changing the hold.</p>}
              </>}
            <div className="team-actions">
              {!expired && <button type="button" disabled={busy || drafting || !selection || selection === tier}
                onClick={() => act(() => onHold(selection!), "Hold updated.")}>Apply hold</button>}
              {workspace.expiresAt && <button type="button" disabled={busy} onClick={() => act(() => onHold(tier), "Hold extended.")}>Extend hold</button>}
              <button type="button" className="secondary-button" disabled={busy} onClick={() => act(() => downloadHandoff(workspace), "Archive download requested.")}>Export archive copy</button>
              {expired && <>
                <button type="button" className="danger-button" disabled={busy} onClick={() => act(() => onPurge(true), "")}>Purge now</button>
                {desk && <button type="button" disabled={busy} onClick={() => act(() => onPurge(false), "")}>Close and keep locked</button>}
              </>}
            </div>
            {message && <p role="status">{message}</p>}
          </section>}
          {content && !expired && <div hidden={content !== "Send feedback"}>
            <FeedbackForm key={visit} activeTier={status.mode} holdTier={tier} lastParse={metrics} view={view}
              recordCount={activeRevision(workspace).records.length} />
          </div>}
        </div>
      </dialog>
    </div>}
  </>;
}
