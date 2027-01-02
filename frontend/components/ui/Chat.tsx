"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { When } from "./When";

/** How far under the window's foot the end may be and still count as in view. */
const NEAR = 80;

/**
 * A conversation's lines, oldest first. It opens on its newest line, and goes
 * on to a newer one where it is the reader's own or the end was in view:
 * somebody reading further up is left there.
 */
export function ChatLog({ children, newest, mine, end }: {
  children: ReactNode;
  /** the newest line's id */
  newest: string;
  /** the reader wrote it */
  mine: boolean;
  /** stands right under the last line */
  end: RefObject<HTMLLIElement | null>;
}) {
  const atEnd = useRef(true);
  useEffect(() => {
    const look = () => {
      if (end.current) atEnd.current = end.current.getBoundingClientRect().top <= window.innerHeight + NEAR;
    };
    window.addEventListener("scroll", look, { passive: true });
    window.addEventListener("resize", look);
    return () => {
      window.removeEventListener("scroll", look);
      window.removeEventListener("resize", look);
    };
  }, [end]);
  useEffect(() => {
    if (mine || atEnd.current) end.current?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- whose line it is comes with the line
  }, [newest]);
  return (
    <ol className="chat">
      {children}
      <li ref={end} aria-hidden />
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
