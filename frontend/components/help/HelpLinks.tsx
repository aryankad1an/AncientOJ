"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type HelpLinkGroup = { id: string; label: string; topics: { id: string; label: string }[] };

const TOPIC = /^\/help\/([^/]+)\/?$/;

/**
 * The other help pages, in the footer of a help page. The index lists them
 * all already, and every other page has no use for them, so they show only
 * under one topic, and not that one.
 */
export function HelpLinks({ groups }: { groups: HelpLinkGroup[] }) {
  const here = TOPIC.exec(usePathname())?.[1];
  if (!here) return null;

  return (
    <nav className="foot__help hlp__more" aria-label="Other help">
      {groups.map((g) => (
        <div key={g.id} className="hlp__grp">
          <span className="mono dim">{g.label}</span>
          {g.topics
            .filter((t) => t.id !== here)
            .map((t) => (
              <Link key={t.id} className="mono hlp__link" href={`/help/${t.id}`}>
                {t.label}
              </Link>
            ))}
        </div>
      ))}
    </nav>
  );
}
