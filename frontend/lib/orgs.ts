// TBD in other phases: Orgs. No page uses this yet; it is kept for when the section is built.
/** Organisations the reader belongs to: none, until joining one is built. */
"use client";

import { ORGANISATIONS } from "./content";

const NONE: ReadonlySet<string> = new Set();

/** Their slugs. */
export const useJoined = () => NONE;

export const slugTaken = (slug: string) => ORGANISATIONS.some((o) => o.slug === slug);

/** Derived from the slug, so it is stable — a random one would differ between server and client. */
export function codeFor(slug: string) {
  const head = slug.replace(/-/g, "").slice(0, 5).toUpperCase() || "ORG";
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) % 10000;
  return `${head}-${String(h).padStart(4, "0")}`;
}
