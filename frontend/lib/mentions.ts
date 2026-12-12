/**
 * The half-typed mention under a caret, and who it could be. A mention starts
 * at an `@` that no letter or `@` comes straight before, the way the page and
 * the API read one; what follows is the handle so far.
 */
import { api, type Who } from "./api";

const TYPING = /(?<![\w@])@([A-Za-z0-9_.-]{0,24})$/;

/** Where the mention being typed starts, and what of it is typed, or null if the caret is not in one. */
export function mentionAt(src: string, caret: number): { from: number; typed: string } | null {
  const m = TYPING.exec(src.slice(0, caret));
  if (!m) return null;
  // the rest of the word after the caret belongs to it too: a handle is not finished mid-word
  if (/^[A-Za-z0-9_]/.test(src.slice(caret))) return null;
  return { from: caret - m[0].length, typed: m[1] };
}

// what each prefix found, kept for the page's life: typing back over a prefix asks nothing again
const found = new Map<string, Promise<Who[]>>();
const KEPT = 200;

/** Who `typed` could be. Nothing is asked for until a first character is typed. */
export function whoCouldBe(typed: string): Promise<Who[]> {
  const key = typed.toLowerCase();
  if (!key) return Promise.resolve([]);
  let p = found.get(key);
  if (!p) {
    p = api.users(key).catch(() => {
      // a failure is not remembered: the next keystroke asks again
      found.delete(key);
      return [];
    });
    found.set(key, p);
    if (found.size > KEPT) found.delete(found.keys().next().value!);
  }
  return p;
}

/** Forgets what was found; for tests. */
export const forgetMentions = () => found.clear();
