import { expect, it } from "vitest";
import { constraintLines, field, validate, type Bound, type SumRule } from "@/lib/labs";

const bound = (b: Partial<Bound>): Bound => ({ id: "b", name: "", lo: "1", hi: "", note: "", ...b });
const sumRule = (over: string, limit: string): SumRule => ({ id: "s", over, limit });

const repeat = [field({ names: "t" }), field({ kind: "repeat", count: "t" })];
const bounds = [bound({ name: "n", hi: "10" })];

it("stops when the repeated block cannot consume any input", () => {
  const huge = "9223372036854775807";
  expect(validate(huge, repeat, [])).toMatchObject({ ok: false, line: 2 });
  for (const count of ["-1", "0"]) {
    expect(validate(huge, [...repeat, field({ kind: "matrix", count, cols: "1" })], []).ok).toBe(false);
  }
  expect(validate("-1", repeat, []).ok).toBe(false);
  expect(validate("1\n\n", [field({ names: "n" }), field({ kind: "blank" })], bounds).ok).toBe(true);
});

it("resets inferred lengths per case and keeps totals across cases", () => {
  const format = [...repeat, field({ kind: "string", count: "n" })];
  const sums = [sumRule("n", "4")];
  expect(validate("2\na\nabc", format, bounds, sums).ok).toBe(true);
  expect(validate("2\nabc\nabc", format, bounds, sums)).toMatchObject({ ok: false, text: expect.stringContaining("6") });
  const array = field({ kind: "array", count: "2", of: "a[i]" });
  expect(validate("1\n4 6", [...repeat, array], [], [sumRule("a[i]", "9")]).ok).toBe(false);
});

it("compares signed 64-bit limits and exponent notation without rounding", () => {
  const range = bound({ name: "n", lo: "-9223372036854775808", hi: "9.223372036854775807e18" });
  const format = [field({ names: "n" })];
  expect(validate("9223372036854775807", format, [range]).ok).toBe(true);
  expect(validate("9223372036854775807", format, [{ ...range, hi: "9223372036854775806" }]).ok).toBe(false);
});

it("prints a bound the way a statement writes it, however it was typed", () => {
  const line = (hi: string) => constraintLines([bound({ name: "n", lo: "1", hi })])[0];
  expect(["200000", "1e5", "1e18", "3000000000000", "1.5e5", "999", "1000000007"].map((hi) => line(hi).slice(8))).toEqual(
    ["2·10^5", "10^5", "10^{18}", "3·10^{12}", "150000", "999", "1000000007"],
  );
  // nobody can finish one an older project left half typed
  expect(constraintLines([bound({ name: "n" })], [sumRule("n", "")])).toEqual([]);
});
