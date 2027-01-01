import { apple, correctionField, plainKey, revealControl } from "./keyboard";
import { DialogPresence } from "./dialog-presence";
import { frostTime, showInspector, usePageTurn, useReadingChange } from "./reading-motion";
import { useValueTrace } from "./inline-value";
import { useDialogDismiss } from "./dialog-dismiss";
import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState,
  type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject,
} from "react";
import { guidance, ViewGuide } from "./workspace-guide";
import { Endpaper } from "./endpaper";
import type { Jump } from "./quick-open";

export const views = [
  { id: "overview", label: "Overview" },
  { id: "records", label: "Records" },
  { id: "services", label: "Services" },
  { id: "archives", label: "Archives" },
  { id: "incidents", label: "Incidents" },
  { id: "changes", label: "Changes" },
  { id: "reports", label: "Reports" },
] as const;
export type View = typeof views[number]["id"];
const ordinal = (index: number) => String(index + 1).padStart(2, "0");
export const viewJumps: Jump[] = views.map((item, i) => ({ ...item, kind: "view", hint: ordinal(i) }));

// Only entries made during this run belong to the window. A toolbar Back on
// launch must never navigate to an unrelated page in the browser's history.
type Trail = { pages: View[]; index: number; departing?: View; direct?: boolean };
const locationView = () => {
  const query = new URLSearchParams(location.search).get("view");
  return views.find(item => item.id === query)?.id ?? "overview";
};
const panes = ["#main", ".record-list", ".inspector", ".service-record-list", ".service-stage", ".schema-list", ".archive-record-layout", ".schema-stage", ".report-reader", ".local-workspace-manager", ".revision-list", ".change-inspector"];
export function useViewTrail(confirmLeave: () => boolean, pendingRef: RefObject<string>, origin: string) {
  const [owner] = useState(() => crypto.randomUUID());
  const [trail, setTrail] = useState<Trail>(() => ({ pages: [locationView()], index: 0 }));
  const { pages, index } = trail;
  const selected = pages[index];
  const view = trail.departing ?? selected;
  const turning = view !== selected;
  const arrive = useCallback(() => {
    setTrail(current => current.departing ? { pages: current.pages, index: current.index } : current);
  }, []);
  usePageTurn(turning, arrive);
  useReadingChange(view, "#main > section", trail.direct === true);
  const positions = useRef(new Map<View, { offsets: number[]; reading: boolean }>());
  const traversing = useRef(false);
  const remember = useCallback(() => {
    positions.current.set(view, {
      offsets: panes.map(selector => document.querySelector(selector)?.scrollTop ?? 0),
      reading: Boolean(document.querySelector(".split-view[data-reading]")),
    });
  }, [view]);
  function restore() {
    const saved = positions.current.get(view);
    const split = document.querySelector<HTMLElement>(".split-view:not(.is-empty)");
    if (split && saved?.reading) split.dataset.reading = "true";
    panes.forEach((selector, i) => {
      const pane = document.querySelector(selector);
      if (pane) pane.scrollTop = saved?.offsets[i] ?? 0;
    });
  }
  // Only brand the initial entry. A later effect can otherwise overwrite
  // the next destination when two Back events arrive in adjacent frames.
  useLayoutEffect(() => {
    history.replaceState({ owner, index: 0 }, "");
  }, [owner]);
  useLayoutEffect(() => {
    function readView(event: PopStateEvent) {
      traversing.current = false;
      const destination = event.state?.owner === owner ? event.state.index : -1;
      if (destination === index) return;
      const known = Number.isInteger(destination) && pages[destination] === locationView();
      const modal = document.querySelector("dialog[open]");
      if (modal || !confirmLeave()) {
        modal?.dispatchEvent(new Event("cancel", { cancelable: true }));
        if (known) history.go(index - destination);
        else {
          const url = new URL(location.href);
          url.searchParams.set("view", view);
          history.pushState({ owner, index: 0 }, "", url);
          setTrail({ pages: [view], index: 0 });
        }
        return;
      }
      remember();
      pendingRef.current = locationView() === "overview" && origin ? origin : "main";
      const departing = frostTime() && locationView() !== view ? view : undefined;
      setTrail(known ? { pages, index: destination, departing } : { pages: [locationView()], index: 0, departing });
    }
    addEventListener("popstate", readView);
    return () => removeEventListener("popstate", readView);
  }, [confirmLeave, index, origin, owner, pages, pendingRef, remember, view]);

  function changeView(next: View, focus = "main", turn = false) {
    if (next === selected) {
      if (turning) arrive();
      return true;
    }
    if (!confirmLeave()) return false;
    remember();
    pendingRef.current = focus;
    const url = new URL(location.href);
    url.searchParams.set("view", next);
    history.pushState({ owner, index: index + 1 }, "", url);
    const departing = turn && view !== next && frostTime() ? view : undefined;
    setTrail({ pages: [...pages.slice(0, index + 1), next], index: index + 1, departing, direct: !turn });
    return true;
  }
  function travel(delta: number) {
    if (traversing.current || !pages[index + delta] || history.state?.owner !== owner || history.state.index !== index) return;
    traversing.current = true;
    history.go(delta);
  }
  return { view, selected, turning, changeView, restore, forget: () => positions.current.clear(), travel, previous: pages[index - 1], next: pages[index + 1] };
}

