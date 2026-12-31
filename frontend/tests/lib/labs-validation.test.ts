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

const n = field({ names: "n" });
it.each([
  ["ints: too few", [field({ names: "n m" })], "1", 1, "expected 2 integers, found 1"],
  ["ints: not a number", [field({ names: "n m" })], "1 2.5", 1, "m is not a whole number: “2.5”"],
  ["array: too long", [n, field({ kind: "array", count: "n" })], "2\n1 2 3", 2, "expected 2 integers, found 3"],
  ["array: not a number", [n, field({ kind: "array", count: "n" })], "2\n1 x", 2, "an element is not a whole number: “x”"],
  ["array: length unknown", [field({ kind: "array", count: "k" })], "1", 1, "k has not been read yet"],
  ["array: file too short", [n, field({ kind: "array", count: "n" })], "2\n", 2, "the file ends before this"],
  ["sized: wrong count", [field({ kind: "sized", count: "k" })], "3 1 2", 1, "the line says 3 values and holds 2"],
  ["sized: not a number", [field({ kind: "sized", count: "k" })], "2 1 x", 1, "an element is not a whole number: “x”"],
  ["matrix: short row", [n, field({ kind: "matrix", count: "n", cols: "3" })], "2\n1 2 3\n4 5", 3, "expected 3 integers, found 2"],
  ["matrix: missing row", [n, field({ kind: "matrix", count: "n", cols: "3" })], "2\n1 2 3", 3, "the file ends after 1 of 2 lines"],
  ["matrix: negative", [n, field({ kind: "matrix", count: "n", cols: "3" })], "-2\n1 2 3", 2, "a dimension cannot be negative"],
  ["matrix: height unknown", [field({ kind: "matrix", count: "k", cols: "3" })], "1 2 3", 1, "k has not been read yet"],
  ["repeat: count unknown", [n, field({ kind: "repeat", count: "t" }), n], "1\n1", 2, "t has not been read yet"],
  ["repeat: negative", [...repeat, n], "-1\n1", 2, "the number of cases cannot be negative"],
  ["string: other letters", [field({ kind: "string" })], "abC", 1, "“C” is outside the alphabet"],
  ["string: two tokens", [field({ kind: "string" })], "ab cd", 1, "expected one token, found several"],
  ["string: nothing", [field({ kind: "string" })], "\nab", 1, "expected a string, found a blank line"],
  ["blank: not blank", [n, field({ kind: "blank" })], "1\n2", 2, "expected a blank line"],
  ["more than the format", [n], "1\n\n2", 2, "there is content after the last line of the format"],
  ["a later case", [...repeat, field({ names: "x" })], "3\n1\n2\nz", 4, "x is not a whole number: “z”"],
])("names the first fault and its line: %s", (_, format, input, line, text) =>
  expect(validate(input, format)).toEqual({ ok: false, line, text: expect.stringContaining(text) }));

it("asks for a length to be read before the line that uses it", () => {
  const [n, array] = [field({ names: "n" }), field({ kind: "array", count: "n" })];
  expect(verifyFormat([n, array])).toEqual([]);
  expect(verifyFormat([array, n])).toEqual([{ where: "line 1", text: "n is not read before this line — read it on a line above" }]);
});
