"use client";

import { useEffect, useState } from "react";
import { Disclosure, FeedRowExpandable, RichLine } from "../ui";
import { Example } from "./Example";
import type { Ready, ReadyKind } from "@/lib/labs";
import { spans } from "@/lib/markdown";

/** So few found that they are what was asked for, and open by themselves. */
const FEW = 2;

/**
 * The ready-made programs of a kind, under their headings: a line each, which
 * opens on the code and what comes of it. The address can name one, to open it.
 */
export function Library({ kind, list, found, lang }: {
  kind: ReadyKind;
  /** the ones to show */
  list: Ready[];
  /** they are the answer to a question */
  found: boolean;
  lang: string;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const named = () => {
      const id = location.hash.slice(1);
      if (!id) return;
      setOpen((was) => new Set(was).add(id));
      document.getElementById(id)?.scrollIntoView?.();
    };
    named();
    window.addEventListener("hashchange", named);
    return () => window.removeEventListener("hashchange", named);
  }, []);

  const few = found && list.length <= FEW;
  const isOpen = (id: string) => (few ? !shut.has(id) : open.has(id));
  const flip = (id: string) => {
    const next = new Set(few ? shut : open);
    if (!next.delete(id)) next.add(id);
    (few ? setShut : setOpen)(next);
  };

  return [...new Set(list.map((r) => r.group))].map((group) => (
    <section key={group} className="guide__lib" aria-label={group}>
      <h3 className="mono dim">{group}</h3>
      {list.filter((r) => r.group === group).map((r) => (
        <FeedRowExpandable
          key={r.id}
          id={r.id}
          lead={<span className="guide__caret" aria-hidden>▾</span>}
          title={r.title}
          body={<RichLine spans={spans(r.line)} />}
          open={isOpen(r.id)}
          onToggle={() => flip(r.id)}
        >
          <Disclosure open={isOpen(r.id)}>
            <Example kind={kind} ready={r} lang={lang} />
          </Disclosure>
        </FeedRowExpandable>
      ))}
    </section>
  ));
}
