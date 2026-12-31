import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { useRefresh } from "@/lib/refresh";
import { router, visit } from "../navigation";

function Again() {
  const refresh = useRefresh();
  return <button onClick={refresh}>again</button>;
}

describe("useRefresh", () => {
  it("fetches the page again at the address as it is now, and never scrolls", async () => {
    visit("/blog?page=2");
    render(<Again />);
    // the address moved on without the router, as opening an entry does
    window.history.replaceState(null, "", "/blog?page=2&read=b001&read=b007#entry-b007");
    await userEvent.click(screen.getByRole("button", { name: "again" }));
    expect(router.replace).toHaveBeenCalledExactlyOnceWith("/blog?page=2&read=b001&read=b007#entry-b007", {
      scroll: false,
    });
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

/**
 * `router.refresh()` scrolls to the top whenever the address has changed
 * behind the router's back, which an open entry always has. Only a page that
 * is leaving anyway may use it; everything else goes through `useRefresh`.
 */
it("leaves router.refresh to the pages that go somewhere else straight after", () => {
  const root = join(__dirname, "../..");
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
  const using = ["app", "components", "lib"]
    .flatMap((d) => walk(join(root, d)))
    .filter((f) => /\.tsx?$/.test(f) && /\brouter\.refresh\(\)/.test(readFileSync(f, "utf8")))
    .map((f) => f.slice(root.length + 1))
    .sort();
  expect(using).toEqual([
    "components/MailedLink.tsx", "components/PostEditor.tsx", "components/ProfileView.tsx", "components/SignForm.tsx",
  ]);
});
