import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Votes, useVote } from "@/components/ui/Votes";
import { ApiError, api } from "@/lib/api";
import type { Tally } from "@/lib/content";
import { later, profile, reader } from "../things";

function Item({ item, path }: { item: Tally; path: string }) {
  const { tally, cast } = useVote(item, path);
  return <Votes tally={tally} onVote={cast} />;
}

const up = () => screen.getByRole("button", { name: /^Upvote/ });
const down = () => screen.getByRole("button", { name: /^Downvote/ });
/** "16 up, 3 down" with a star on the one this reader pressed */
const shown = () =>
  [up(), down()]
    .map((b) => b.textContent + (b.getAttribute("aria-pressed") === "true" ? "*" : ""))
    .join(" ");

// what was answered is remembered by path, so every test votes on something new
let n = 0;
let path: string;
beforeEach(() => {
  path = `/posts/test-${n++}`;
  reader(profile());
});

/** An API that keeps count, the way the real one does. */
function counting(start: Tally) {
  let now = start;
  return vi.spyOn(api, "vote").mockImplementation(async (_, vote) => {
    now = {
      up: now.up - Number(now.vote === 1) + Number(vote === 1),
      down: now.down - Number(now.vote === -1) + Number(vote === -1),
      vote,
    };
    return now;
  });
}

describe("a vote", () => {
  it("counts, changes over, and is taken back", async () => {
    const vote = counting({ up: 15, down: 3, vote: 0 });
    render(<Item item={{ up: 15, down: 3, vote: 0 }} path={path} />);
    expect(shown()).toBe("15 3");
    await userEvent.click(up());
    expect(shown()).toBe("16* 3");
    await userEvent.click(down());
    expect(shown()).toBe("15 4*");
    await userEvent.click(down());
    expect(shown()).toBe("15 3");
    expect(vote.mock.calls).toEqual([
      [path, 1],
      [path, -1],
      [path, 0],
    ]);
  });

  it("starts from the one already cast", async () => {
    counting({ up: 16, down: 3, vote: 1 });
    render(<Item item={{ up: 16, down: 3, vote: 1 }} path={path} />);
    expect(shown()).toBe("16* 3");
    await userEvent.click(up());
    expect(shown()).toBe("15 3");
  });

  it("shows before the API has answered", async () => {
    const answer = later<Tally>();
    vi.spyOn(api, "vote").mockReturnValue(answer.promise);
    render(<Item item={{ up: 1, down: 0, vote: 0 }} path={path} />);
    await userEvent.click(up());
    expect(shown()).toBe("2* 0");
    // others voted meanwhile
    await act(async () => answer.answer({ up: 9, down: 4, vote: 1 }));
    expect(shown()).toBe("9* 4");
  });

  it("goes back when it is refused", async () => {
    vi.spyOn(api, "vote").mockRejectedValue(new ApiError(500, "no"));
    render(<Item item={{ up: 1, down: 0, vote: 0 }} path={path} />);
    await userEvent.click(up());
    await waitFor(() => expect(shown()).toBe("1 0"));
    expect(window.location.pathname).toBe("/");
  });

  it("goes back to the last one that was kept", async () => {
    const vote = counting({ up: 1, down: 0, vote: 0 });
    render(<Item item={{ up: 1, down: 0, vote: 0 }} path={path} />);
    await userEvent.click(up());
    vote.mockRejectedValue(new ApiError(0, "down"));
    await userEvent.click(down());
    await waitFor(() => expect(shown()).toBe("2* 0"));
  });

  it("sends the last of several quick presses, and not those passed over", async () => {
    const first = later<Tally>();
    const vote = vi
      .spyOn(api, "vote")
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ up: 1, down: 1, vote: -1 });
    render(<Item item={{ up: 1, down: 0, vote: 0 }} path={path} />);
    await userEvent.click(up()); // 1, on its way
    await userEvent.click(up()); // 0
    await userEvent.click(down()); // -1
    expect(shown()).toBe("1 1*");
    await act(async () => first.answer({ up: 2, down: 0, vote: 1 }));
    expect(vote.mock.calls.map((c) => c[1])).toEqual([1, -1]);
    expect(shown()).toBe("1 1*");
  });
});

describe("somebody signed out", () => {
  it("goes to sign in, and nothing is sent", async () => {
    reader(null);
    const vote = vi.spyOn(api, "vote");
    render(<Item item={{ up: 1, down: 0, vote: 0 }} path={path} />);
    await userEvent.click(up());
    expect(window.location.pathname).toBe("/signin");
    expect([vote.mock.calls.length, shown()]).toEqual([0, "1 0"]);
  });

  it("goes to sign in when the session turns out to be over", async () => {
    vi.spyOn(api, "vote").mockRejectedValue(new ApiError(401, "sign in first"));
    render(<Item item={{ up: 1, down: 0, vote: 0 }} path={path} />);
    await userEvent.click(up());
    await waitFor(() => expect(window.location.pathname).toBe("/signin"));
    expect(shown()).toBe("1 0");
  });
});

describe("a page that says something else", () => {
  const was = { up: 15, down: 3, vote: 0 } as const;
  const voted = { up: 16, down: 3, vote: 1 } as const;

  it("is believed when it was fetched again", async () => {
    counting(was);
    const { rerender } = render(<Item item={was} path={path} />);
    await userEvent.click(up());
    rerender(<Item item={{ up: 20, down: 6, vote: 1 }} path={path} />);
    expect(shown()).toBe("20* 6");
  });

  it("is not when it is the old one, come back to", async () => {
    counting(was);
    const { unmount } = render(<Item item={was} path={path} />);
    await userEvent.click(up());
    unmount();
    render(<Item item={was} path={path} />);
    expect(shown()).toBe("16* 3");
  });

  it("is, when the vote was taken back since", async () => {
    counting(was);
    const first = render(<Item item={was} path={path} />);
    await userEvent.click(up());
    first.unmount();
    // fetched again, and taken back
    const second = render(<Item item={voted} path={path} />);
    await userEvent.click(up());
    expect(shown()).toBe("15 3");
    second.unmount();
    // fetched once more: it says what it said at the very start, and it is true
    const third = render(<Item item={was} path={path} />);
    expect(shown()).toBe("15 3");
    third.unmount();
    // while going back to the page from in between shows the vote gone
    render(<Item item={voted} path={path} />);
    expect(shown()).toBe("15 3");
  });

  it("is nothing to do with another reader, or another entry", async () => {
    counting(was);
    const { unmount } = render(<Item item={was} path={path} />);
    await userEvent.click(up());
    unmount();
    reader(profile({ username: "somebody_else" }));
    const other = render(<Item item={was} path={path} />);
    expect(shown()).toBe("15 3");
    other.unmount();
    reader(profile());
    render(<Item item={was} path={`${path}-other`} />);
    expect(shown()).toBe("15 3");
  });
});

it("is not for your own writing", async () => {
  const onVote = vi.fn();
  render(<Votes tally={{ up: 1, down: 0, vote: 0 }} onVote={onVote} own />);
  await userEvent.click(up());
  expect(up()).toBeDisabled();
  expect(onVote).not.toHaveBeenCalled();
});

it("prints a large count the same on the server and here", () => {
  render(<Votes tally={{ up: 12345, down: 0, vote: 0 }} onVote={() => {}} />);
  expect(up()).toHaveTextContent("12,345");
});
