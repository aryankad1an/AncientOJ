/**
 * Which organisations this account belongs to. `data/orgs.json` is the
 * directory; joining, leaving and creating are overlays, and `write` is the one
 * place any of them is persisted.
 */
"use client";

import { useSyncExternalStore } from "react";
import { ORGANISATIONS, PROFILE, type Org } from "./content";
import { readStored, writeStored } from "./drafts";

const KEY = "aoj:orgs";

/** `member` is in; `pending` has asked and is waiting on an admin. */
export type Membership = "member" | "pending";

type OrgState = {
  /** slug -> standing. An absent slug means no relationship at all. */
  joined: Record<string, Membership>;
  /** organisations created in this browser, newest first */
  created: Org[];
};

/** The shipped account names its orgs, so directory and profile agree from the first render. */
const SEED: OrgState = {
  joined: Object.fromEntries(
    PROFILE.orgs
      .filter((o) => ORGANISATIONS.some((x) => x.slug === o.org))
      .map((o) => [o.org, "member" as Membership]),
  ),
  created: [],
};

let state: OrgState | null = null;
const listeners = new Set<() => void>();

function load(): OrgState {
  if (state) return state;
  const raw = readStored(KEY);
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<OrgState>) : null;
    state = parsed
      ? { joined: parsed.joined ?? SEED.joined, created: parsed.created ?? [] }
      : SEED;
  } catch {
    // a half-written or hand-edited value is not worth an error; start clean
    state = SEED;
  }
  return state;
}

function write(next: OrgState) {
  state = next;
  writeStored(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

/** Pass `null` to leave, or to withdraw a request that has not been answered. */
export function setMembership(slug: string, standing: Membership | null) {
  const joined = { ...load().joined };
  if (standing) joined[slug] = standing;
  else delete joined[slug];
  write({ ...load(), joined });
}

export function addOrg(org: Org) {
  const s = load();
  write({
    joined: { ...s.joined, [org.slug]: "member" },
    created: [org, ...s.created],
  });
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The live overlay. Server rendering gets the seed; stored state lands on the first client render. */
export function useOrgState(): OrgState {
  return useSyncExternalStore(subscribe, load, () => SEED);
}

/** Every organisation the directory should list, newest first. */
export function useOrgs(): Org[] {
  const { created } = useOrgState();
  return created.length === 0 ? ORGANISATIONS : [...created, ...ORGANISATIONS];
}

/** A slug is free when neither the shipped directory nor this browser holds it. */
export function slugTaken(slug: string, created: Org[]) {
  return (
    ORGANISATIONS.some((o) => o.slug === slug) || created.some((o) => o.slug === slug)
  );
}

/** Derived from the slug, so it is stable — a random one would differ between server and client. */
export function codeFor(slug: string) {
  const head = slug.replace(/-/g, "").slice(0, 5).toUpperCase() || "ORG";
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) % 10000;
  return `${head}-${String(h).padStart(4, "0")}`;
}
