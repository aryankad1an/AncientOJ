/**
 * How much is unread in the inbox, as the masthead's badge shows it. One copy
 * for the page: the masthead asks now and then, and the inbox tells it the
 * moment something is read, so the badge never waits for the next ask.
 */
import { useSyncExternalStore } from "react";
import { api, type Unread } from "./api";

const NONE: Unread = { alerts: 0, messages: 0, approvals: 0 };
let now: Unread = NONE;
const listeners = new Set<() => void>();

function set(next: Unread) {
  if (next.alerts === now.alerts && next.messages === now.messages && next.approvals === now.approvals) return;
  now = next;
  listeners.forEach((l) => l());
}

export function useUnread(): Unread {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => now,
    () => NONE,
  );
}

/** Asks the API afresh; a failure keeps what was shown. */
export async function refreshUnread() {
  try {
    set(await api.unread());
  } catch {
    /* the next ask will do */
  }
}

/** Signed out: nothing is unread. */
export const clearUnread = () => set(NONE);

