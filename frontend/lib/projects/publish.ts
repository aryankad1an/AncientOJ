/**
 * Publishing: the browser parses the statement, which only it can, and hands
 * the API the problem page as it will be shown; the labs service supplies
 * the tests and pictures, and says whether the project is ready.
 */
"use client";

import { labs, type Published } from "./api";
import { markPublished, flush, savedProject } from "./store";
import { toProblem, type Builds } from "./rules";
import type { Project } from "./model";

/** The parts of the problem page the statement makes. */
export function publishedDoc(p: Project, builds: Builds, author: string) {
  const page = toProblem(p, "AOJ-NEW", author, builds);
  return {
    origin: page.origin,
    statement: page.statement,
    input: page.input,
    output: page.output,
    constraints: page.constraints,
    notes: page.notes ?? [],
  };
}

/** Saves, then publishes; answers the code the problem is published under. */
export async function publish(p: Project, builds: Builds, author: string): Promise<string> {
  await flush(p.id);
  const sent = savedProject(p.id);
  const problem = await labs.publish(p.id, publishedDoc(p, builds, author));
  markPublished(p.id, {
    code: problem.code,
    approved: Boolean((problem as { approved?: boolean }).approved),
    withdrawn: false,
    // what was typed while it was on its way is not public yet
    edited: !sent || savedProject(p.id) !== sent,
  });
  return problem.code;
}

/** Takes the problem out of the problemset; the project and the code stay. */
export async function unpublish(id: string, published: NonNullable<Published>) {
  await labs.unpublish(id);
  markPublished(id, { ...published, withdrawn: true });
}
