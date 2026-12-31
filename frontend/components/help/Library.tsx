"use client";

import { useState } from "react";
import { Disclosure, FeedRowExpandable, RichLine } from "../ui";
import { Example } from "./Example";
import type { Ready } from "@/lib/labs";
import { spans } from "@/lib/markdown";

/** So few found that they are what was asked for, and open by themselves. */
const FEW = 2;

/**
 * The default templates of a kind, under their headings: a line each, which
 * opens on the code and what comes of it. The address can name one, to open it.
 */
export function Library({ list, found, lang, named }: {
  /** the ones to show */
  list: Ready[];
  /** they are the answer to a question */
  found: boolean;
  lang: string;
  /** the part of the page a link leads to, which may be one of these */
  named: { id: string } | null;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set(named && [named.id]));
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const [was, setWas] = useState(named);
  if (was !== named) {
    setWas(named);
    if (named) setOpen(new Set(open).add(named.id));
  }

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
            <Example ready={r} lang={lang} />
          </Disclosure>
        </FeedRowExpandable>
      ))}
    </section>
  ));
}
