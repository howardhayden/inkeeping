import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";

// Closing ends the modal session immediately. Its last rendered contents may
// finish fading but must no longer own drafts, accessible controls or focus.
const Leaving = createContext(false);
export const useDialogLeaving = () => useContext(Leaving);

export function DialogPresence({ children }: { children: ReactNode }) {
  const slot = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState({ content: children, leaving: false, session: 0 });
  if (children && (frame.leaving || children !== frame.content)) {
    // Reopening during exit must start a fresh session (including form state).
    setFrame({ content: children, leaving: false, session: frame.session + Number(frame.leaving) });
  } else if (!children && frame.content && !frame.leaving) {
    setFrame({ ...frame, leaving: true });
  }

  useLayoutEffect(() => {
    if (!frame.leaving) return;
    const sheet = slot.current?.querySelector("dialog");
    // getAnimations flushes the new style. No transition means immediate
    // removal, including reduced motion, forced colors and a very fast Escape.
    const exiting = sheet?.getAnimations().filter(animation =>
      "transitionProperty" in animation && animation.transitionProperty === "opacity");
    let active = true;
    void Promise.allSettled(exiting?.map(animation => animation.finished) ?? []).then(() => {
      if (active) setFrame({ ...frame, content: null, leaving: false });
    });
    return () => { active = false; };
  }, [frame]);

  if (!frame.content) return null;
  return <div className="dialog-slot" inert={frame.leaving} aria-hidden={frame.leaving || undefined} ref={slot}>
    <Leaving.Provider key={frame.session} value={frame.leaving}>{frame.content}</Leaving.Provider>
  </div>;
}
