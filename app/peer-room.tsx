import { useLayoutEffect, useRef, useState } from "react";
import { bridgeAvailable, invitationRoute, type PairRoute } from "./bound-pair";
import { PeerLink, SIGNAL_LIMIT } from "./peer-transport";
import {
  MAX_GUESTS, announceRole, isRoleControl, readAnnouncement, readRoster, shareRoster, type Roster,
} from "./team-roles";
import "./peer-room.css";

export type PeerSend = (payload: string) => Promise<void>;
type PeerProps = {
  onReceive: (payload: string) => void | Promise<void>;
  onConnection: (send: PeerSend | null, isHost: boolean) => void;
  role: string;
  onRoster?: (roster?: Roster) => void;
  onPairing?: (active: boolean) => void;
  disabled?: boolean;
  canHost?: boolean;
};

const fallback = "Try a fresh invitation on the same site or exchange a backup file.";
const closedNotice = "Room closed. Copies saved by participants remain in their browsers.";
// Scrub the capability before the app creates navigation entries. A pasted
// invitation still needs an explicit action before WebRTC starts.
function takeFragment() {
  if (typeof location === "undefined" || !location.hash.startsWith("#room=")) return "";
  const link = location.origin + "/" + location.hash;
  history.replaceState(history.state, "", location.pathname + location.search);
  return link.length <= SIGNAL_LIMIT && invitationRoute(link) ? link : "";
}
let invitation = takeFragment();
export function acceptRoomFragment() {
  const value = takeFragment();
  if (!value) return false;
  invitation = value;
  window.dispatchEvent(new Event("in-keeping-invitation"));
  return true;
}
export function hasPeerInvite() { return Boolean(invitation); }

export function PeerRoom(props: PeerProps) {
  if (props.disabled) return <p className="field-help">Live rooms are unavailable for this workspace.</p>;
  if (!window.isSecureContext || !crypto.subtle)
    return <p className="field-help">Live rooms need a secure browser. Exchange a backup file instead.</p>;
  return <ActiveRoom {...props} />;
}

type Pairing = "idle" | "preparing" | "inviting" | "replying" | "connecting";

