/**
 * Who is signed in, as the browser knows it. Asked once and kept here, so a
 * page built ahead of time can still show the right nav.
 */
"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { api, reason, statusOf } from "./api";
import type { Profile } from "./content";
import { listeners } from "./listeners";
import { askOwner, claimDrafts, releaseDrafts } from "./drafts";
import { forgetMember } from "./query";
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
const { on, tell } = listeners();

export function setMe(next: Me) {
  const changed = me && me.username !== next?.username;
  if (me?.username !== next?.username) {
    session++;
    // edits this browser keeps are whoever's made them
    resetProjects(next?.username);
    if (next) claimDrafts(next.username);
    else askOwner();
  }
  me = next;
  if (changed) {
    forgetMember();
    resetBuilds();
    resetTemplates();
  }
  tell();
}

/** Signed out, on purpose: a session that only ran out is `setMe(null)`, and keeps what is on the screen. */
export function signedOut() {
  releaseDrafts();
  setMe(null);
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

let again: ReturnType<typeof setTimeout> | undefined;
let failed = 0;

function ask() {
  if (asked || me !== undefined) return;
  asked = true;
  clearTimeout(again);
  api.me().then(
    // somebody may have signed in while this was on its way
    (found) => me === undefined && setMe(found),
    // unanswered, not signed out: asked again in a while, or once there is a line
    () => {
      asked = false;
      again = setTimeout(ask, Math.min(2000 * 2 ** failed++, 30_000));
      window.addEventListener("online", ask, { once: true });
    },
  );
}

export function useMe(): Me {
  useEffect(ask, []);
  return useSyncExternalStore(on, () => me, () => undefined);
}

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
      if (!atDoor && statusOf(e) === 401) signIn();
      else setError(reason(e));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return { busy: busy || leaving, error, send, leave };
}
