import { useId, useRef, type KeyboardEvent } from "react";
import { plainKey } from "./keyboard";
import { matchParts } from "./workspace-search";


export function MatchText({ value, query }: { value: string; query: string }) {
  if (!query.trim()) return value;
  return matchParts(value, query).map(({ text, match }, i) => match ? <mark key={i}>{text}</mark> : text);
}

// Return can enter a result list, but typing in a filter must never submit a
// surrounding record or link form. Escape clears the innermost control first.
export function filterKey(event: KeyboardEvent<HTMLInputElement>, clear: () => void, list?: HTMLElement | null) {
  if (!plainKey(event) || event.defaultPrevented) return;
  const key = event.key;
  if (key === "Escape" && event.currentTarget.value) {
    event.preventDefault();
    event.stopPropagation();
    clear();
  } else if (key === "Enter" || (list && (key === "ArrowDown" || key === "ArrowUp"))) {
    event.preventDefault();
    event.stopPropagation();
    if (!list || event.repeat) return;
    const rows = list.querySelectorAll<HTMLButtonElement>(".record-row");
    const row = rows[key === "ArrowUp" ? rows.length - 1 : 0];
    if (!row) return;
    if (key === "Enter") row.click();
    else row.focus();
  }
}

export function ListSearch({ label, placeholder, value, onValue, maxLength, disabled, onEnterList }: {
  label: string; placeholder: string; value: string; onValue: (next: string) => void;
  maxLength?: number; disabled?: boolean; onEnterList?: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const help = useId();
  function clear() {
    onValue("");
    field.current?.focus();
  }
  return <div className="list-search">
    <input ref={field} type="search" aria-label={label} aria-describedby={help}
      autoComplete="off" spellCheck={false} autoCapitalize="off" enterKeyHint="go"
      disabled={disabled} maxLength={maxLength}
      value={value} placeholder={placeholder} onChange={event => onValue(event.target.value)}
      onKeyDown={event => {
        if (onEnterList && plainKey(event) && !event.defaultPrevented && ["Enter", "ArrowDown"].includes(event.key)) {
          event.preventDefault();
          if (!event.repeat) onEnterList();
          return;
        }
        filterKey(event, clear, event.currentTarget.closest(".record-browser")?.querySelector(".record-list"));
      }} />
    {value && <button type="button" className="clear-search" aria-label="Clear search" disabled={disabled}
      onMouseDown={event => event.preventDefault()} onClick={clear}>×</button>}
    <span id={help} hidden>{onEnterList ? "Down or Return enters the list." : "Down enters the list. Return opens the first match."} Escape clears the search.</span>
  </div>;
}
