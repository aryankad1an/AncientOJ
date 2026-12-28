import type { Test } from "./model";

/** What each test is called, by id: samples are S1, S2 and on, the rest T1, T2 and on, each counted in the list's order. */
export function testNames(tests: readonly Pick<Test, "id" | "sample">[]): Map<string, string> {
  let s = 0;
  let t = 0;
  return new Map(tests.map((x) => [x.id, x.sample ? `S${++s}` : `T${++t}`]));
}

/** The same name in full, where there is room for it: "Sample 1", "Test 2". */
export const fullName = (name: string) => `${name[0] === "S" ? "Sample" : "Test"} ${name.slice(1)}`;
