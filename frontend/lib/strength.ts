/**
 * How guessable a password is, by zxcvbn (Dropbox's estimator, as zxcvbn-ts):
 * it counts the guesses a cracker would need, knowing common passwords, words,
 * names, dates, keyboard runs and the person's own handle and name. The API
 * runs the same estimator and refuses below the same score; this only says so
 * sooner. Its dictionaries are large, so they load when a password is first typed.
 */
"use client";

import { useEffect, useMemo, useState } from "react";

/** out of 4: 3 is "safely unguessable", about 10^8 guesses or more */
export const STRONG = 3;
export const SHORTEST = 8;
/** all the API's estimator reads */
const CHECKED = 72;
const ANYWAY = "Add another word or two. Uncommon words are better.";

type Checker = (password: string, about: string[]) => { score: number; said: string[] };

let loading: Promise<Checker> | null = null;

export function loadChecker(): Promise<Checker> {
  loading ??= Promise.all([
    import("@zxcvbn-ts/core"),
    import("@zxcvbn-ts/language-common"),
    import("@zxcvbn-ts/language-en"),
  ]).then(([core, common, en]) => {
    const z = new core.ZxcvbnFactory({
      translations: en.translations,
      graphs: common.adjacencyGraphs,
      dictionary: { ...common.dictionary, ...en.dictionary },
    });
    return (password, about) => {
      const r = z.check(password.slice(0, CHECKED), about.filter(Boolean));
      return { score: r.score, said: [r.feedback.warning ?? "", ...r.feedback.suggestions] };
    };
  });
  // a failed load is tried again by the next password typed
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

export type Strength =
  | { state: "empty" }
  | { state: "short" }
  /** the estimator is still on its way */
  | { state: "checking" }
  | { state: "weak"; reason: string }
  | { state: "strong" }
  /** the estimator did not load; the API decides */
  | { state: "unknown" };

/** Why a password would be refused, as a sentence; null when it would not be. */
export function weakness(strength: Strength): string | null {
  if (strength.state === "short") return `${SHORTEST} characters or more`;
  if (strength.state === "weak") return strength.reason;
  return null;
}

/** `about` is what is known of the person: their handle and names. */
export function useStrength(password: string, about: string[]): Strength {
  const [checker, setChecker] = useState<Checker | null | "failed">(null);
  const wanted = password.length >= SHORTEST;

  useEffect(() => {
    // once loaded or failed, nothing more to fetch for this form
    if (!wanted || checker) return;
    let live = true;
    loadChecker().then(
      (c) => live && setChecker(() => c),
      () => live && setChecker("failed"),
    );
    return () => {
      live = false;
    };
  }, [wanted, checker]);

  const known = about.join("\n");
  return useMemo((): Strength => {
    if (password === "") return { state: "empty" };
    if (!wanted) return { state: "short" };
    if (checker === "failed") return { state: "unknown" };
    if (!checker) return { state: "checking" };
    const { score, said } = checker(password, known.split("\n"));
    if (score >= STRONG) return { state: "strong" };
    const words = said.filter(Boolean).join(" ") || ANYWAY;
    return { state: "weak", reason: `too easy to guess. ${words}` };
  }, [password, wanted, checker, known]);
}
