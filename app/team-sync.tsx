import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { activeRevision, isHoldExpired, type Workspace } from "./lab-core";
import { makeWorkspaceBackup, type WorkspaceBackupReviewSnapshot } from "./workspace-backups";
import { PeerRoom, type PeerSend } from "./peer-room";
import { focusWhenScrollable } from "./keyboard";
import {
  fileSupport, pickers, stamp, teamCheckpoint, writeTeamFile,
  type Checkpoint, type SavedDesk, type SharedHandle,
} from "./team-file";
import {
  hasEarlierHold, mergeTeamCopy, planMerge, readTeamFile, requireShareable, sharedId,
  type Difference, type Resolutions, type TeamPolicy,
} from "./team-merge";
import { acquireSharing, verifyOutgoing, type SharingLease } from "./sharing-lock";
import type { Mode } from "./feedback";
import { InlineInput, InlineText } from "./inline-value";
import { MAX_ROLE_LENGTH, recordFileRole, roomDescription, validRole, type Roster } from "./team-roles";
import "./team-roles.css";

export type TeamStatus = { mode: Mode; attention?: boolean; roles?: string; people?: number };

export type SyncProps = {
  workspace: Workspace;
  desk: SavedDesk | null;
  blank: boolean;
  paused: boolean;
  save: (workspace: Workspace, expected: Workspace) => Promise<SavedDesk>;
  backup: () => Promise<void>;
  onState: (state: TeamStatus) => void;
};
type Stage = {
  file: File; snapshot: WorkspaceBackupReviewSnapshot; conflicts: Difference[];
  base?: Workspace; against: Workspace; handle?: SharedHandle;
};
type Link = { send: PeerSend; host: boolean; ready: boolean };
const display = (value: unknown) => value === undefined ? "Removed" : typeof value === "string" ? value : JSON.stringify(value, null, 2);
const label = (route?: string) => route === "room" ? "Live room" : route === "file" ? "Shared file" : "Local";

function ResolveFields({ fields, choose, answers }: { fields: Difference[]; choose: (value: Resolutions) => void; answers: Resolutions }) {
  const prefix = useId();
  return fields.map(({ key, field, local, incoming, editable }, index) => {
    const id = prefix + "-" + index;
    const choice = answers[key];
    return <fieldset key={key} className="team-difference">
      <legend>{field}</legend>
      <div className="team-pair">
        <div>
          <label><input type="radio" name={key} checked={choice === "local"} aria-describedby={id + "-local"} onChange={() => choose({ ...answers, [key]: "local" })} />
            Your offline version</label>
          <pre id={id + "-local"} role="group" aria-label={field + " · offline value"} ref={focusWhenScrollable}>{display(local)}</pre>
        </div>
        <div>
          <label><input type="radio" name={key} checked={choice === "incoming"} aria-describedby={id + "-incoming"} onChange={() => choose({ ...answers, [key]: "incoming" })} />
            Shared version</label>
          <pre id={id + "-incoming"} role="group" aria-label={field + " · incoming value"} ref={focusWhenScrollable}>{display(incoming)}</pre>
        </div>
      </div>
      {editable && <label className="property-row"><span>Combine text</span>
        <InlineText rows={2} maxLength={2000} autoComplete="off" spellCheck={false} value={typeof choice === "object" ? choice.text : ""}
          placeholder="Combine the two versions…" onValue={text => choose({ ...answers, [key]: { text } })} />
      </label>}
    </fieldset>;
  });
}

