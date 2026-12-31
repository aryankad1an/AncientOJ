import type { ReactNode } from "react";

export type Choice<T extends string> = {
  value: T;
  label: string;
  /** what choosing it does */
  desc: string;
  /** drawn on a 24px grid */
  icon: ReactNode;
};

/** A few ways to begin, side by side and large, where nothing else is asked. */
export function Choices<T extends string>({ label, options, onChoose }: {
  /** what is being chosen, said above them */
  label: string;
  options: readonly Choice<T>[];
  onChoose: (value: T) => void;
}) {
  return (
    <div className="choices" role="group" aria-label={label}>
      <p className="choices__say mono" aria-hidden>{label}</p>
      {options.map((o) => (
        <button key={o.value} type="button" className="choice" onClick={() => onChoose(o.value)}>
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.4"
            strokeLinejoin="round" aria-hidden>
            {o.icon}
          </svg>
          <span className="mono">{o.label}</span>
          <span className="choice__desc">{o.desc}</span>
        </button>
      ))}
    </div>
  );
}
