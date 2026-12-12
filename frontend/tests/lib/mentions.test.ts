import { describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { mentionAt, whoCouldBe } from "@/lib/mentions";

const at = (typed: string) => mentionAt(typed, typed.length);

describe("mentionAt", () => {
  it.each([
    ["@", { from: 0, typed: "" }],
    ["@ar", { from: 0, typed: "ar" }],
    ["hi @ar", { from: 3, typed: "ar" }],
    ["(@ar", { from: 1, typed: "ar" }],
    ["thanks,@a.b_c-d", { from: 7, typed: "a.b_c-d" }],
    ["line\n@x", { from: 5, typed: "x" }],
  ])("finds the mention in %j", (src, want) => {
    expect(at(src)).toEqual(want);
  });

  it.each(["", "ar", "mail@ar", "@@ar", "@ar ", "@a b", `@${"x".repeat(25)}`, "a_@x"])(
    "finds none in %j",
    (src) => {
      expect(at(src)).toBeNull();
    },
  );

  it("is not in the middle of a word", () => {
    expect(mentionAt("@arx", 3)).toBeNull();
    expect(mentionAt("@ar x", 3)).toEqual({ from: 0, typed: "ar" });
    expect(mentionAt("@ar.", 3)).toEqual({ from: 0, typed: "ar" });
  });
});

describe("whoCouldBe", () => {
  const aryan = { handle: "aryan", firstName: "Aryan", lastName: "", avatar: null };

  it("asks for the first few on an @ alone, and only once", async () => {
    const ask = vi.spyOn(api, "users").mockResolvedValue([aryan]);
    expect(await whoCouldBe("")).toEqual([aryan]);
    expect(await whoCouldBe("")).toEqual([aryan]);
    expect(ask).toHaveBeenCalledExactlyOnceWith("");
  });

  it("asks once a prefix, whatever its case", async () => {
    const ask = vi.spyOn(api, "users").mockResolvedValue([aryan]);
    expect(await whoCouldBe("Ar")).toEqual([aryan]);
    expect(await whoCouldBe("ar")).toEqual([aryan]);
    expect(ask).toHaveBeenCalledExactlyOnceWith("ar");
  });

  it("asks again after a failure", async () => {
    const ask = vi.spyOn(api, "users").mockRejectedValueOnce(new Error("down")).mockResolvedValue([aryan]);
    expect(await whoCouldBe("ar")).toEqual([]);
    expect(await whoCouldBe("ar")).toEqual([aryan]);
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
