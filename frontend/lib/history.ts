"use client";

import { useRef } from "react";

/**
 * An undo stack of moments. `keep` records the moment before a change;
 * `undo` and `redo` hand back the moment to return to, taking the present so
 * the step can be walked the other way. A new change forgets what was undone.
 */
export function useHistory<T>(limit = 200) {
  const past = useRef<T[]>([]);
  const future = useRef<T[]>([]);
  return {
    keep(moment: T) {
      past.current.push(moment);
      if (past.current.length > limit) past.current.shift();
      future.current = [];
    },
    undo(present: T): T | undefined {
      const s = past.current.pop();
      if (s !== undefined) future.current.push(present);
      return s;
    },
    redo(present: T): T | undefined {
      const s = future.current.pop();
      if (s !== undefined) past.current.push(present);
      return s;
    },
  };
}
