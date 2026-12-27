import type { Sel } from "./text";

/** How a change came about: letters typed or deleted in a run are one step to undo, anything else is a step of its own. */
export type How = "type" | "erase" | "step";

type Change = { from: number; removed: string; added: string; before: Sel; after: Sel };

const MOST = 500;

/**
 * What undo goes back through. Only what changed is kept, not the text. A word
 * is a step, and so is a run of letters deleted; moving the caret ends either.
 */
export class History {
  private past: Change[] = [];
  private future: Change[] = [];
  private run: How | null = null;

  add(c: Change, how: How) {
    const last = this.run === how ? this.past.at(-1) : undefined;
    this.run = how === "step" ? null : how;
    this.future = [];
    if (last && how === "type" && !c.removed && !/^\s/.test(c.added) && c.from === last.from + last.added.length) {
      last.added += c.added;
      last.after = c.after;
    } else if (last && how === "erase" && !last.added && c.from + c.removed.length === last.from) {
      last.from = c.from;
      last.removed = c.removed + last.removed;
      last.after = c.after;
    } else if (last && how === "erase" && !last.added && c.from === last.from) {
      last.removed += c.removed;
      last.after = c.after;
    } else {
      this.past.push({ ...c });
      if (this.past.length > MOST) this.past.shift();
    }
  }

  /** The caret has gone elsewhere: what is typed next is a new step. */
  pause() {
    this.run = null;
  }

  clear() {
    this.past = [];
    this.future = [];
    this.run = null;
  }

  /** The text and selection one step back (or, with `again`, forward), or null at the end of the road. */
  back(text: string, again = false): { text: string; sel: Sel } | null {
    const c = (again ? this.future : this.past).pop();
    if (!c) return null;
    (again ? this.past : this.future).push(c);
    this.run = null;
    const [out, put] = again ? [c.removed, c.added] : [c.added, c.removed];
    return { text: text.slice(0, c.from) + put + text.slice(c.from + out.length), sel: again ? c.after : c.before };
  }
}
