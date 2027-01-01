import {
  useEffect, useRef, type ComponentPropsWithoutRef, type FocusEvent, type KeyboardEvent, type SyntheticEvent,
} from "react";
import { apple } from "./keyboard";

type Field = HTMLInputElement | HTMLTextAreaElement;
type InterruptedEdit = Pick<Field, "value" | "selectionStart" | "selectionEnd" | "selectionDirection" | "scrollTop" | "scrollLeft">;
type Value = { value: string; onValue: (value: string) => void };
type Props<T extends "input" | "textarea"> = Omit<ComponentPropsWithoutRef<T>, "value" | "onChange"> & Value;

// One native control owns the value, selection, validation, undo and focus.
// Its inert twin measures the line(s) and the terminal cell. It has no name,
// form participation, tab stop, or input handlers.
function useValue(value: string, onValue: Value["onValue"]) {
  const start = useRef(value);
  const interrupted = useRef<InterruptedEdit | null>(null);
  const composing = useRef(false);
  const observer = useRef<ResizeObserver | null>(null);
  const receipt = useRef<number | undefined>(undefined);
  useEffect(() => () => {
    observer.current?.disconnect();
    window.clearTimeout(receipt.current);
  }, []);

  function clearReceipt(field: Field) {
    field.parentElement?.removeAttribute("data-edit");
    const feedback = document.getElementById("field-feedback");
    // Make a second Return or Escape a fresh announcement, even in the
    // same field. Do not describe a previous edit while typing another.
    if (feedback?.textContent) feedback.textContent = "";
  }

  function acknowledge(field: Field, action: "kept" | "restored") {
    const shell = field.parentElement;
    if (!shell) return;
    window.clearTimeout(receipt.current);
    shell.dataset.edit = action;
    if (field.form?.hasAttribute("data-commit")) {
      const feedback = document.getElementById("field-feedback");
      if (feedback) feedback.textContent = action === "kept" ? "Value kept in this draft." : "Previous value restored.";
    }
    receipt.current = window.setTimeout(() => shell.removeAttribute("data-edit"), 720);
  }

  function position(field: Field) {
    const shell = field.parentElement;
    if (!shell) return;
    const end = field.value.length;
    const atEnd = field === document.activeElement && !field.readOnly && !composing.current
      && field.selectionStart === end && field.selectionEnd === end
      && !field.scrollLeft && !field.scrollTop && field.scrollWidth <= field.clientWidth
      && field.scrollHeight <= field.clientHeight + 1 && !/[\u0590-\u08ff]/u.test(field.value)
      && (end > 0 || !field.placeholder) && getComputedStyle(field).direction !== "rtl";
    shell.toggleAttribute("data-end", atEnd);
  }

  function key(event: KeyboardEvent<Field>) {
    if (event.nativeEvent.isComposing || composing.current || event.defaultPrevented ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const field = event.currentTarget;
    if (field.readOnly) return;
    if (event.key === "Escape") {
      // An untouched Escape belongs to the surrounding sheet or editor.
      if (field.value === start.current && !field.validity.badInput) return;
      event.preventDefault();
      event.stopPropagation();
      // An incomplete native date or number can report the same empty value
      // as the original, so React alone may leave the partial entry visible.
      if (field.validity.badInput) field.value = start.current;
      onValue(start.current);
      acknowledge(field, "restored");
      requestAnimationFrame(() => {
        if (document.activeElement === field) position(field);
      });
    } else if (event.key === "Enter" && field instanceof HTMLInputElement) {
      event.preventDefault();
      // Keep focus in the form for Tab, a further edit or Command-Return.
      if (!event.repeat && field.validity.valid && field.value !== start.current) {
        start.current = field.value;
        acknowledge(field, "kept");
      }
    }
  }

  return {
    onChange: (event: SyntheticEvent<Field>) => {
      clearReceipt(event.currentTarget);
      onValue(event.currentTarget.value);
      position(event.currentTarget);
    },
    onFocus: (event: FocusEvent<Field>) => {
      const field = event.currentTarget;
      // Find can close and reopen while a discard prompt is declined.
      // Returning from a sheet must not silently commit the current line.
      const saved = interrupted.current;
      interrupted.current = null;
      if (saved && field.value === saved.value &&
          (!event.relatedTarget || (event.relatedTarget instanceof Element && event.relatedTarget.closest("dialog")))) {
        if (saved.selectionStart !== null && saved.selectionEnd !== null) {
          field.setSelectionRange(saved.selectionStart, saved.selectionEnd, saved.selectionDirection ?? "none");
          field.scrollTop = saved.scrollTop;
          field.scrollLeft = saved.scrollLeft;
        }
      } else start.current = value;
      position(field);
      // Narrowing the reader can push the cell past the visible text.
      observer.current?.disconnect();
      observer.current = new ResizeObserver(() => position(field));
      observer.current.observe(field);
    },
    onKeyDown: key,
    onSelect: (event: SyntheticEvent<Field>) => position(event.currentTarget),
    onScroll: (event: SyntheticEvent<Field>) => position(event.currentTarget),
    onCompositionStart: (event: SyntheticEvent<Field>) => { composing.current = true; position(event.currentTarget); },
    onCompositionEnd: (event: SyntheticEvent<Field>) => { composing.current = false; position(event.currentTarget); },
    onBlur: (event: FocusEvent<Field>) => {
      const field = event.currentTarget;
      const sheet = event.relatedTarget instanceof Element ? event.relatedTarget.closest("dialog[open]") : document.querySelector("dialog[open]");
      if (sheet && !sheet.contains(field)) {
        const { value, selectionStart, selectionEnd, selectionDirection, scrollTop, scrollLeft } = field;
        interrupted.current = { value, selectionStart, selectionEnd, selectionDirection, scrollTop, scrollLeft };
      }
      composing.current = false;
      observer.current?.disconnect();
      field.parentElement?.removeAttribute("data-end");
      clearReceipt(field);
    },
  };
}

function localDate(value: string, type: string | undefined) {
  if (!value || (type !== "datetime-local" && type !== "date")) return value;
  const date = new Date(type === "date" ? value + "T00:00:00" : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: type === "date" ? undefined : "short" });
}

