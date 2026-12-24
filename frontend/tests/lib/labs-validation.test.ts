import { expect, it } from "vitest";
import { bound, checkerFrame, field, rereads, sumRule, validate, verifyBounds } from "@/lib/labs";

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
  const sums = [sumRule({ over: "n", limit: "4" })];
  expect(validate("2\na\nabc", format, bounds, sums).ok).toBe(true);
  expect(validate("2\nabc\nabc", format, bounds, sums)).toMatchObject({ ok: false, text: expect.stringContaining("6") });
  const array = field({ kind: "array", count: "2", of: "a[i]" });
  expect(validate("1\n4 6", [...repeat, array], [], [sumRule({ over: "a[i]", limit: "9" })]).ok).toBe(false);
});

it("compares signed 64-bit limits and exponent notation without rounding", () => {
  const range = bound({ name: "n", lo: "-9223372036854775808", hi: "9.223372036854775807e18" });
  expect(verifyBounds([range])).toEqual([]);
  expect(verifyBounds([{ ...range, hi: "9223372036854775808" }])).toHaveLength(1);
  expect(verifyBounds([{ ...range, hi: "1.0000000000000000001e18" }])).toHaveLength(1);
  const format = [field({ names: "n" })];
  expect(validate("9223372036854775807", format, [range]).ok).toBe(true);
  expect(validate("9223372036854775807", format, [{ ...range, hi: "9223372036854775806" }]).ok).toBe(false);
});

it("gives a written checker the signature of what it now reads, and leaves the rest as written", () => {
  for (const lang of ["cpp20", "python3", "java17", "rust"]) {
    const { head, tail } = checkerFrame("output", lang);
    const mine = [head, "    mine", tail].join("\n");
    const both = rereads(mine, lang, "output", "answer");
    expect(both).toBe([checkerFrame("answer", lang).head, "    mine", tail].join("\n"));
    expect(rereads(both, lang, "answer", "output")).toBe(mine);
  }
});
