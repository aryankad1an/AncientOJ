import { expect, it } from "vitest";
import { field, validate, verifyFormat } from "@/lib/labs";

const repeat = [field({ names: "t" }), field({ kind: "repeat", count: "t" })];

it("stops when the repeated block cannot consume any input", () => {
  const huge = "9223372036854775807";
  expect(validate(huge, repeat)).toMatchObject({ ok: false, line: 2 });
  for (const count of ["-1", "0"]) {
    expect(validate(huge, [...repeat, field({ kind: "matrix", count, cols: "1" })]).ok).toBe(false);
  }
  expect(validate("-1", repeat).ok).toBe(false);
  expect(validate("1\n\n", [field({ names: "n" }), field({ kind: "blank" })]).ok).toBe(true);
});

it("holds a length a string settled to its own case alone", () => {
  const line = () => field({ kind: "string", count: "n" });
  const format = [...repeat, line(), line()];
  expect(validate("2\na\nb\nabc\nxyz", format).ok).toBe(true);
  expect(validate("1\na\nbc", format)).toMatchObject({ ok: false, line: 3, text: "the string is 2 long, and n is 1" });
  expect(validate("a\nbc", [field({ kind: "string" }), field({ kind: "string" })]).ok).toBe(true);
});

it("reads a signed 64-bit number to its last digit, and none past it", () => {
  const format = [field({ names: "n" })];
  expect(validate("9223372036854775807", format).ok).toBe(true);
  expect(validate("9223372036854775808", format).ok).toBe(false);
});

it("asks for a length to be read before the line that uses it", () => {
  const [n, array] = [field({ names: "n" }), field({ kind: "array", count: "n" })];
  expect(verifyFormat([n, array])).toEqual([]);
  expect(verifyFormat([array, n])).toEqual([{ where: "line 1", text: "n is not read before this line — read it on a line above" }]);
});