// Both an assistive activation and our own arrow preview may be zero-detail
// clicks. Mark just the preview so a real activation can enter the reader.
const previews = new WeakSet<HTMLButtonElement>();
export function entersReader(event: MouseEvent<HTMLButtonElement>) {
  return event.detail === 0 && !previews.has(event.currentTarget);
}

function moveInList(event: KeyboardEvent<HTMLElement>, allowPreview: boolean) {
  if (!plainKey(event)) return;
  const target = event.target;
  if (target instanceof HTMLElement && event.key === "ArrowLeft" &&
      target.matches("#incident-detail-title, #record-detail-title, .finding-item")) {
    event.preventDefault();
    const split = target.closest<HTMLElement>(".split-view");
    showInspector(split, false);
    split?.querySelector<HTMLButtonElement>(".record-row.selected")?.focus();
    return;
  }
  if (!(target instanceof HTMLButtonElement)) return;
  const group = target.closest(".queue-switch, .inspector-sections");
  if (group && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
    const choices = Array.from(group.querySelectorAll<HTMLButtonElement>("button:enabled"));
    const step = event.key === "ArrowRight" ? 1 : -1;
    const index = event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1
      : (choices.indexOf(target) + step + choices.length) % choices.length;
    event.preventDefault();
    choices[index]?.focus();
    choices[index]?.click();
    return;
  }
  if (event.key === "ArrowRight" && target.matches(".record-row.selected")) {
    event.preventDefault();
    const split = target.closest<HTMLElement>(".split-view");
    showInspector(split, true);
    split?.querySelector<HTMLElement>(".inspector h2")?.focus();
    return;
  }
  const row = [".record-row", ".service-row", ".schema-row", ".archive-unit", ".view-item", ".plain-row"].find(c => target.matches(c));
  if (!row || !target.parentElement) return;
  const rows = Array.from(target.parentElement.querySelectorAll<HTMLButtonElement>(`:scope > ${row}:enabled`));
  const i = rows.indexOf(target);
  const at = event.key === "ArrowUp" ? i - 1 : event.key === "ArrowDown" ? i + 1
    : event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : null;
  if (at === null) return;
  event.preventDefault();
  if (at === -1 && row === ".record-row") {
    target.closest(".record-browser")?.querySelector<HTMLInputElement>(".list-search input")?.focus();
    return;
  }
  const next = rows[at];
  if (!next) return;
  next.focus();
  // Compact layouts move into a separate inspector on activation. Keep the
  // list in view there, and require explicit activation if any form is dirty.
  if (allowPreview && matchMedia("(min-width: 921px)").matches &&
    next.matches(".record-row, .service-row, .schema-row, .archive-unit") && next !== target && !next.classList.contains("selected")) {
    previews.add(next);
    try { next.click(); } finally { previews.delete(next); }
  }
}

