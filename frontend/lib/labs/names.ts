import type { Test } from "./model";

/** What each test is called, by id: samples are S1, S2 and on, the rest T1, T2 and on, each counted in the list's order. */
export function testNames(tests: readonly Pick<Test, "id" | "sample">[]): Map<string, string> {
  let s = 0;
  let t = 0;
  return new Map(tests.map((x) => [x.id, x.sample ? `S${++s}` : `T${++t}`]));
}