function Readout({ value, hint, required }: { value: string; hint?: string; required?: boolean }) {
  return <span aria-hidden="true" className="value-line" data-content={value}
    data-prompt={hint || (required ? "Add…" : "—")} />;
}

// Safari can enter the month stepper with a native focus event but no
// bubbling focusin. Supply context once, leaving segment changes to the OS.
function dateContext(field: HTMLInputElement | null) {
  if (!field) return;
  function announce() {
    const feedback = document.getElementById("field-feedback");
    const label = field?.getAttribute("aria-label");
    if (field && feedback && label) {
      feedback.textContent = label + ". " + (localDate(field.value, field.type) || "No date set.");
    }
  }
  field.addEventListener("focus", announce);
  return () => field.removeEventListener("focus", announce);
}

export function InlineInput({ value, onValue, ...props }: Props<"input">) {
  const edit = useValue(value, onValue);
  const date = props.type === "date" || props.type === "datetime-local";
  return <span className="inline-value">
    <Readout value={localDate(value, props.type)} hint={props.placeholder} required={props.required} />
    <input {...props} ref={date ? dateContext : undefined} value={value} {...edit} />
  </span>;
}

export function InlineText({ value, onValue, ...props }: Props<"textarea">) {
  const edit = useValue(value, onValue);
  return <span className="inline-value multiline">
    <Readout value={value} hint={props.placeholder} required={props.required} />
    <textarea {...props} value={value} {...edit} />
  </span>;
}

// A single branch moves between mouse previews and the last keyboard field.
// Switching back to the keyboard never moves the actual pointer or focus.
export function useValueTrace() {
  const current = useRef<HTMLElement | null>(null);
  function line(target: EventTarget | null) {
    const row = target instanceof Element ? target.closest<HTMLElement>(".property-row, .inline-title, .inline-entry") : null;
    if (row === current.current) return;
    current.current?.removeAttribute("data-trace");
    current.current = row;
    row?.setAttribute("data-trace", "");
  }
  return {
    onFocusCapture(event: React.FocusEvent) { line(event.target); },
    onBlurCapture(event: React.FocusEvent) { line(event.relatedTarget); },
    onPointerMoveCapture(event: React.PointerEvent) {
      if (event.pointerType === "mouse") {
        const target = event.target as Element;
        if (target instanceof HTMLOptionElement) target.closest("select")?.removeAttribute("data-navigating");
        const row = target.closest(".property-row, .inline-title, .inline-entry");
        line(row || document.activeElement);
      }
    },
    onPointerDownCapture(event: React.PointerEvent) {
      if (event.target instanceof HTMLSelectElement) event.target.removeAttribute("data-navigating");
    },
    onPointerLeave() { line(document.activeElement); },
    onKeyDownCapture(event: React.KeyboardEvent) {
      line(event.target);
      // A collapsing WebKit disclosure can still receive Tab while fading.
      // Settle it before the browser looks for the next focusable control.
      if (event.key === "Tab") {
        const shell = event.currentTarget;
        shell.setAttribute("data-advance", "");
        requestAnimationFrame(() => shell.removeAttribute("data-advance"));
      }
      // Native customizable pickers bubble option keys into the form. Let
      // the picker handle selection and dismissal before the editor does.
      const picker = event.target instanceof Element ? event.target.closest("select") : null;
      if (picker && (event.target instanceof HTMLOptionElement || (CSS.supports("selector(:open)") && picker.matches(":open")))) {
        // Opening a sheet over a native picker can strand focus on a hidden
        // option. Keep workspace commands local until the picker is closed.
        if (apple && event.ctrlKey && event.altKey) return;
        if (!event.shiftKey && !event.nativeEvent.isComposing && (event.metaKey || event.ctrlKey) &&
            (event.code === "KeyS" || (!event.altKey && event.code === "KeyK"))) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        // Escape mid-reveal should reverse from this frame. Only unclip
        // for actual option movement or native typeahead.
        if (event.key === "Escape" || event.key === "Enter") event.stopPropagation();
        else if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing &&
          ((event.key.length === 1 && event.key !== " ") || /^(Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown)$/.test(event.key))) {
          picker.setAttribute("data-navigating", "");
        }
      } else {
        // A keyboard reopen has no pointerdown to clear the last option move.
        picker?.removeAttribute("data-navigating");
      }
    },
    onInputCapture(event: React.FormEvent) { line(event.target); },
  };
}
