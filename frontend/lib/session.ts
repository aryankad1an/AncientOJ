/**
 * Who is signed in, as the browser knows it. Asked once and kept here, so a
 * page built ahead of time can still show the right nav.
 */
"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ApiError, api, reason } from "./api";
import type { Profile } from "./content";
import { forgetDrafts } from "./query";
import { resetProjects } from "./projects/store";
import { resetBuilds } from "./projects/build";
import { resetTemplates } from "./templates";
import { signInHref } from "./nav";

/** `undefined` until the API has answered; `null` for nobody. */
type Me = Profile | null | undefined;

let me: Me = undefined;
let session = 0;
/** Invalidates deferred work even if a member signs out and back in under the same handle. */
export const sessionId = () => session;
let asked = false;
const listeners = new Set<() => void>();

export function setMe(next: Me) {
  const changed = me && me.username !== next?.username;
  if (me?.username !== next?.username) {
    session++;
    // edits this browser keeps are whoever's made them
    resetProjects(next?.username);
  }
  me = next;
  if (changed) {
    forgetDrafts();
    resetBuilds();
    resetTemplates();
  }
  listeners.forEach((l) => l());
}

/** Another tab may have signed out or switched accounts while this one slept. */
export async function refreshSession() {
  const previous = me;
  try {
    const current = await api.me();
    if (me === previous && previous?.username !== current?.username) setMe(current);
  } catch {
    // A failed refresh says nothing about the current account.
  }
}

function ask() {
  if (asked) return;
  asked = true;
  api.me().then(
    // somebody may have signed in while this was on its way
    (found) => me === undefined && setMe(found),
    // unanswered, not signed out: the next component to mount asks again
    () => {
      asked = false;
    },
  );
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useMe(): Me {
  useEffect(ask, []);
  return useSyncExternalStore(
    subscribe,
    () => me,
    () => undefined,
  );
}

/** Who a local draft is credited to: whoever is signed in, or just "you". */
export const useHandle = () => useMe()?.username ?? "you";

/**
 * For anything only a member can do. `gate()` is false, and on its way to the
 * sign-in page, when nobody is signed in; `signIn` goes there regardless, for
 * a call the API has just answered with a 401.
 */
export function useGate() {
  const router = useRouter();
  const who = useMe();

  const signIn = useCallback(() => {
    setMe(null);
    router.push(signInHref(window.location.pathname + window.location.search));
  }, [router]);

  const gate = useCallback(() => {
    if (who !== null) return true;
    signIn();
    return false;
  }, [who, signIn]);

  return { gate, signIn };
}

/**
 * One call at a time, with what went wrong. A 401 goes to the sign-in page;
 * `atDoor` is for the form that is already there. A call that ends by going to
 * another page does that inside `leave`, and is busy until that page is there.
 */
export function useSend(atDoor = false) {
  const { signIn } = useGate();
  const [busy, setBusy] = useState(false);
  const [leaving, leave] = useTransition();
  const [error, setError] = useState<string | null>(null);

  /** a ref as well: state lands a render late, so a fast second press would still see `busy` false */
  const sending = useRef(false);

  const send = async (work: () => Promise<void>) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      if (!atDoor && e instanceof ApiError && e.status === 401) signIn();
      else setError(reason(e));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return { busy: busy || leaving, error, send, leave };
}
