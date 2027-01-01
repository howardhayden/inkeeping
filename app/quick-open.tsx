import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useDialogDismiss } from "./dialog-dismiss";
import { useDialogLeaving } from "./dialog-presence";
import { MatchText } from "./search-fields";
import { prepareSearch, type Jump, type SearchHit } from "./workspace-search";
import "./quick-open.css";

export type { Jump } from "./workspace-search";
export type LastSearch = { query: string; key: string; top: number };
const prefix = { view: "", tool: "", register: "", record: "Record ", incident: "Incident ", service: "Service ", archive: "Archive ", schema: "Schema ", change: "Linked change " };
const pageSize = 12;
const itemKey = (item: Jump) => item.kind + "-" + item.id;

// Leave the title to the option. After typing or arrowing stops, give
// listeners a short second cue that distinguishes copies of the same work.
function ResultStatus({ query, item, feedback }: { query: string; item?: Jump; feedback: string }) {
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    const cue = item?.kind === "record" ? [item.fields?.location?.[0], item.hint].filter(Boolean).join(", ")
      : item?.kind === "incident" ? `Incident ${item.hint}` : "";
    const timer = window.setTimeout(() => {
      setAnnouncement(!query.trim() ? "" : cue ? `${cue}. ${feedback}.` : feedback);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [query, item, feedback]);
  return <span className="sr-only" role="status" aria-atomic="true">{announcement}</span>;
}

export function QuickOpen({ items, memory, onRemember, onChoose, onDismiss }: {
  items: Jump[]; memory: LastSearch | null; onRemember: (value: LastSearch | null) => void;
  onChoose: (item: Jump, finding: string | undefined, turn: boolean) => boolean; onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const leaving = useDialogLeaving();
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const resizing = useRef<Animation | null>(null);
  const beforeSearch = useRef<number | null>(null);
  const navigating = useRef(false);
  const selectExample = useRef(false);
  const listId = useId();
  const [previous] = useState(memory);
  const [query, setQuery] = useState(previous?.query ?? "");
  const empty = !query.trim();
  const example = useMemo(() => {
    const high = items.some(({ kind, fields }) => kind === "incident" && fields?.priority?.includes("high") &&
      fields.state?.some(state => ["open", "monitoring", "investigating"].includes(state)));
    if (high) return "open high priority incidents";
    if (items.some(({ fields }) => fields?.status?.includes("suppressed"))) return "suppressed records";
    if (items.some(({ kind }) => kind === "record")) return "type:record";
    return "subscriptions";
  }, [items]);
  const search = useMemo(() => prepareSearch(items), [items]);
  // Two successive searches can both have a single match in slot zero.
  // Keep the active descendant tied to the destination across filtering.
  const optionIds = useMemo(() => new Map(items.map((item, i) => [item, `${listId}-${i}`])), [items, listId]);
  const matches = useMemo<SearchHit[]>(() => empty
    ? items.filter(item => item.kind === "view").map(item => ({ item }))
    : search(query), [empty, items, query, search]);
  const [index, setIndex] = useState(() => Math.max(0, matches.findIndex(hit => itemKey(hit.item) === previous?.key)));
  const [preview, setPreview] = useState<number | null>(null);
  const active = Math.min(index, matches.length - 1);
  const start = Math.max(0, Math.floor(active / pageSize) * pageSize);
  const shown = matches.slice(start, start + pageSize);
  const selectedId = active < 0 ? undefined : optionIds.get(matches[active].item);
  const paged = matches.length > pageSize;
  const approximate = matches.some(hit => hit.approximate);

  useLayoutEffect(() => {
    if (leaving) return;
    const sheet = dialog.current!;
    sheet.showModal();
    field.current?.focus();
    if (previous) {
      field.current?.select();
      if (list.current) list.current.scrollTop = previous.top;
    }
    return () => sheet.close();
  }, [previous, leaving]);

  // Only the result area changes height. A second keystroke takes over
  // from the current frame, and keyboard navigation gets full height now.
  useLayoutEffect(() => {
    const node = list.current;
    const from = beforeSearch.current;
    beforeSearch.current = null;
    if (!node || from === null || leaving || !node.animate) return;
    const still = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
    if (still.matches) return;
    const to = node.getBoundingClientRect().height;
    if (Math.abs(to - from) < 1) return;
    const animation = node.animate([{ height: from + "px" }, { height: to + "px" }], {
      duration: 300, easing: getComputedStyle(node).getPropertyValue("--settle").trim(),
    });
    resizing.current = animation;
    const finish = () => animation.cancel();
    still.addEventListener("change", finish);
    return () => {
      still.removeEventListener("change", finish);
      animation.cancel();
      resizing.current = null;
    };
  }, [query, leaving]);

  useLayoutEffect(() => {
    if (selectedId && (navigating.current || previous)) {
      document.getElementById(selectedId)?.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }, [selectedId, previous]);

  useLayoutEffect(() => {
    // Select the inserted text after React has written the controlled input.
    if (selectExample.current) {
      selectExample.current = false;
      field.current?.focus();
      field.current?.select();
    }
  }, [query]);

  function dismiss() {
    dialog.current?.close();
    if (document.activeElement === document.body || dialog.current?.contains(document.activeElement)) {
      document.querySelector<HTMLButtonElement>(".jump-toggle")?.focus();
    }
    onDismiss();
  }
  const dialogEvents = useDialogDismiss(dismiss);

  function choose(item: Jump, finding?: string, turn = false) {
    // Drop native inertness before handing focus to the destination. Only an
    // accepted jump replaces the last search. Closing never persists typing.
    const top = list.current?.scrollTop ?? 0;
    dialog.current?.close();
    if (onChoose(item, finding, turn)) {
      onRemember(empty ? null : { query, key: itemKey(item), top });
    } else {
      dialog.current?.showModal();
      field.current?.focus();
      if (list.current) list.current.scrollTop = top;
    }
  }

  function refine(next: string) {
    beforeSearch.current = list.current?.getBoundingClientRect().height ?? null;
    navigating.current = false;
    setPreview(null);
    setQuery(next);
    setIndex(0);
    if (list.current) list.current.scrollTop = 0;
    if (!next) onRemember(null);
  }

  function moveTo(next: number) {
    resizing.current?.cancel();
    navigating.current = true;
    setPreview(null);
    field.current?.focus();
    setIndex(Math.min(matches.length - 1, Math.max(0, next)));
  }

  function move(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.altKey || event.shiftKey) return;
    if (event.metaKey || event.ctrlKey) {
      if (event.code === "KeyK") {
        event.preventDefault();
        event.currentTarget.select();
      }
      return;
    }
    setPreview(null);
    if (event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat && matches[active]) choose(matches[active].item, matches[active].finding);
      return;
    }
    if (!matches.length) return;
    const input = event.currentTarget;
    const next = event.key === "ArrowDown" ? active + 1 : event.key === "ArrowUp" ? active - 1
      : event.key === "PageDown" ? active + pageSize : event.key === "PageUp" ? active - pageSize
      : event.key === "Home" && (navigating.current || input.selectionEnd === 0) ? 0
      : event.key === "End" && (navigating.current || input.selectionStart === query.length) ? matches.length - 1 : null;
    if (next === null) { navigating.current = false; return; }
    event.preventDefault();
    moveTo(next);
  }

  const feedback = empty ? "Search this copy or open a view."
    : query.length > 512 ? "Shorten the search to 512 characters or fewer."
    : !matches.length && /^(isbn|issn|doi|oclc|acl[- ]?|bib[- ]?)[\s:\d-]/i.test(query.trim()) ? "No matching identifier in this copy. Check the number."
    : !matches.length ? "No matches in this copy. Try a shorter title or check the ID."
    : (paged ? `${start + 1}–${start + shown.length} of ` : "") + matches.length +
      (approximate ? (matches.length === 1 ? " close match" : " close matches") : matches.length === 1 ? " match" : " matches");
  return <dialog className="quick-open" aria-label="Find" ref={dialog} {...dialogEvents}>
    <div className="quick-field">
      <div className="quick-prompt">
        <input ref={field} role="combobox" aria-label="Find" aria-controls={listId} aria-expanded="true"
          aria-describedby={`${listId}-help`}
          aria-autocomplete="list" aria-activedescendant={selectedId} placeholder="Title, author, ISBN, ID or task"
          autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="go"
          value={query} onChange={event => refine(event.target.value)}
          onPointerDown={() => { navigating.current = false; setPreview(null); }} onKeyDown={move} />
        {query && <button type="button" className="clear-search" aria-label="Clear search"
          onMouseDown={event => event.preventDefault()} onClick={() => { refine(""); field.current?.focus(); }}>×</button>}
      </div>
      <button type="button" className="chain-action" onClick={dismiss}>Cancel</button>
    </div>
    <div id={listId} ref={list} className="quick-list" role="listbox" aria-label="Destinations"
      onPointerLeave={() => setPreview(null)} onScroll={() => setPreview(null)}>
      {shown.map(({ item, reason, finding }, offset) => {
        const i = start + offset;
        const detail = [item.context, reason && reason !== item.context ? reason : ""].filter(Boolean).join(" · ");
        return <div key={itemKey(item)} role="option" id={optionIds.get(item)} aria-selected={active === i}
          aria-label={[item.label, detail, prefix[item.kind] + item.hint].filter(Boolean).join(" ")}
          aria-posinset={i + 1} aria-setsize={matches.length} data-preview={preview === i || undefined}
          onMouseDown={event => event.preventDefault()}
          onPointerMove={event => {
            if (event.pointerType === "mouse" && (event.movementX || event.movementY)) setPreview(i);
          }}
          onClick={event => choose(item, finding, event.detail > 0)}>
          <span><bdi><MatchText value={item.label} query={query} /></bdi>
            {detail && <>{" "}<span className="match-context" dir="auto"><MatchText value={detail} query={query} /></span></>}</span>{" "}
          <small>{prefix[item.kind]}<bdi><MatchText value={item.hint} query={query} /></bdi></small>
        </div>;
      })}
    </div>
    <div className="quick-foot">
      <span>{feedback}</span>
      {empty && <button type="button" className="quick-example chain-action" onClick={() => {
        selectExample.current = true;
        refine(example);
      }}>Try “{example}”</button>}
      {paged && <div className="quick-pages">
        <button type="button" disabled={!start} onClick={() => moveTo(start - pageSize)}>Previous</button>
        <button type="button" disabled={start + pageSize >= matches.length} onClick={() => moveTo(start + pageSize)}>Next</button>
      </div>}
    </div>
    <span id={`${listId}-help`} hidden>Up and Down arrows choose a result. Return opens it. Escape closes Find.</span>
    {!leaving && <ResultStatus query={query} item={matches[active]?.item} feedback={feedback} />}
  </dialog>;
}
