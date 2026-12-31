/**
 * Edits not saved to a project yet, kept in the browser under the account that
 * made them. A draft has the parts that were changed as they were and as they
 * are, so it can be carried over to whatever is saved by the time it is opened.
 */
import { readStored, removeStored, renameOwner, renameStored, writeStored } from "../drafts";
import type { Patch, Stored } from "./api";
import { pick, same, type Clash } from "./merge";

type Test = Stored["tests"][number];
/** A test that was not changed is only named: its contents are the project's. */
type Kept = Test | { id: string; sample: boolean; same: true };
type Parts = Omit<Patch, "tests"> & { tests?: Kept[] };

export type Draft = {
  /** the revision it was made on */
  revision: number;
  base: Parts;
  patch: Parts;
  clashes: Clash[];
};

const PREFIX = "aoj:project:";
let who = "";

/** Whose drafts are read and written from here on. */
export const draftsOf = (handle?: string) => {
  who = handle ?? "";
};
export const projectDraftKey = (id: string) => `${PREFIX}${who}:${id}`;

/** An account that changes its handle keeps its drafts. */
export function renameDrafts(from: string, to: string) {
  renameStored(`${PREFIX}${from}:`, `${PREFIX}${to}:`);
  renameOwner(from, to);
}

export const hasDraft = (id: string) => readStored(projectDraftKey(id)) !== null;
export const dropDraft = (id: string) => removeStored(projectDraftKey(id));

/** False where the browser has no room for it, or keeps nothing. */
export function writeDraft(id: string, base: Stored, patch: Patch, clashes: Clash[]): boolean {
  const was: Parts = pick(base, Object.keys(patch));
  const now: Parts = { ...patch };
  if (patch.tests) {
    const before = new Map(base.tests.map((t) => [t.id, t]));
    const alike = new Set(patch.tests.filter((t) => same(t, before.get(t.id))).map((t) => t.id));
    const named = (t: Test): Kept => (alike.has(t.id) ? { id: t.id, sample: t.sample, same: true } : t);
    was.tests = base.tests.map(named);
    now.tests = patch.tests.map(named);
  }
  const kept = writeStored(projectDraftKey(id), JSON.stringify({ revision: base.revision, base: was, patch: now, clashes } satisfies Draft));
  // one it had before would come back as if it were the latest
  if (!kept) dropDraft(id);
  return kept;
}

export function readDraft(id: string): Draft | null {
  try {
    const draft = JSON.parse(readStored(projectDraftKey(id)) ?? "null") as Draft | null;
    return draft && draft.patch && draft.base && Array.isArray(draft.clashes) ? draft : null;
  } catch {
    return null;
  }
}

/** A draft beside the project as it is now: what it was made on, as far as it matters, and the edits. */
export function unfold({ revision, base, patch }: Draft, latest: Stored): { base: Stored; pending: Patch } {
  const now = new Map(latest.tests.map((t) => [t.id, t]));
  // one that is gone by now stays a name on both sides, which goes with it
  const whole = (parts: Parts) =>
    (parts.tests ? { ...parts, tests: parts.tests.map((t) => ("same" in t ? (now.get(t.id) ?? t) : t)) } : parts) as Patch;
  return { base: { ...latest, ...whole(base), revision }, pending: whole(patch) };
}
