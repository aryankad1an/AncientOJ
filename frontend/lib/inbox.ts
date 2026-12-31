/**
 * How much is unread in the inbox, as the masthead's badge shows it. One copy
 * for the page: the masthead asks now and then, and the inbox tells it the
 * moment something is read, so the badge never waits for the next ask.
 */
import { useSyncExternalStore } from "react";
import { api, type Unread } from "./api";
import { listeners } from "./listeners";

const NONE: Unread = { alerts: 0, messages: 0, approvals: 0 };
let now: Unread = NONE;
const { on, tell } = listeners();

function set(next: Unread) {
  if (next.alerts === now.alerts && next.messages === now.messages && next.approvals === now.approvals) return;
  now = next;
  tell();
}

export const useUnread = (): Unread => useSyncExternalStore(on, () => now, () => NONE);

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
