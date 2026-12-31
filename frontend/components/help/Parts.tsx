"use client";

import type { ReactNode } from "react";
import { useReading } from "@/lib/reading";

/** The parts of a help page, named down the side where there is room, with the one being read marked. */
export function Parts({ of: parts, children }: { of: { id: string; title: string }[]; children: ReactNode }) {
  const reading = useReading(parts.map((p) => p.id));
  return (
    <div className="guide">
      <nav className="guide__nav mono" aria-label="On this page">
        {parts.map((p) => (
          <a key={p.id} href={`#${p.id}`} aria-current={p.id === reading ? "location" : undefined}>{p.title}</a>
        ))}
      </nav>
      <div className="guide__body">{children}</div>
    </div>
  );
}
