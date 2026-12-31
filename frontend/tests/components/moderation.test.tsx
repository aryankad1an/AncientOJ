/** What keeps members safe from each other: links that say where they lead, and what an operator can do. */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BanMenu } from "@/components/BanMenu";
import { PostRow } from "@/components/PostRow";
import { Comments } from "@/components/ui/Comments";
import { RichText } from "@/components/ui/RichText";
import { Toaster } from "@/components/ui/Toast";
import { ApiError, api } from "@/lib/api";
import { parseMarkdown } from "@/lib/markdown";
import { button, comment, post, profile, reader, slide } from "../things";

describe("a link somebody wrote", () => {
  const link = (href: string) => {
    render(<RichText blocks={parseMarkdown(`[the editorial](${href})`)} />);
    return screen.getByRole("link", { name: /the editorial/ });
  };

  it("names a site we don't know before it opens it", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const to = link("https://evil.test/a?b=c");
    // where it leads can still be read and copied off the link itself
    expect(to).toHaveAttribute("href", "https://evil.test/a?b=c");
    expect(fireEvent.click(to)).toBe(false);
    const asked = within(screen.getByRole("dialog", { name: "This link leads to evil.test" }));
    expect(asked.getByText("https://evil.test/a?b=c")).toBeVisible();
    await userEvent.click(asked.getByRole("button", { name: "stay here" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(open).not.toHaveBeenCalled();
    // the middle button opens a link too
    expect(fireEvent(to, new MouseEvent("auxclick", { button: 1, bubbles: true, cancelable: true }))).toBe(false);
    await userEvent.click(button("open it"));
    expect(open).toHaveBeenCalledExactlyOnceWith("https://evil.test/a?b=c", "_blank", "noreferrer");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens a well-known site without asking", () => {
    const to = link("https://codeforces.com/blog");
    to.addEventListener("click", (e) => setTimeout(() => e.preventDefault()));
    fireEvent.click(to);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("leaves the entry it is in as it was, whatever is pressed in the question", async () => {
    const fold = vi.fn();
    render(<PostRow post={post({ body: "[here](https://evil.test)" })} open onToggle={fold} />);
    fireEvent.click(await screen.findByRole("link", { name: /here/ }));
    await userEvent.click(screen.getByText("https://evil.test"));
    await userEvent.click(button("stay here"));
    expect(fold).not.toHaveBeenCalled();
  });
});

describe("an operator", () => {
  const op = () => reader(profile({ username: "opal", operator: true }));

  it("deletes somebody's comment, and is not offered to change it", async () => {
    op();
    vi.spyOn(api, "thread").mockResolvedValue([comment()]);
    const remove = vi.spyOn(api, "deleteComment").mockResolvedValue(true as never);
    render(<Comments entry="AOJ-T900" count={1} />);
    await userEvent.click(button("1 comment"));
    await screen.findByText("A remark.");
    expect(screen.queryByRole("button", { name: "edit" })).toBeNull();
    await userEvent.click(button("delete"));
    expect(screen.getByText("Delete bob’s comment?")).toBeVisible();
    await slide("delete");
    expect(remove).toHaveBeenCalledWith("1");
  });

  it("bans somebody and deletes what they wrote, by a slide", async () => {
    op();
    const ban = vi.spyOn(api, "ban").mockResolvedValue(profile());
    render(<><BanMenu profile={profile({ username: "bob" })} /><Toaster /></>);
    await userEvent.click(button("admin"));
    await userEvent.click(screen.getByText("ban and delete everything"));
    expect(screen.getByText("Ban bob and delete everything?")).toBeVisible();
    expect(ban).not.toHaveBeenCalled();
    await slide("delete");
    expect(ban).toHaveBeenCalledExactlyOnceWith("bob", true);
    expect(await screen.findByText("bob is banned, and what they wrote is deleted")).toBeVisible();
  });

  it("lifts a ban, and says when it could not be done", async () => {
    op();
    vi.spyOn(api, "liftBan").mockRejectedValue(new ApiError(403, "only an operator can do that"));
    render(<BanMenu profile={profile({ username: "bob", banned: true })} />);
    await userEvent.click(button("admin"));
    await userEvent.click(screen.getByText("unban"));
    await waitFor(() => expect(screen.getByText("only an operator can do that")).toBeVisible());
  });

  it("is the only one shown the menu", () => {
    reader(profile());
    const { container } = render(<BanMenu profile={profile({ username: "bob" })} />);
    expect(container).toBeEmptyDOMElement();
  });
});
