import { STAGES, type Diagnostics, type Stage } from "./system-chain.ts";

// The line follows the stage buttons, including the space between pairs.
// A double stroke interrupts it at a blocker. The labels carry the same state.
export function Route({ data, active, selected }: {
  data: Diagnostics; active: boolean; selected: Stage | null;
}) {
  const start = selected ? STAGES.indexOf(selected) : -1;
  return <svg className="route" viewBox="0 0 32 360" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    {STAGES.map((stage, i) => {
      const health = data[stage].health;
      const blocked = health === "blocked";
      const traced = start >= 0 && i >= start;
      const y = 36 + 120 * Math.floor(i / 2) + 48 * (i % 2);
      const bend = i % 2 ? 29 : 7;
      const next = y + (i % 2 ? 72 : 48);
      const path = `M16 ${y + 5} C16 ${y + 16} ${bend} ${next - 16} 16 ${next - 5}`;
      return <g key={stage} className={traced ? "traced" : undefined}>
        <path className={`route-mark ${health}`} d={blocked
          ? `M10 ${y}l12 -4 M10 ${y+5}l12 -4`
          : `M10 ${y}h12`} />
        {i + 1 < STAGES.length && <g className={`flow-edge${blocked ? " broken" : ""}`}>
          <path className="edge-line" d={path} />
          {active && !blocked && <path className="edge-pulse" d={path} pathLength="100"/>}
        </g>}
      </g>;
    })}
  </svg>;
}