function ActiveRoom({ onReceive, onConnection, onRoster, onPairing, role, canHost = true }: PeerProps) {
  const handlers = useRef({ onReceive, onConnection, onRoster, onPairing });
  useLayoutEffect(() => {
    handlers.current = { onReceive, onConnection, onRoster, onPairing };
  }, [onReceive, onConnection, onRoster, onPairing]);
  const links = useRef(new Set<PeerLink>());
  const claims = useRef(new Map<PeerLink, string>());
  const pairing = useRef<PeerLink | null>(null);
  const incoming = useRef(Promise.resolve());
  const [phase, setPhase] = useState<Pairing>("idle");
  const [output, setOutput] = useState("");
  const [input, setInput] = useState(invitation);
  const [connected, setConnected] = useState(0);
  const [hosting, setHosting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const section = useRef<HTMLElement>(null);
  const previous = useRef(phase);
  const [method, setMethod] = useState<PairRoute>();
  const bridge = bridgeAvailable();
  const preferred = bridge ? "bridge" : "direct";
  const route = method ?? invitationRoute(input.trim()) ?? preferred;
  const tabs = typeof BroadcastChannel === "function";
  const direct = typeof RTCPeerConnection === "function";
  const canInvite = canHost && !input && (!connected || (hosting && connected < MAX_GUESTS));
  useLayoutEffect(() => {
    function update() {
      if (!pairing.current && !links.current.size) setInput(invitation);
    }
    window.addEventListener("in-keeping-invitation", update);
    return () => window.removeEventListener("in-keeping-invitation", update);
  }, []);
  // Keep focus off private codes so speech and screen sharing do not expose
  // them automatically. Never pull focus back from an unrelated control.
  useLayoutEffect(() => {
    const root = section.current;
    const prior = previous.current;
    previous.current = phase;
    if (!root || root.closest("[hidden], [inert]") || (phase === prior && !error)) return;
    const active = document.activeElement;
    if (active && active !== document.body && active !== root.closest("dialog") && !root.contains(active)) return;
    const target = error ? "[data-next=error]" : phase === "inviting" || phase === "replying" ? "[data-next=copy]"
      : phase !== "idle" ? "[data-next=waiting]" : connected ? "[data-next=status]" : "[data-next=start], summary";
    root.querySelector<HTMLElement>(target)?.focus();
  }, [phase, connected, error]);

  // Leave and Close remove the button while the pairing phase stays idle.
  // Keep the keyboard cursor in the dialog on the outcome of that action.
  useLayoutEffect(() => {
    if (message === closedNotice) section.current?.querySelector<HTMLElement>("[data-next=closed]")?.focus();
  }, [message]);

  function publishRoster() {
    const participants = [...links.current].filter(link => claims.current.has(link));
    if (!participants.length) { handlers.current.onRoster?.(); return; }
    const roles = [role, ...participants.map(link => claims.current.get(link)!)];
    handlers.current.onRoster?.({ self: 0, roles });
    for (const [i, link] of participants.entries()) {
      void link.send(shareRoster(roles, i + 1)).catch(() => {
        if (!links.current.has(link)) return;
        link.close();
        removeMember(link, "A role update could not be delivered. Reconnect the guest.");
      });
    }
  }

  function removeMember(link: PeerLink, reason: string) {
    if (!links.current.delete(link)) return;
    claims.current.delete(link);
    setConnected(links.current.size);
    if (links.current.size) publishRoster();
    else {
      handlers.current.onRoster?.();
      handlers.current.onConnection(null, link.host);
    }
    setError(reason);
  }

  function cancelPairing() {
    handlers.current.onPairing?.(false);
    invitation = "";
    pairing.current?.close();
    pairing.current = null;
    setMethod(undefined);
    setPhase("idle");
    setInput("");
    setOutput("");
    setMessage("");
    setError("");
  }

  function leave() {
    cancelPairing();
    for (const link of links.current) link.close();
    links.current.clear();
    claims.current.clear();
    handlers.current.onRoster?.();
    setConnected(0);
    handlers.current.onConnection(null, hosting);
    setMessage(closedNotice);
  }

  useLayoutEffect(() => {
    const active = links.current;
    const members = claims.current;
    const shutdown = () => {
      const first = active.values().next().value;
      pairing.current?.close();
      pairing.current = null;
      for (const link of active) link.close();
      active.clear();
      members.clear();
      handlers.current.onPairing?.(false);
      handlers.current.onRoster?.();
      if (first) handlers.current.onConnection(null, first.host);
    };
    function pageHidden() {
      shutdown();
      invitation = "";
      setConnected(0);
      setMethod(undefined);
      setPhase("idle");
      setInput("");
      setOutput("");
      setMessage("");
    }
    window.addEventListener("pagehide", pageHidden);
    return () => {
      window.removeEventListener("pagehide", pageHidden);
      shutdown();
    };
  }, []);

  async function pair(host: boolean, requested: PairRoute = route) {
    if (pairing.current || links.current.size >= MAX_GUESTS) return;
    invitation = "";
    handlers.current.onPairing?.(true);
    setMethod(requested);
    setPhase("preparing");
    setError("");
    setMessage("");
    const active = links.current;
    let peer: PeerLink | undefined;
    let announced = false;
    try {
      if (!host && !invitationRoute(input.trim())) throw new Error();
      const link: PeerLink = new PeerLink(host, {
        opened() {
          if (pairing.current !== link) return link.close();
          pairing.current = null;
          cancelPairing();
          active.add(link);
          setHosting(host);
          setConnected(active.size);
          // Capture this room's members. A delayed send from a previous room
          // must never target a new invitation after the user leaves.
          const audience = [...active];
          handlers.current.onConnection(async payload => {
            const peers = audience.filter(member => active.has(member));
            if (!peers.length) throw new Error("Room closed. " + fallback);
            await Promise.all(peers.map(member => member.send(payload)));
          }, host);
        },
        async received(payload) {
          if (!active.has(link)) return;
          if (isRoleControl(payload)) {
            if (host) {
              if (claims.current.has(link)) throw new Error("This guest already shared a role.");
              claims.current.set(link, readAnnouncement(payload));
              publishRoster();
            } else {
              if (!announced) throw new Error("The host has not shared a workspace yet.");
              handlers.current.onRoster?.(readRoster(payload, role));
            }
            return;
          }
          if (host && !claims.current.has(link)) throw new Error("This guest has not shared a role.");
          if (!host && !announced) {
            // Never put a role in an invitation or a reply. Wait for an
            // authenticated host transfer before sending a guest claim.
            announced = true;
            await link.send(announceRole(role));
          }
          // Serialize reconciliation, including simultaneous guest edits.
          const task = incoming.current.then(() => {
            if (active.has(link)) return handlers.current.onReceive(payload);
          });
          incoming.current = task.catch(() => undefined);
          return task;
        },
        dropped(reason) {
          if (pairing.current === link) {
            cancelPairing();
            setError(reason);
          } else removeMember(link, reason);
        },
      }, requested);
      peer = link;
      pairing.current = link;
      const code = host ? await link.invite() : await link.reply(input);
      if (pairing.current !== link) return;
      setInput("");
      setOutput(code);
      setPhase(host ? "inviting" : "replying");
    } catch {
      if (peer && pairing.current !== peer) return;
      cancelPairing();
      if (!host) setInput(input);
      setError(host ? "Could not prepare an invitation. " + fallback : "Check the invitation and site address, or ask for a new link.");
    }
  }

  async function connect() {
    const link = pairing.current;
    if (!link) return;
    setError("");
    setMessage("");
    setPhase("connecting");
    try {
      await link.connect(input);
    } catch {
      if (pairing.current !== link) return;
      setPhase("inviting");
      setError("The reply did not match this invitation. Check the code or create a new invitation.");
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(output);
      setMessage("Copied. Share only with the person you verified.");
    } catch {
      setMessage("Select the code above and copy it manually.");
    }
  }

  return <section ref={section} aria-label="Live room" className="peer-room">
    <h3>Live room</h3>
    <p role="status" data-next="status" tabIndex={-1}>{connected
      ? hosting ? `Hosting · ${connected} of ${MAX_GUESTS} guests connected` : "Connected to the host"
      : "No one connected"}</p>
    <p id="room-route">{route === "bridge"
      ? (location.protocol === "http:" ? "Use two browsers on this device. "
        : location.hostname === "rooms.inkeep.ing"
          ? "Use rooms.inkeep.ing on both devices. Cloudflare carries the connection. Rooms close after 30 minutes idle or four hours. "
          : "Use browsers on this private site. ") +
        "The room server forwards encrypted updates in memory. It can see connection details and transfer sizes."
      : route === "tabs" ? "Open the invitation in a new tab of this browser profile. Updates stay in this browser."
      : "Pair directly on the same network. Browser discovery must work and participants may see network addresses."}
      {" "}Participants can keep copies. Exchange codes privately with someone you trust.</p>
    {phase === "idle" && <>
      {canInvite && <div className="team-actions">
        {(bridge || direct) && <button type="button" className="secondary-button" data-next="start" aria-describedby="room-route" onClick={() => pair(true, preferred)}>{connected ? "Invite another guest" : "Create invitation"}</button>}
        {tabs && <button type="button" data-next="start" onClick={() => pair(true, "tabs")}>Invite another tab</button>}
      </div>}
      {!connected && <details open={!!input || undefined}>
        <summary>Join with an invitation</summary>
        <label className="property-row"><span>Invitation link</span><textarea placeholder="Paste the invitation link…" rows={2} maxLength={SIGNAL_LIMIT} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={input} onChange={e => setInput(e.target.value)} /></label>
        <button type="button" className="secondary-button" aria-describedby="room-route" disabled={!input.trim()} onClick={() => pair(false)}>Prepare reply</button>
        {input && <button type="button" onClick={cancelPairing}>Discard invitation</button>}
      </details>}
    </>}
    {(phase === "inviting" || phase === "replying") && <>
      <p>{phase === "inviting"
        ? "Send this single-use link to one guest. They have ten minutes to open it and send you their reply."
        : "Send this reply to the host and keep this tab open while they connect."}</p>
      <label className="property-row"><span>{phase === "inviting" ? "Private invitation" : "Your reply"}</span><textarea autoComplete="off" readOnly rows={2} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={output} onFocus={e => e.target.select()} /></label>
      <button type="button" data-next="copy" onClick={copyCode}>{phase === "inviting" ? "Copy invitation" : "Copy reply"}</button>
      {phase === "inviting" && <>
        <label className="property-row"><span>Guest reply</span><textarea placeholder="Paste the guest reply…" rows={2} maxLength={SIGNAL_LIMIT} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={input} onChange={e => setInput(e.target.value)} /></label>
        <p>Connecting shares the workspace with this guest, including its records and history.</p>
        <button type="button" className="secondary-button" disabled={!input.trim()} onClick={connect}>Connect guest</button>
      </>}
    </>}
    {(phase === "preparing" || phase === "connecting") && <p role="status" data-next="waiting" tabIndex={-1}>{phase === "preparing" ? "Preparing connection…" : "Connecting…"}</p>}
    {phase !== "idle" && <button type="button" onClick={cancelPairing}>Cancel pairing</button>}
    {!!connected && <button type="button" onClick={leave}>{hosting ? "Close room" : "Leave room"}</button>}
    {message && <p role="status" data-next={message === closedNotice ? "closed" : undefined} tabIndex={-1}>{message}</p>}
    {error && <p role="alert" data-next="error" tabIndex={-1} className="field-error">{error}</p>}
  </section>;
}