export function TeamSync(props: SyncProps) {
  const { workspace, desk, paused, blank, onState } = props;
  const [role, setRole] = useState("");
  const [policy, setPolicy] = useState("");
  const [roster, setRoster] = useState<Roster>();
  const [pairing, setPairing] = useState(false);
  const [fileRoles, setFileRoles] = useState<string[]>([]);
  const registerFileRole = useRef(false);
  const [consent, setConsent] = useState(false);
  const [stored, setStored] = useState<Checkpoint>();
  const [loaded, setLoaded] = useState<string>();
  const [stage, setStage] = useState<Stage>();
  const [answers, setAnswers] = useState<Resolutions>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [route, setRoute] = useState<TeamPolicy["route"]>();
  const [working, setWorking] = useState(false);
  const current = useRef(props);
  const checkpoint = useRef<Checkpoint | undefined>(undefined);
  const peer = useRef<Link | undefined>(undefined);
  const lease = useRef<SharingLease | undefined>(undefined);
  const leaseEpoch = useRef(0);
  const stampSeen = useRef("");
  const inProgress = useRef<Promise<void> | null>(null);
  const mounted = useRef(false);
  const recent = useRef(new Map<string, Workspace>());
  const outgoing = useRef<Workspace | undefined>(undefined);
  const liveFile = useRef<SharedHandle | undefined>(undefined);
  const failures = useRef(0);
  const retryAt = useRef(0);
  useLayoutEffect(() => { current.current = props; });
  useLayoutEffect(() => {
    mounted.current = true;
    function leave() {
      leaseEpoch.current++;
      liveFile.current = undefined;
      peer.current = undefined;
      lease.current?.release();
      lease.current = undefined;
      recent.current.clear();
      outgoing.current = undefined;
    }
    function hide() {
      leave();
      setRoute(undefined);
      setConsent(false);
      setStage(undefined);
      setAnswers({});
      setFileRoles([]);
      setMessage("");
    }
    window.addEventListener("pagehide", hide);
    return () => {
      window.removeEventListener("pagehide", hide);
      mounted.current = false;
      leave();
    };
  }, []);
  useLayoutEffect(() => {
    if (route || stage || working || pairing) return;
    leaseEpoch.current++;
    lease.current?.release();
    lease.current = undefined;
    recent.current.clear();
  }, [route, stage, working, pairing]);
  async function lead(saved: SavedDesk) {
    if (!mounted.current) throw new Error("This session ended.");
    if (!lease.current) {
      const generation = leaseEpoch.current;
      const acquired = await acquireSharing(saved.id);
      if (!mounted.current || generation !== leaseEpoch.current) {
        acquired.release();
        throw new Error("This session ended.");
      }
      lease.current = acquired;
    }
    if (lease.current.id !== saved.id) throw new Error("The workspace changed. Disconnect and reconnect.");
  }
  const id = desk?.id;
  const token = desk?.token;
  useEffect(() => {
    if (!id || !token || isHoldExpired(workspace)) return;
    let active = true;
    teamCheckpoint({ id, token }).then(value => {
      if (active && !checkpoint.current) setStored(value);
    }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoaded(id); });
    return () => { active = false; };
  }, [id, token, workspace]);
  useEffect(() => {
    const live = route === "room" ? roster : undefined;
    const roles = live ? "Self-reported roles · " + roomDescription(live)
      : route === "file" && fileRoles.length ? "Recent file roles · " + fileRoles.join(" / ") : undefined;
    onState({ mode: label(route), attention: Boolean(stage || error || stored?.pending), roles, people: live?.roles.length });
  }, [onState, route, error, stage, stored, roster, fileRoles]);

  const claim = role.trim().normalize("NFC");
  const allowed = consent && validRole(claim) && !!policy.trim();
  const pending = paused || working || (desk && loaded !== id) || (!desk && !blank);
  const check = (w: Workspace) => mounted.current && current.current.workspace === w && !current.current.paused && !isHoldExpired(w);
  const permission = (via: TeamPolicy["route"]): TeamPolicy => {
    if (!allowed) throw new Error("Confirm the sharing policy for this session.");
    return { role: claim, policy: policy.trim().normalize("NFC"), route: via };
  };
  async function run(task: () => Promise<void>, automatic = false) {
    if (inProgress.current || !mounted.current) return;
    let release!: () => void;
    inProgress.current = new Promise<void>(resolve => { release = resolve; });
    if (!automatic) setWorking(true);
    try {
      await task();
      failures.current = retryAt.current = 0;
      setError("");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      retryAt.current = Date.now() + Math.min(60_000, 3000 * 2 ** Math.min(failures.current++, 5));
      setError((e instanceof Error ? e.message : "Sharing interrupted.") + " Your saved copy stays local. Retry or exchange a backup.");
    } finally {
      inProgress.current = null;
      release();
      if (!automatic) setWorking(false);
    }
  }
  async function remember(saved: SavedDesk, value: Checkpoint) {
    await teamCheckpoint(saved, value);
    checkpoint.current = value;
    setStored(value);
  }
  async function rememberParent(w: Workspace) {
    const map = recent.current;
    map.set(await sharedId(w), w);
    if (map.size > 4) map.delete(map.keys().next().value!);
  }
  async function apply(candidate: Stage, choices?: Resolutions) {
    const { base, snapshot, against, handle } = candidate;
    const via = handle ? "file" : "room";
    if (against !== current.current.workspace || !check(against)) throw new Error("The local copy changed. Review again after saving.");
    if (current.current.desk) await lead(current.current.desk);
    const next = await mergeTeamCopy(snapshot, permission(via), base ? { base, local: against, choices } : undefined);
    if (!check(against)) throw new Error("An edit started. Finish it before applying the update.");
    const saved = await current.current.save(next, against);
    if (!mounted.current) return;
    await lead(saved);
    await remember(saved, { route: via, base: snapshot.workspace, handle });
    await rememberParent(snapshot.workspace);
    if (peer.current) peer.current.ready = true;
    setStage(undefined);
    setAnswers({});
    stampSeen.current = "";
    // A saved room handoff can be resolved after the tab or host left.
    // A checkpoint alone is not a live connection.
    setRoute(handle ? "file" : peer.current ? "room" : undefined);
    setMessage("Team update saved as unverified. Check Changes and Incidents.");
    // Relay against the previous host state, which the other guests have.
    // Wait for React to expose the confirmed save before sending it.
    if (!handle && peer.current?.host) outgoing.current = against;
  }
  async function receive(source: File, handle?: SharedHandle, parent?: string, recovery?: Checkpoint) {
    if (source.size > 26 * 1024 * 1024) throw new Error("This handoff exceeds the backup limit.");
    // Freeze bytes from the drive. A File backed by a changing path can
    // become unreadable while a conflict is awaiting a decision.
    const file = handle ? new File([await source.arrayBuffer()], source.name, { type: source.type }) : source;
    const snapshot = await readTeamFile(file);
    if (handle && liveFile.current !== handle) return;
    const { workspace: local, desk: saved, blank: empty } = current.current;
    const via = handle ? "file" : "room";
    const link = recovery ?? checkpoint.current;
    const remote = snapshot.workspace;
    if (!mounted.current) return;
    if (saved) await lead(saved);
    if (!saved && !empty) throw new Error("Start with a blank tab or reopen the saved team copy.");
    if (saved && remote.audit[0].hash !== local.audit[0].hash) throw new Error("Unrelated workspace. Open this handoff in a blank tab.");
    if (handle) setFileRoles(snapshot.envelope.fileRoles ?? []);
    const remoteId = await sharedId(remote);
    let base = link?.base;
    if (saved && remote.audit[0].hash === local.audit[0].hash && remoteId === await sharedId(local)) {
      await remember(saved, { route: via, base: remote, handle });
      if (peer.current) peer.current.ready = true;
      setStage(undefined);
      setAnswers({});
      setRoute(handle ? "file" : peer.current ? "room" : undefined);
      setMessage("Both copies agree.");
      return;
    }
    if (parent && base && parent !== await sharedId(base)) {
      if (recent.current.has(remoteId)) return; // a delayed echo
      base = recent.current.get(parent);
      if (!base) throw new Error("Missing shared parent. Reconnect with a fresh backup before merging.");
    }
    if (saved && !base) throw new Error("No shared baseline. Open this file in a blank tab to keep your existing copy.");
    if (saved && base && !recovery?.pending && !hasEarlierHold(remote, local) && remoteId === await sharedId(base)) {
      if (peer.current) peer.current.ready = true;
      return;
    }
    const conflicts = base ? planMerge(base, local, remote).conflicts : [];
    const candidate = { file, snapshot, conflicts, against: local, base, handle };
    if (handle && liveFile.current !== handle) return;
    if (saved && base) {
      await remember(saved, { route: via, base, handle, pending: file, parent });
    }
    if (handle && liveFile.current !== handle) return;
    setStage(candidate);
    setAnswers({});
    if (!saved || conflicts.length || !check(local) || recovery?.pending) {
      setMessage(!saved ? "Review this first handoff before creating its local copy." : "An update is waiting for review.");
      return;
    }
    await apply(candidate);
  }
  async function publish(local: Workspace, saved: SavedDesk) {
    const target = peer.current;
    if (!target?.ready || !mounted.current) return;
    if (checkpoint.current?.pending) return;
    const force = outgoing.current;
    const base = force ?? checkpoint.current?.base ?? local;
    const parent = await sharedId(base);
    if (!force && parent === await sharedId(local)) return;
    await lead(saved);
    await verifyOutgoing(saved, local);
    const text = await makeWorkspaceBackup(local);
    if (!check(local) || target !== peer.current) return;
    await rememberParent(base);
    if (!check(local) || target !== peer.current || lease.current?.id !== saved.id) return;
    requireShareable(local);
    await target.send(parent + "\n" + text);
    if (target !== peer.current) return;
    await remember(saved, { route: "room", base: local });
    if (force === outgoing.current) outgoing.current = undefined;
    setMessage("Saved revision sent to the live room.");
  }
  async function poll(force = false) {
    const link = checkpoint.current;
    const { desk: saved, workspace: local } = current.current;
    if (!link?.handle || !saved || !check(local) || link.pending) return;
    await lead(saved);
    const handle = link.handle;
    const file = await handle.getFile();
    const changed = await sharedId(local) !== await sharedId(link.base);
    if (liveFile.current !== handle || (!force && !changed && stamp(file) === stampSeen.current)) return;
    const incoming = await readTeamFile(file);
    if (liveFile.current !== handle || !check(local)) return;
    if (incoming.workspace.audit[0].hash !== local.audit[0].hash) throw new Error("The linked file was replaced by another workspace.");
    if (hasEarlierHold(incoming.workspace, local) || await sharedId(incoming.workspace) !== await sharedId(link.base)) {
      await receive(file, handle);
      return;
    }
    const previous = incoming.envelope.fileRoles ?? [];
    // Register a new role once after a deliberate join. Do not republish
    // local evidence or create extra revisions for role-only changes.
    if (changed || (registerFileRole.current && !previous.includes(claim))) {
      await verifyOutgoing(saved, local);
      if (!check(local) || liveFile.current !== handle || lease.current?.id !== saved.id) return;
      const labels = recordFileRole(claim, previous);
      const content = changed ? local : incoming.workspace;
      stampSeen.current = await writeTeamFile(handle, content, file, () => liveFile.current === handle && check(local), labels);
      if (liveFile.current !== handle) return;
      registerFileRole.current = false;
      setFileRoles(labels);
      if (changed) await remember(saved, { route: "file", base: local, handle });
      setMessage(changed ? "Saved changes written to the shared file." : "Role added to the shared file.");
    } else {
      registerFileRole.current = false;
      setFileRoles(previous);
      stampSeen.current = stamp(file);
      setMessage("Both copies agree.");
    }
  }
  const tick = useEffectEvent(() => {
    if (paused || stage || Date.now() < retryAt.current || inProgress.current || !desk) return;
    if (route === "file") void run(() => poll(), true);
    if (route === "room" && peer.current?.ready) void run(() => publish(workspace, desk), true);
  });
  useEffect(() => {
    if (!route) return;
    const timer = setInterval(tick, route === "file" ? 3000 : 600);
    return () => clearInterval(timer);
  }, [route]);

  async function startFile(kind: "link" | "open" | "reconnect") {
    permission("file");
    if (kind === "link" && desk) {
      const handle = await pickers().showSaveFilePicker!({ suggestedName: "team.inkeeping.json" });
      const file = await handle.getFile();
      if (file.size) throw new Error("Choose a new empty file to avoid replacing another handoff.");
      await lead(desk);
      await verifyOutgoing(desk, workspace);
      if (await teamCheckpoint(desk)) throw new Error("This workspace already has a link. Reopen it to review.");
      if (!check(workspace) || lease.current?.id !== desk.id) throw new Error("The workspace changed before linking.");
      liveFile.current = handle;
      const labels = recordFileRole(claim);
      stampSeen.current = await writeTeamFile(handle, workspace, file, () => liveFile.current === handle && check(workspace), labels);
      registerFileRole.current = false;
      setFileRoles(labels);
      await remember(desk, { route: "file", base: workspace, handle });
      setRoute("file");
      setMessage("Linked. Save local edits to share them.");
    } else {
      const handle = kind === "reconnect" ? stored?.handle : (await pickers().showOpenFilePicker!())[0];
      if (!handle || await handle.requestPermission({ mode: "readwrite" }) !== "granted") throw new Error("Read and write permission is needed for this file.");
      liveFile.current = handle;
      registerFileRole.current = true;
      if (kind === "reconnect" && stored && desk) {
        await lead(desk);
        const latest = await teamCheckpoint(desk);
        if (!latest?.handle || !await handle.isSameEntry(latest.handle) || liveFile.current !== handle) {
          throw new Error("The saved link changed. Reopen the workspace to review.");
        }
        // IndexedDB returned a clone. After native identity verification
        // keep the exact handle authorized for this connection.
        checkpoint.current = { ...latest, handle };
        setStored(checkpoint.current);
        setRoute("file");
        if (latest.pending) await receive(latest.pending, handle, undefined, checkpoint.current);
        else await poll(true);
      } else await receive(await handle.getFile(), handle);
    }
  }
  function connected(send: PeerSend | null, host: boolean) {
    peer.current = send ? { send, host, ready: host } : undefined;
    setRoute(send ? "room" : undefined);
    if (!send) { outgoing.current = undefined; return; }
    checkpoint.current = stored?.route === "room" ? stored : undefined;
    if (host && desk) {
      outgoing.current = checkpoint.current?.base ?? workspace;
      void run(() => publish(workspace, desk));
    }
  }
  async function fromPeer(text: string) {
    const parent = text.slice(0, 64);
    if (!/^[a-f0-9]{64}$/.test(parent) || text[64] !== "\n") throw new Error("Unrecognized team message.");
    if (stage || checkpoint.current?.pending) throw new Error("Resolve the waiting update first. Reconnect to receive later changes.");
    // Wait for the operation itself. Background browsers coalesce timers
    // and can otherwise run each retry during the next automatic poll.
    const source = peer.current;
    while (inProgress.current && mounted.current) await inProgress.current;
    if (!source || peer.current !== source || !mounted.current) return;
    if (checkpoint.current?.pending) throw new Error("Resolve the staged update first.");
    await run(() => receive(new File([text.slice(65)], "room.inkeeping.json", { type: "application/json" }), undefined, parent));
  }
  const locked = Boolean(route || stage || working || pairing);
  return <section className="team-sync" aria-label="Team handoff">
    {route === "room" && roster && <section aria-label="Connected roles" className="team-roles" aria-live="polite" aria-atomic="true">
      <h3>In this room</h3>
      <ul>{roster.roles.map((value, i) => <li key={i}>
        <span>{i ? "Guest " + i : "Host"}{i === roster.self && " · You"}</span><bdi>{value}</bdi>
      </li>)}</ul>
      <p>Roles are self-reported. Verify each person separately.</p>
    </section>}
    {(route === "file" || stage?.handle) && !!fileRoles.length && <section aria-label="Recent file roles" className="team-roles" aria-live="polite" aria-atomic="true">
      <h3>Recent file roles</h3>
      <ul>{fileRoles.map((value, i) => <li key={value}>
        <span>{i ? "Earlier" : "Latest"}</span><bdi>{value}</bdi>
      </li>)}</ul>
      <p>Self-reported when joining or saving. A file cannot show who is online.</p>
    </section>}
    <p>Local by default. Link a shared drive or pair browsers to exchange saved copies. Each copy includes all records, notes, decisions and history. Keep patron data out.</p>
    <details className="team-manual" open={!fileSupport() || undefined}>
      <summary>{fileSupport() ? "Manual handoff" : "Manual handoff · file linking unavailable"}</summary>
      <p>Use a private channel. The receiving desk can review this plaintext backup in Reports → Local workspaces.</p>
      <button type="button" onClick={() => run(props.backup)} disabled={working}>Download backup</button>
    </details>
    {(!desk && !blank) && <p>Save the workspace in this browser to host a handoff. To join a new team, start in a blank tab.</p>}
    {paused && <p>Sharing is paused. Finish drafts and save changes before continuing.</p>}
    {typeof location !== "undefined" && location.origin === "https://inkeep.ing" &&
      <p>Working on different devices? <a href="https://rooms.inkeep.ing/" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open IN KEEPING Rooms (new tab)</a> on each device. Rooms stores workspaces separately. Use a backup to transfer a copy.</p>}
    <fieldset disabled={locked} className="team-permission">
      <legend>Sharing permission for this session</legend>
      <div className="property-group">
        <label className="property-row"><span>Your role</span><InlineInput autoComplete="off" spellCheck={false} placeholder="Add a role…" value={role} required
          maxLength={MAX_ROLE_LENGTH} onValue={setRole} aria-invalid={!!claim && !validRole(claim)} /></label>
        <label className="property-row"><span>Policy or ticket</span><InlineInput autoComplete="off" spellCheck={false} placeholder="Add a reference…" value={policy} required
          maxLength={200} onValue={setPolicy} /></label>
      </div>
      {!!claim && !validRole(claim) && <p className="field-error" role="alert">Use letters, numbers and common punctuation in your role.</p>}
      <p>People in a room see your role. A linked file keeps up to eight recent roles, including yours when you join or save. Use a job function and omit names.</p>
      <label className="team-check"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
        Share saved changes and accept reviewed updates as unverified. Save each update here. Ask me about conflicting fields.</label>
    </fieldset>
    {allowed && !pending && !pairing && !route && !stage && <div className="team-actions">
      {fileSupport() && desk && !stored && <button type="button" onClick={() => run(() => startFile("link"))}>Link shared folder file</button>}
      {fileSupport() && !desk && <button type="button" onClick={() => run(() => startFile("open"))}>Open shared file</button>}
      {fileSupport() && stored?.handle && <button type="button" onClick={() => run(() => startFile("reconnect"))}>Reconnect file</button>}
      {stored?.pending && stored.route === "room" && <button type="button" onClick={() => run(() => receive(stored.pending!, undefined, stored.parent, stored))}>Review saved conflict</button>}
    </div>}
    {route === "file" && <p>Linked to <bdi>{stored?.handle?.name}</bdi>. Checks every three seconds. Save edits locally to share.</p>}
    {stored && !route && !stage && <p>{stored.pending ? "A handoff needs review." : "This desk has a saved " + label(stored.route).toLowerCase() + " checkpoint."} Reconnect to compare changes.</p>}
    {allowed && route !== "file" && !stage?.handle && !stored?.handle && (!stored?.pending || route === "room") && (desk || blank) &&
      <div hidden={Boolean(pending && !route)}>
        <PeerRoom role={claim} onRoster={setRoster} onPairing={setPairing} onConnection={connected}
          onReceive={fromPeer} canHost={Boolean(desk && !stage)} />
      </div>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="field-error">{error}</p>}
    {stage && !desk && !stage.handle && !route && <button type="button" onClick={() => {
      setStage(undefined); setMessage("Incoming handoff discarded."); setConsent(false);
    }}>Discard incoming copy</button>}
    {stage && <section aria-label="Review team update">
      <h3>{stage.conflicts.length ? "Resolve conflicting edits" : "Review team update"}</h3>
      <p><bdi>{stage.snapshot.workspace.name}</bdi> · {activeRevision(stage.snapshot.workspace).records.length} catalog records · {stage.snapshot.workspace.incidents.length} incidents · {stage.snapshot.workspace.revisions.length} revisions</p>
      <p>This backup passed structural checks. Its accuracy and origin are unverified.</p>
      {stage.against !== workspace
        ? <button type="button" disabled={pending} onClick={() => run(() => receive(stage.file, stage.handle, undefined, checkpoint.current))}>Compare with saved changes</button>
        : <>
          <ResolveFields fields={stage.conflicts} choose={setAnswers} answers={answers} />
          <button type="button" disabled={pending || stage.conflicts.some(({ key }) => !answers[key])}
            onClick={() => run(() => apply(stage, answers))}>{!desk ? "Save as new unverified workspace" : "Save reconciled revision"}</button>
        </>}
    </section>}
    <div className="team-actions">
      {route === "file" && !stage && <button type="button" disabled={pending} onClick={() => run(() => poll(true))}>Check now</button>}
      {(route === "file" || stage?.handle) && <button type="button" disabled={working} onClick={() => {
        liveFile.current = undefined; checkpoint.current = undefined; setRoute(undefined); setStage(undefined); setConsent(false);
        registerFileRole.current = false;
        setFileRoles([]);
        setMessage("Disconnected. The shared file stays on disk.");
      }}>Disconnect file</button>}
      {stored && desk && !route && <button type="button" disabled={working} onClick={() => run(async () => {
        if (!confirm("Forget the link and any waiting handoff? Saved workspaces and external files stay intact.")) return;
        await lead(desk);
        await teamCheckpoint(desk, null);
        checkpoint.current = undefined; setStored(undefined); setStage(undefined); setMessage("Link forgotten.");
      })}>Forget link</button>}
    </div>
  </section>;
}
