/** What the labs service says still stands between a project and publishing. */
"use client";

import { useEffect, useMemo, useState } from "react";
import { testNames } from "../labs";
import { labs, type Issue, type Readiness, type Stored } from "./api";
import { testState, whyFailed, type Builds } from "./rules";
import type { SaveState } from "./store";

/**
 * Asked again whenever a save, a picture or a build changes the answer, which
 * is about the project as it is saved. The last report stays up meanwhile, and
 * `fresh` says whether it is about the project as it stands on the page.
 */
export function useReadiness(project: Stored, save: SaveState, running: boolean) {
  const { id, revision, files } = project;
  const [got, setGot] = useState<{ report: Readiness; about: object } | null>(null);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(0);
  const settled = save !== "saving" && !running;
  /* the project as it stands, new with whatever a report depends on: a build that ends settles it anew */
  const now = useMemo(() => ({ id, revision, files, settled }), [id, revision, files, settled]);

  useEffect(() => {
    if (!now.settled) return;
    let live = true;
    labs.readiness(now.id).then(
      (report) => {
        if (!live) return;
        setGot({ report, about: now });
        setFailed(false);
      },
      () => {
        if (!live) return;
        setGot(null);
        setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [now, asked]);

  return {
    report: got?.report ?? null,
    fresh: settled && save === "saved" && got?.about === now,
    failed,
    retry: () => {
      setFailed(false);
      setAsked((n) => n + 1);
    },
  };
}

/** A line of the errors or the warnings; `test` is where in the list the first test it is about stands. */
export type Found = Issue & { test?: number };

/** Labs asks for a run of a test this page still has the result of: what that result says of it, if it has anything wrong. */
function standing(issue: Issue, tests: Stored["tests"], builds: Builds): Issue | null {
  const b = issue.code === "run" && issue.testId ? builds[issue.testId] : undefined;
  if (!b?.kept) return issue;
  const test = tests.find((t) => t.id === b.id);
  return !test || testState(b) === "passed" ? null : { ...issue, text: b.fault || b.message || whyFailed(test, b) };
}

/** What a report found, with the tests that have the same thing wrong said in one line. */
export function foundIn(report: Readiness | null, tests: Stored["tests"], builds: Builds = {}): Found[] {
  const names = testNames(tests);
  const out: (Found & { of: string[] })[] = [];
  for (const said of report?.issues ?? []) {
    const issue = standing(said, tests, builds);
    if (!issue) continue;
    const name = issue.testId && names.get(issue.testId);
    const same = name && out.find((w) => w.of.length > 0 && w.level === issue.level && w.code === issue.code && w.text === issue.text);
    if (!same) {
      const about = name ? { where: name, of: [name], test: tests.findIndex((t) => t.id === issue.testId) } : { of: [] };
      out.push({ ...issue, ...about });
    } else if (!same.of.includes(name)) same.of.push(name);
  }
  return out.map(({ of, ...w }) => (of.length > 1 ? { ...w, where: of.length > 5 ? `${of.length} tests` : of.join(", ") } : w));
}

export type Checks = ReturnType<typeof useReadiness>;
