/** Several tests' files as one download: T1.in is what the solution reads, T1.out what it should print. */
import { byteLength } from "../bytes";
import type { Test } from "../labs";
import { Zip } from "../zip";
import type { TestBuild } from "./api";

type Named = { test: Test; name: string; build: TestBuild | undefined };

/** A file held whole, or, where the page has only its start, where to read it. */
type Held = { text: string } | { part: "input" | "answer" };

const made = (text: string | null, bytes: number, part: "input" | "answer", kept?: boolean): Held | null =>
  text === null ? null : byteLength(text) >= bytes ? { text } : kept ? null : { part };

/** A test's two files as they stand now: one made by a run is left out once something it was made from has changed. */
export function filesOf({ test, build }: Named): { in: Held | null; out: Held | null } {
  const b = build?.stale ? undefined : build;
  const typed = (text: string) => (text.trim() ? { text } : null);
  return {
    in: test.origin === "script" ? (b?.inputBytes ? made(b.input, b.inputBytes, "input", b.kept) : null) : typed(test.input),
    out: test.answer === "custom" ? typed(test.expected) : b ? made(b.answer, b.answerBytes, "answer", b.kept) : null,
  };
}

/** The zip, and the tests that have a file missing from it. */
export async function zipTests(project: string, tests: Named[]): Promise<{ zip: Blob | null; short: string[] }> {
  const zip = new Zip();
  const short: string[] = [];
  let any = false;
  for (const t of tests) {
    const files = filesOf(t);
    if (!files.in || !files.out) short.push(t.name);
    for (const kind of ["in", "out"] as const) {
      const held = files[kind];
      if (!held) continue;
      let text;
      if ("text" in held) text = held.text;
      else {
        const res = await fetch(`/api/labs/projects/${project}/build/${t.test.id}/${held.part}`);
        if (!res.ok) throw new Error(`${t.name} could not be read. Try again.`);
        text = await res.text();
      }
      zip.add(`${t.name}.${kind}`, text);
      any = true;
    }
  }
  return { zip: any ? zip.blob() : null, short };
}
