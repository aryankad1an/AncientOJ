/**
 * Publishing: the browser parses the statement, which only it can, and hands
 * the API the problem page as it will be shown; the labs service supplies
 * the tests and pictures, and says whether the project is ready.
 */
"use client";

import { useState } from "react";
import { ApiError, reason, statusOf } from "../api";
import { labs, type Issue, type Published, type Stored } from "./api";
import { runChanged } from "./build";
import type { Project } from "./model";
import type { Checks } from "./readiness";
import { PREVIEW_CODE, testState, tooLongForSample, toProblem, type Builds } from "./rules";
import { markPublished, flush, savedProject, sync } from "./store";

/** The parts of the problem page the statement makes. */
function publishedDoc(p: Project) {
  // the samples and the setter's name come from the labs service
  const page = toProblem(p, PREVIEW_CODE, "", {});
  return {
    origin: page.origin,
    statement: page.statement,
    input: page.input,
    output: page.output,
    notes: page.notes ?? [],
  };
}

/**
 * Saves, runs the tests that have changed, then publishes; answers the code the
 * problem is published under. The statement is read back from the service, as
 * its tests are, and has to be the one on this page: nobody publishes what a
 * co-author saved without having seen it.
 */
export async function publish(id: string): Promise<string> {
  await flush(id);
  const seen = savedProject(id)?.revision;
  await runChanged(id);
  const project = await labs.read(id);
  if (seen !== project.revision) {
    await sync(id).catch(() => {});
    throw new ApiError(409, "Somebody saved the project meanwhile. Look it over, then publish again.");
  }
  const problem = await labs.publish(id, project.revision, publishedDoc(project));
  markPublished(id, {
    code: problem.code,
    approved: Boolean(problem.approved),
    waiting: Boolean(problem.waiting),
    withdrawn: false,
    // what was saved while it was on its way is not published yet
    edited: savedProject(id)?.revision !== project.revision,
  });
  return problem.code;
}

/** Is it only that a test has yet to be run, or that Labs has not run it as it is now? Publishing runs it. */
function onlyToRun({ code, testId }: Issue, { tests }: Project, builds: Builds) {
  const t = code === "run" && tests.find((test) => test.id === testId);
  if (!t) return false;
  const build = builds[t.id];
  const state = testState(build);
  return (state === "waiting" || (!!build.kept && state === "passed")) && !(t.sample && tooLongForSample(t, build));
}

const UNREADY = "Not published: fix the errors first";

/** The one way to publish an open project, whichever button asks; `say` is told how it went. */
export function usePublish(project: Stored, checks: Checks, builds: Builds, say: (text: string, failed: boolean) => void) {
  const [busy, setBusy] = useState(false);
  const { report, fresh } = checks;
  /** what the setter has to put right first, as far as is known */
  const blocking = fresh && report ? report.issues.filter((i) => i.level === "error" && !onlyToRun(i, project, builds)).length : 0;
  /** Answers whether it is the checks that stand in the way. */
  const go = async (): Promise<boolean> => {
    if (blocking) {
      say(UNREADY, true);
      return true;
    }
    setBusy(true);
    try {
      say(`Published as ${await publish(project.id)}`, false);
      return false;
    } catch (e) {
      const unready = statusOf(e) === 409 && reason(e) === "not ready to publish";
      say(unready ? UNREADY : `Not published. ${reason(e)}`, true);
      return unready;
    } finally {
      setBusy(false);
    }
  };
  return { go, busy, blocking };
}

export type Publishing = ReturnType<typeof usePublish>;

/** Takes the problem out of the problemset; the project and the code stay. */
export async function unpublish(id: string, published: NonNullable<Published>) {
  await labs.unpublish(id);
  markPublished(id, { ...published, waiting: false, withdrawn: true });
}
