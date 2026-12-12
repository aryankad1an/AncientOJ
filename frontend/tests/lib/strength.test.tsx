import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { STRONG, loadChecker, useStrength, weakness } from "@/lib/strength";

const slow = { timeout: 5000 };
const strength = async (password: string, about: string[] = []) => {
  const { result } = renderHook(() => useStrength(password, about));
  await waitFor(() => expect(result.current.state).not.toBe("checking"), slow);
  return result.current;
};

describe("password strength", () => {
  it("is nothing to say about nothing, and short is short", async () => {
    expect(await strength("")).toEqual({ state: "empty" });
    expect(await strength("1234567")).toEqual({ state: "short" });
    expect(weakness({ state: "short" })).toBe("8 characters or more");
  });

  it.each([
    ["12345678", /heavily used/i],
    ["password1", /./],
    ["qwertyuiop", /./],
    ["leeann12", /names and surnames/i],
    ["asdfghjkl;", /rows of keys/i],
    ["aaaaaaaaaa", /./],
    ["abcdefghij", /./],
    ["01/02/1990", /./],
  ])("finds %j easy to guess, and says why", async (password, why) => {
    const s = await strength(password);
    expect(s.state).toBe("weak");
    const said = weakness(s)!;
    expect(said).toMatch(/^too easy to guess\. /);
    expect(said).toMatch(why);
  });

  it.each(["plum violin quarry", "correct horse", "Tr0ub4dor&3x", "violin quarry plum ".repeat(6)])(
    "finds %j hard enough",
    async (password) => {
      expect(await strength(password)).toEqual({ state: "strong" });
    },
  );

  it("holds what is known of the person against them", async () => {
    expect((await strength("quarrytoad7")).state).toBe("strong");
    expect((await strength("quarrytoad7", ["quarrytoad"])).state).toBe("weak");
  });

  it("refuses below the API's score", async () => {
    const check = await loadChecker();
    expect(STRONG).toBe(3);
    expect(check("12345678", []).score).toBeLessThan(STRONG);
    expect(check("plum violin quarry", []).score).toBeGreaterThanOrEqual(STRONG);
  });

  it("loads its dictionaries once", async () => {
    expect(loadChecker()).toBe(loadChecker());
  });
});
