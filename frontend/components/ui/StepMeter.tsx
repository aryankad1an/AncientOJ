/** A short, countable set of steps. The label gives the unit to assistive technology. */
export function StepMeter({ value, total, label }: { value: number; total: number; label: string }) {
  if (total < 1) return null;
  return (
    <span
      className="stepmeter"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={value}
    >
      {Array.from({ length: total }, (_, i) => (
        <span key={i} data-filled={i < value || undefined} />
      ))}
    </span>
  );
}
