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

// Linked destinations, list previews and inline panels must be usable at
// once. Clear only the changed surface, never the list or the focused field.
export function useReadingChange(value: string, selector: string, active = true) {
  const previous = useRef(value);
  useLayoutEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    if (!active) return;
    const node = document.querySelector<HTMLElement>(selector);
    if (!node || !node.animate || node.closest("[inert]") ||
        node.querySelector(":focus:is(input,textarea,select)")) return;
    const duration = frostTime();
    if (!duration) return;
    const effect = node.animate([{ filter: "var(--frost)" }, { filter: "none" }], { duration, easing: "ease" });
    const clear = () => effect.cancel();
    const release = () => {
      still.removeEventListener("change", clear);
      node.removeEventListener("pointerdown", clear, true);
      node.removeEventListener("keydown", clear, true);
      node.removeEventListener("focusin", clear);
    };
    still.addEventListener("change", clear);
    node.addEventListener("pointerdown", clear, true);
    node.addEventListener("keydown", clear, true);
    node.addEventListener("focusin", clear);
    effect.onfinish = effect.oncancel = release;
    return () => { release(); clear(); };
  }, [value, selector, active]);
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
