import { useLayoutEffect, useRef } from "react";

// Keep the timing in CSS so the reading surface, menus and sheets agree.
// Browsers without a transparency preference still get the normal transition.
const still = matchMedia("(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active), print");

export function frostTime() {
  return duration("--frost-time");
}

function duration(variable: string) {
  if (still.matches) return 0;
  // The production minifier can serialize 500ms as .5s.
  const time = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  return (parseFloat(time) || 0) * (time.endsWith("ms") ? 1 : 1000);
}

// Only the reader waits for the paper to frost. History and the sidebar
// already reflect the destination. Another selection shares this deadline.
export function usePageTurn(turning: boolean, arrive: () => void) {
  useLayoutEffect(() => {
    if (!turning) return;
    const timer = window.setTimeout(arrive, frostTime());
    const interrupt = (event: Event) => {
      if (event.type === "pointerdown" && event.target instanceof Element &&
          event.target.closest(".primary-nav, .travel")) return;
      arrive();
    };
    still.addEventListener("change", arrive);
    document.addEventListener("keydown", interrupt, true);
    document.addEventListener("pointerdown", interrupt, true);
    return () => {
      window.clearTimeout(timer);
      still.removeEventListener("change", arrive);
      document.removeEventListener("keydown", interrupt, true);
      document.removeEventListener("pointerdown", interrupt, true);
    };
  }, [turning, arrive]);
}

// A new selection supersedes its predecessor, including when the compact
// reader switches between its list and its inspector without a React render.
const reveals = new WeakMap<HTMLElement, () => void>();
function reveal(node: HTMLElement | null, landing?: string) {
  if (!node) return;
  reveals.get(node)?.();
  const duration = frostTime();
  if (!duration || !node.animate || node.closest("[inert]") || !node.getClientRects().length ||
      node.querySelector(":focus:is(input,textarea,select)")) return;
  const effect = node.animate([{ filter: "var(--frost)" }, { filter: "none" }], { duration, easing: "ease" });
  const clear = () => {
    release();
    effect.cancel();
  };
  function onFocus(event: FocusEvent) {
    // A pane may focus its own heading or return row as it opens. Only
    // a subsequent interaction should interrupt that handoff.
    if (landing && event.target instanceof Element && event.target.matches(landing)) return;
    clear();
  }
  const release = () => {
    if (reveals.get(node) !== clear) return;
    reveals.delete(node);
    still.removeEventListener("change", clear);
    node.removeEventListener("pointerdown", clear, true);
    node.removeEventListener("keydown", clear, true);
    node.removeEventListener("focusin", onFocus);
  };
  reveals.set(node, clear);
  still.addEventListener("change", clear);
  node.addEventListener("pointerdown", clear, true);
  node.addEventListener("keydown", clear, true);
  node.addEventListener("focusin", onFocus);
  effect.onfinish = effect.oncancel = release;
  return clear;
}

export function useReadingChange(value: string, selector: string, active = true, landing?: string) {
  const previous = useRef(value);
  useLayoutEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    if (active) return reveal(document.querySelector<HTMLElement>(selector), landing);
  }, [value, selector, active, landing]);
}

export function showInspector(split: HTMLElement | null | undefined, reading: boolean) {
  if (!split || split.hasAttribute("data-reading") === reading) return;
  if (reading) split.dataset.reading = "true";
  else delete split.dataset.reading;
  if (!matchMedia("(max-width: 920px)").matches) return;
  // Do not stack a second layer of fog on a page that is already turning.
  const main = split.closest<HTMLElement>("#main");
  const page = split.closest<HTMLElement>("#main > section");
  if (page && reveals.has(page)) return;
  if (main?.getAnimations().some(a =>
    "transitionProperty" in a && a.transitionProperty === "filter")) return;
  reveal(split, reading ? ".inspector h2, .finding-item" : ".record-row.selected");
}

// Changing a filter may take a short, centered list past the bottom of
// the window. Move from its current position without scaling the text.
export function useQueuePosition(state: object) {
  const panel = useRef<HTMLElement>(null);
  const lastTop = useRef<number | undefined>(undefined);
  function rememberPosition() {
    lastTop.current = panel.current?.getBoundingClientRect().top;
  }
  useLayoutEffect(() => {
    const previous = lastTop.current;
    lastTop.current = undefined;
    const node = panel.current;
    if (previous === undefined || !node?.animate) return;
    const offset = previous - node.getBoundingClientRect().top;
    const ms = duration("--disclosure-time");
    if (Math.abs(offset) < 1 || !ms) return;
    const effect = node.animate([{ transform: `translateY(${offset}px)` }, { transform: "none" }],
      { duration: ms, easing: getComputedStyle(node).getPropertyValue("--settle").trim() });
    const stop = () => effect.cancel();
    still.addEventListener("change", stop);
    node.addEventListener("focusin", stop);
    return () => {
      still.removeEventListener("change", stop);
      node.removeEventListener("focusin", stop);
      stop();
    };
  }, [state]);
  return { panel, rememberPosition };
}