// All four source lists share one split position for the current session.
// Use percentages so the preferred reading width adapts with the window.
const DividerContext = createContext<{ percent: number; setPercent: (value: number) => void }>({ percent: 33, setPercent: () => {} });
export function ListDivider({ name }: { name: string }) {
  const { percent, setPercent } = useContext(DividerContext);
  const drag = useRef<{ start: number; width: number; value: number } | null>(null);
  const resize = (value: number) => setPercent(Math.round(Math.max(30, Math.min(48, value))));
  return <div className="list-divider" role="separator" tabIndex={0} aria-orientation="vertical"
    aria-label={`${name} list width`} aria-valuemin={30} aria-valuemax={48} aria-valuenow={percent}
    aria-valuetext={`${percent} percent`} aria-controls="reader-list" title="Drag or use Left and Right arrows to resize. Double-click or press Return to reset."
    onDoubleClick={() => resize(33)}
    onKeyDown={event => {
      if (!plainKey(event)) return;
      if (event.key === "ArrowLeft") resize(percent - 1);
      else if (event.key === "ArrowRight") resize(percent + 1);
      else if (event.key === "Home") resize(30);
      else if (event.key === "End") resize(48);
      else if (event.key === "Enter") resize(33);
      else return;
      event.preventDefault();
    }}
    onPointerDown={event => {
      if (event.button !== 0 || !event.isPrimary) return;
      const width = event.currentTarget.parentElement!.clientWidth;
      drag.current = { start: event.clientX, width, value: percent };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
      const { start, width, value } = drag.current;
      resize(value + (event.clientX - start) * 100 / width);
    }}
    onLostPointerCapture={() => { drag.current = null; }}
  />;
}

