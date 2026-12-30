import type { KeyboardEvent } from "react";

export const apple = /Mac|iPhone|iPad/.test(navigator.platform);

// Leave modified arrows to the OS, text controls and assistive technology.
export function plainKey(event: KeyboardEvent<HTMLElement>) {
  return !(event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.nativeEvent.isComposing);
}

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

export function correctionField(form: HTMLFormElement) {
  return form.querySelector<Field>('input:invalid, select:invalid, textarea:invalid, [aria-invalid="true"]:enabled');
}

export function revealControl(control: HTMLElement) {
  for (let section = control.closest("details"); section; section = section.parentElement?.closest("details") ?? null) {
    section.open = true;
  }
  control.focus();
}

// An unfinished workspace name or import decision is deliberately outside
// the apply shortcut. Return to the field without choosing an action for it.
export function draftDestination(): HTMLElement | null {
  const active = document.activeElement;
  const source = active?.closest<HTMLElement>("[data-unsaved], form[data-commit]")
    ?? document.querySelector<HTMLElement>("#main [data-unsaved], #main form[data-commit]");
  if (!source) return null;
  if (!(source instanceof HTMLFormElement)) return source;
  const issue = correctionField(source);
  if (issue) return issue;
  if (source.hasAttribute("data-unsaved")) {
    return active instanceof HTMLElement && active.matches("input, textarea, select") && source.contains(active)
      ? active : source.querySelector("input:enabled, select:enabled, textarea:enabled");
  }
  return source.querySelector<HTMLButtonElement>('button[type="submit"]:enabled')
    ?? source.querySelector("input:enabled, select:enabled, textarea:enabled");
}
