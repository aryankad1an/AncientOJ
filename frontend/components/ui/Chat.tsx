"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { When } from "./When";

/**
 * A conversation's lines, oldest first. It keeps its newest line in view as
 * lines are added.
 */
export function ChatLog({ children, count }: { children: ReactNode; count: number }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [count]);
  return (
    <ol className="chat">
      {children}
      <li ref={end} aria-hidden className="chat__end" />
    </ol>
  );
}

/** One line, on its writer's side: yours to the right, theirs to the left. It rises in. */
export function ChatLine({ mine, date, children }: { mine: boolean; date: string; children: ReactNode }) {
  return (
    <li className="chat__line" data-mine={mine}>
      <div className="chat__body">{children}</div>
      <span className="mono dim chat__when">
        <When iso={date} />
      </span>
    </li>
  );
}