const narrow = matchMedia("(max-width: 1079px)");
export function WorkspaceWindow({ children, tools, status, allowPreview, starting, identity, trail, onVisit, onJump, onWorkspace, onImport, importButton, importOpen }: {
  tools: ReactNode; status: ReactNode; allowPreview: boolean; starting: boolean;
  children: ReactNode; identity: ReactNode; trail: ReturnType<typeof useViewTrail>;
  onVisit: (view: View, turn: boolean) => boolean; onJump: () => void; onWorkspace: () => void; onImport: () => void;
  importButton: RefObject<HTMLButtonElement | null>; importOpen: boolean;
}) {
  const trace = useValueTrace();
  const { selected: view, previous, next, travel } = trail;
  const [guideOpen, setGuideOpen] = useState(false);
  // Keep orientation local to this window. Returning to a view frees the
  // toolbar for the task, with the same instructions always one click away.
  const [visited, setVisited] = useState<View[]>([]);
  const lastView = useRef(view);
  useLayoutEffect(() => {
    const previous = lastView.current;
    if (previous === view) return;
    lastView.current = view;
    setVisited(known => known.includes(previous) ? known : [...known, previous]);
  }, [view]);
  const [compact, setCompact] = useState(() => narrow.matches);
  const [percent, setPercent] = useState(33);
  const [collapsed, setCollapsed] = useState(true);
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const source = useRef<HTMLElement>(null);
  const nextFocus = useRef<"save" | "navigation" | null>(null);
  const expanded = compact ? open : !collapsed;
  const title = views.find(item => item.id === view)!.label;
  function close() {
    drawer.current?.close();
    setOpen(false);
    toggle.current?.focus({ preventScroll: true });
  }
  const drawerEvents = useDialogDismiss(close);
  const [slide, setSlide] = useState(false);
  function toggleSidebar(animate: boolean) {
    setSlide(animate);
    toggle.current?.focus({ preventScroll: true });
    if (compact) setOpen(true);
    else {
      if (collapsed && !animate) nextFocus.current = "navigation";
      setCollapsed(value => !value);
    }
  }
  useLayoutEffect(() => {
    if (nextFocus.current === "save") document.querySelector<HTMLButtonElement>(".save-status")?.focus();
    if (nextFocus.current === "navigation") source.current?.querySelector<HTMLButtonElement>("[aria-current]")?.focus();
    nextFocus.current = null;
  }, [collapsed, compact]);
  useLayoutEffect(() => {
    const sheet = drawer.current;
    if (!sheet || !open) return;
    sheet.showModal();
    sheet.querySelector<HTMLButtonElement>("[aria-current]")?.focus();
    return () => sheet.close();
  }, [open, compact]);
  useEffect(() => {
    function onResize() {
      if (document.activeElement?.matches(".save-status")) nextFocus.current = "save";
      const shouldFocus = drawer.current?.open || source.current?.contains(document.activeElement);
      drawer.current?.close();
      if (shouldFocus) toggle.current?.focus();
      setOpen(false);
      setCompact(narrow.matches);
    }
    narrow.addEventListener("change", onResize);
    return () => narrow.removeEventListener("change", onResize);
  }, []);
  useEffect(() => {
    function shortcut(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.shiftKey) return;
      // Control-Option is VoiceOver's modifier on Apple keyboards.
      if (apple && event.ctrlKey && event.altKey) return;
      if (event.repeat || document.querySelector("dialog[open]")) {
        if ((event.metaKey || event.ctrlKey) && !event.altKey && event.code === "KeyS") event.preventDefault();
        return;
      }
      if (!(event.metaKey || event.ctrlKey)) return;
      if (!event.altKey && event.key === "Enter" && event.target instanceof HTMLElement) {
        const form = event.target.closest<HTMLFormElement>("form[data-commit]");
        if (!form) return;
        event.preventDefault();
        // Keep validation and disabled states identical to clicking Save.
        const submit = form.querySelector<HTMLButtonElement>("button[type=submit]:enabled");
        if (submit) form.requestSubmit(submit);
        else {
          const field = correctionField(form);
          if (field) revealControl(field);
        }
      } else if (!event.altKey && event.code === "KeyK") {
        event.preventDefault();
        onJump();
      } else if (!event.altKey && event.code === "KeyS") {
        // Show the same explicit decision as the status control. This shortcut
        // never applies a draft, approves a write or downloads a page.
        event.preventDefault();
        onWorkspace();
      } else if (event.altKey && event.code === "KeyS") {
        event.preventDefault();
        toggleSidebar(false);
      }
    }
    addEventListener("keydown", shortcut);
    return () => removeEventListener("keydown", shortcut);
  });
  const sidebar = <>
    <div className="identity">{identity}{!compact && !collapsed && status}</div>
    <nav ref={source} id="workspace-menu" className="primary-nav" aria-label="Workspace">
      {views.map((item, index) =>
        <button key={item.id} type="button" className={view === item.id ? "view-item active" : "view-item"}
          aria-current={view === item.id ? "page" : undefined}
          onClick={event => {
            if (compact && view === item.id) drawer.current?.close();
            if (onVisit(item.id, event.detail > 0) && compact) {
              drawer.current?.close();
              setOpen(false);
            }
          }}>
          <span>{ordinal(index)}</span>{item.label}
        </button>)}
    </nav>
    <div className="sidebar-foot" aria-hidden="true"><Endpaper /></div>
  </>;
  return <div className="app-shell" {...trace} data-sidebar={expanded && !compact} onKeyDown={event => moveInList(event, allowPreview)}>
    <a className="skip-link" href="#main" onClick={event => {
      event.preventDefault();
      document.getElementById("main")?.focus({ preventScroll: true });
    }}>Skip to main content</a>
    <span className="sr-only" role="status" aria-atomic="true" id="field-feedback" />
    <span hidden id="list-return-help">Press Left Arrow here to return to the list.</span>
    {compact ? <DialogPresence>{open && <dialog ref={drawer} className="app-sidebar" aria-label="Workspace menu" {...drawerEvents}>
      <button type="button" className="chain-action close-sidebar" aria-label="Close workspace menu" onClick={close}>Close</button>
      {sidebar}
    </dialog>}</DialogPresence> : <aside className="app-sidebar" data-slide={slide} inert={collapsed}
      onKeyDown={event => {
        if (event.key === "Escape" && plainKey(event)) {
          event.preventDefault();
          toggleSidebar(false);
        }
      }}>{sidebar}</aside>}
    <div className="window-content" style={{ "--list-width": `${percent}%` } as React.CSSProperties}>
      <header className="app-header">
        <button className={`chain-action pane-toggle${compact ? " menu-toggle" : ""}`} ref={toggle} type="button"
          aria-label={compact ? "Workspace menu" : expanded ? "Hide sidebar" : "Show sidebar"}
          aria-controls={!compact || open ? "workspace-menu" : undefined} aria-expanded={expanded} aria-keyshortcuts={apple ? "Meta+Alt+S" : "Control+Alt+S"}
          title={compact ? "Workspace menu" : apple ? "Toggle sidebar (⌥⌘S)" : "Toggle sidebar (Ctrl+Alt+S)"} onClick={event => toggleSidebar(event.detail > 0)}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M9 4v16M5 8h1m-1 3h1m-1 3h1"/></svg>
        </button>
        <div className="travel">
          <button type="button" className="chain-action" onClick={() => travel(-1)} aria-label="Back" title="Back" disabled={!previous}>
            <svg aria-hidden="true" viewBox="0 0 20 20"><path d="m12.5 4-6 6 6 6"/></svg>
          </button>
          <button type="button" className="chain-action" onClick={() => travel(1)} aria-label="Forward" title="Forward" disabled={!next}>
            <svg aria-hidden="true" viewBox="0 0 20 20"><path d="m7.5 4 6 6-6 6"/></svg>
          </button>
        </div>
        <div className="window-name">
          {starting && view === "overview" && (compact || collapsed)
            ? <strong className="window-title wordmark">IN KEEPING</strong>
            : <strong className="window-title">{title}</strong>}
          {(compact || collapsed) && status}
          {!compact && !collapsed && !visited.includes(view) && <span className="view-hint">{guidance[view].hint}</span>}
        </div>
        {tools}
        <button type="button" className="chain-action guide-toggle" aria-label={title + " guide"} aria-haspopup="dialog"
          onClick={event => { event.currentTarget.focus(); setGuideOpen(true); }}><span>Guide</span></button>
        <button type="button" className="chain-action import-toggle" id="import-command" ref={importButton} aria-haspopup="dialog" aria-expanded={importOpen}
          onClick={event => { event.currentTarget.focus(); onImport(); }}>Import</button>
        <button type="button" className="chain-action jump-toggle" aria-haspopup="dialog" aria-label="Find"
          title="Find a title, reference, ID or task" aria-keyshortcuts="Meta+K Control+K"
          onClick={event => { event.currentTarget.focus(); onJump(); }}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8" cy="8" r="5.6"/><path d="m12.2 12.2 5 5"/></svg>
          <span>Find</span><kbd aria-hidden="true" data-key={apple ? "⌘K" : "Ctrl K"} />
        </button>
      </header>
      <DialogPresence>{guideOpen && <ViewGuide view={view} title={title} onClose={() => setGuideOpen(false)} />}</DialogPresence>
      <DividerContext.Provider value={{ percent, setPercent }}>{children}</DividerContext.Provider>
    </div>
  </div>;
}
