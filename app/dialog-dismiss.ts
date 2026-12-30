import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type SyntheticEvent } from "react";
import { plainKey } from "./keyboard";

// A native backdrop reports the dialog itself as the event target. Padding,
// a scrollbar and the common ancestor of a drag can report the same target.
function onBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
  return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
}

export function useDialogDismiss(dismiss: () => void, busy = false) {
  const press = useRef<{ id: number; released: boolean } | null>(null);
  return {
    closedby: busy ? "none" as const : undefined,
    onPointerDownCapture(event: PointerEvent<HTMLDialogElement>) {
      press.current = !busy && event.isPrimary && event.button === 0 && onBackdrop(event)
        ? { id: event.pointerId, released: false } : null;
    },
    onPointerCancelCapture() {
      press.current = null;
    },
    onPointerUpCapture(event: PointerEvent<HTMLDialogElement>) {
      if (!busy && press.current?.id === event.pointerId && onBackdrop(event)) press.current.released = true;
      else press.current = null;
    },
    onMouseDown(event: MouseEvent<HTMLDialogElement>) {
      // A declined discard prompt should return to the same value and caret.
      if (event.button === 0 && event.target === event.currentTarget) event.preventDefault();
    },
    onClick(event: MouseEvent<HTMLDialogElement>) {
      // Let the browser finish the click before releasing native inertness.
      const outside = press.current?.released && event.detail > 0 && onBackdrop(event);
      press.current = null;
      if (!busy && outside) dismiss();
    },
    onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
      // A second native cancel can be noncancelable even when the first
      // discard was declined. Handle Escape after the editor or picker.
      if (event.key !== "Escape" || event.nativeEvent.isComposing || event.defaultPrevented) return;
      const intentional = !event.repeat && plainKey(event);
      event.preventDefault();
      press.current = null;
      if (!busy && intentional) dismiss();
    },
    onCancel(event: SyntheticEvent<HTMLDialogElement>) {
      event.preventDefault();
      press.current = null;
      if (!busy) dismiss();
    },
  };
}
