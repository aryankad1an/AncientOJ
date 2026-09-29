/**
 * A grid of on/off chips: several things chosen out of a short list. The body
 * of both the tag filter and the chip picker. Each chip says it is pressed,
 * so the choice is never colour alone.
 */
export function ChipGrid({
  options,
  selected,
  onToggle,
}: {
  options: readonly string[];
  selected: readonly string[];
  onToggle: (value: string) => void;
}) {
  return (
    <div className="pop__tags">
      {options.map((o) => {
        const on = selected.includes(o);
        return (
          <button
            key={o}
            type="button"
            className="chip chip--sm mono"
            data-on={on}
            aria-pressed={on}
            onClick={() => onToggle(o)}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}
