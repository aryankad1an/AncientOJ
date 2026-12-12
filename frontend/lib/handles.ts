/**
 * Whether a handle is free, asked while it is typed. The rule is checked here
 * first; only a handle that could be had is asked about, once typing pauses,
 * and each answer is kept a while, so going back and forth asks nothing again.
 * The API's answer at sign-up is still the one that counts.
 */
"use client";

import { useEffect, useState } from "react";
import { api, type HandleCheck } from "./api";

/** the API's own rule, so nothing it would refuse is ever sent */
const HANDLE = /^[A-Za-z0-9_](?:[A-Za-z0-9_.-]{0,22}[A-Za-z0-9_])$/;
export const HANDLE_RULE =
  "2 to 24 letters, digits, dots, dashes or underscores, not ending in a dot or dash";

/** how long typing pauses before the API is asked */
export const PAUSE_MS = 300;
/** how long an answer is believed: somebody else may take a free handle meanwhile */
export const KEPT_MS = 60_000;
/** answers kept at most, the oldest going first */
const MOST = 500;

const kept = new Map<string, { at: number; seq: number; said: HandleCheck }>();
/** counts what is learnt, so an answer can tell whether something newer came first */
let learnt = 0;
/** questions on their way, so two fields asking the same wait for one answer */
const asking = new Map<string, Promise<HandleCheck>>();

const keyOf = (handle: string) => handle.trim().toLowerCase();

function known(key: string): HandleCheck | null {
  const found = kept.get(key);
  if (!found) return null;
  if (Date.now() - found.at > KEPT_MS) {
    kept.delete(key);
    return null;
  }
  return found.said;
}

/** What is now known of a handle, from an answer or from what just happened to it. */
export function remember(said: HandleCheck) {
  const key = keyOf(said.handle);
  kept.delete(key);
  kept.set(key, { at: Date.now(), seq: ++learnt, said });
  while (kept.size > MOST) kept.delete(kept.keys().next().value as string);
}

/** Forgets every answer; for tests. */
export function forgetHandles() {
  kept.clear();
  learnt = 0;
  asking.clear();
}

function ask(key: string): Promise<HandleCheck> {
  // answered meanwhile, by a question another field sent
  const already = known(key);
  if (already) return Promise.resolve(already);
  let on = asking.get(key);
  if (!on) {
    const since = learnt;
    on = api.handle(key).then((said) => {
      // sign-up may have found it taken while this was on its way
      const newer = kept.get(key);
      if (newer && newer.seq > since) return newer.said;
      remember(said);
      return said;
    });
    on.finally(() => asking.delete(key)).catch(() => {});
    asking.set(key, on);
  }
  return on;
}

export type HandleState =
  | { state: "empty" }
  /** the handle they have now, kept */
  | { state: "yours" }
  | { state: "invalid"; reason: string }
  | { state: "checking" }
  | { state: "free" }
  | { state: "taken"; reason: string }
  /** nothing answered; the API decides when the form is sent */
  | { state: "unknown" };

/** `mine` is the handle the person already has, when they are changing it. */
export function useHandleCheck(handle: string, mine?: string): HandleState {
  const key = keyOf(handle);
  const own = mine !== undefined && key === keyOf(mine);
  const askable = key !== "" && !own && HANDLE.test(key);
  /** the latest answer, with the handle it answers */
  const [heard, setHeard] = useState<{ key: string; said: HandleCheck | null } | null>(null);

  useEffect(() => {
    if (!askable || known(key)) return;
    let live = true;
    const timer = setTimeout(() => {
      ask(key).then(
        (said) => live && setHeard({ key, said }),
        () => live && setHeard({ key, said: null }),
      );
    }, PAUSE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, askable]);

  if (key === "") return { state: "empty" };
  if (own) return { state: "yours" };
  if (!askable) return { state: "invalid", reason: HANDLE_RULE };
  // an answer for some other handle, arriving late, is not this one's
  const said = known(key) ?? (heard?.key === key ? heard.said : undefined);
  if (said === undefined) return { state: "checking" };
  if (said === null) return { state: "unknown" };
  return said.available
    ? { state: "free" }
    : { state: "taken", reason: said.reason ?? "that handle is taken" };
}
