"use client";

import { Popover, spot } from "../ui";

export type Section = {
  id: string;
  label: string;
  /** what is in it, in a few words */
  gist: string;
  /** what the last check made of it: "ready", "needs work" and so on; nothing while that is not known */
  state?: string;
  sign?: { is: string; ready?: boolean; optional?: boolean };
};

/** How a section stands, as one mark. */
export function SectionMark({ sign }: { sign: Section["sign"] }) {
  return (
    <span className="rail__mark" aria-hidden data-ready={sign?.ready || undefined} data-optional={sign?.optional || undefined}>
      {sign?.is ?? "·"}
    </span>
  );
}

/**
 * On a phone, the sections of a project behind the name of the one that is
 * open, which is the page's title too: a strip of them all had no room, and
 * scrolled away what it was there to show.
 */
export function SectionPicker({ sections, at, caption, onPick }: {
  sections: Section[];
  /** the open one */
  at: string;
  /** how the project stands as a whole */
  caption: string;
  onPick: (id: string) => void;
}) {
  return (
    <nav className="secs" aria-label="Project sections">
      <Popover
        trigger={({ open, toggle }) => (
          <button type="button" className="secs__now" aria-expanded={open} onClick={toggle} {...spot(!open && "sections")}>
            <span className="secs__title">{sections.find((s) => s.id === at)?.label}</span>
            <span className="menu__caret secs__caret" data-open={open || undefined} aria-hidden>▾</span>
            <span className="mono secs__cap">{caption}</span>
          </button>
        )}
      >
        {(close) => sections.map((s) => (
          <button
            key={s.id}
            type="button"
            className="secs__row"
            aria-current={s.id === at ? "page" : undefined}
            aria-label={[s.label, s.gist, s.state].filter(Boolean).join(", ")}
            onClick={() => {
              close();
              if (s.id !== at) onPick(s.id);
            }}
          >
            <span className="mono secs__name">{s.label}</span>
            <span className="secs__gist">{s.gist}</span>
            {s.sign && <SectionMark sign={s.sign} />}
          </button>
        ))}
      </Popover>
    </nav>
  );
}
