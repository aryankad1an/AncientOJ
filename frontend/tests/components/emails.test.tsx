import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmEmail, ForgotForm, ResetPassword } from "@/components/MailedLink";
import { ProfileView } from "@/components/ProfileView";
import { Toaster } from "@/components/ui/Toast";
import { ApiError, api } from "@/lib/api";
import type { Profile } from "@/lib/content";
import { refreshes, router, visit } from "../navigation";
import { button, pageOf, profile, reader } from "../things";

const STRONG = "plum violin quarry";
const MAIL = "ann@x.test";
const field = (name: string) => screen.getByRole("textbox", { name: new RegExp(`^${name}`) });
const secret = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const edged = (el: HTMLElement) => el.closest(".frm__row")?.hasAttribute("data-bad");

describe("your email", () => {
  const open = async (over: Partial<Profile>, press: string) => {
    const p = profile(over);
    reader(p);
    render(<><ProfileView profile={p} writing={pageOf([])} /><Toaster /></>);
    await userEvent.click(button(press));
  };

  it("is added with the password, and says where the link went", async () => {
    const change = vi.spyOn(api, "changeEmail").mockResolvedValue(profile({ newEmail: MAIL }));
    await open({}, "add an email");
    await userEvent.type(field("Email"), "ann@x");
    await userEvent.type(secret("current-password"), "mine");
    expect(button("save email")).toBeDisabled();
    await userEvent.type(field("Email"), ".test");
    await userEvent.click(button("save email"));
    expect(change).toHaveBeenCalledExactlyOnceWith({ email: MAIL, password: "mine" });
    expect(await screen.findByText(`A link is on its way to ${MAIL}`)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "ann" })).toBeInTheDocument();
    expect(refreshes()).toBe(1);
  });

  it("stays open when the password is wrong, and edges that field alone", async () => {
    vi.spyOn(api, "changeEmail").mockRejectedValue(new ApiError(403, "that is not your current password"));
    await open({ email: MAIL }, "change email");
    // the one there is needs no saving
    await userEvent.type(secret("current-password"), "a guess");
    expect(button("save email")).toBeDisabled();
    await userEvent.type(field("Email"), "x");
    await userEvent.click(button("save email"));
    await screen.findByText("that is not your current password");
    expect(edged(secret("current-password"))).toBe(true);
    expect(edged(field("Email"))).toBe(false);
  });

  it("is taken off by leaving it empty", async () => {
    const change = vi.spyOn(api, "changeEmail").mockResolvedValue(profile());
    await open({ email: MAIL }, "change email");
    await userEvent.clear(field("Email"));
    await userEvent.type(secret("current-password"), "mine");
    await userEvent.click(button("take it off"));
    expect(change).toHaveBeenCalledExactlyOnceWith({ email: "", password: "mine" });
    expect(await screen.findByText("Email taken off")).toBeInTheDocument();
  });

  it("can be mailed its link again while it waits, without the password", async () => {
    const again = vi.spyOn(api, "sendConfirmation").mockResolvedValue();
    await open({ newEmail: MAIL }, "confirm email");
    await userEvent.click(button("send the link again"));
    expect(again).toHaveBeenCalledOnce();
    expect(await screen.findByText(`A link is on its way to ${MAIL}`)).toBeInTheDocument();
  });
});

describe("a forgotten password", () => {
  it("is asked about by handle or email, and answered without saying who there is", async () => {
    const ask = vi.spyOn(api, "askReset").mockResolvedValue();
    render(<ForgotForm />);
    expect(button("mail me a link")).toBeDisabled();
    await userEvent.type(field("Handle or email"), " ann {Enter}");
    expect(ask).toHaveBeenCalledExactlyOnceWith("ann");
    expect(await screen.findByText(/^If ann has an account with a confirmed email/)).toBeInTheDocument();
  });
});

describe("a mailed link", () => {
  beforeEach(() => reader(null));

  it("sets a new password, typed twice, and goes home signed in", async () => {
    visit("/reset#abc");
    const look = vi.spyOn(api, "mailLink").mockResolvedValue({ kind: "reset", handle: "ann", email: MAIL });
    const reset = vi.spyOn(api, "resetPassword").mockResolvedValue(profile());
    render(<ResetPassword />);
    await screen.findByText("New password for ann");
    expect(look).toHaveBeenCalledExactlyOnceWith("abc");
    await userEvent.type(secret("new-password"), STRONG);
    await screen.findByText("strong enough");
    expect(button("change password")).toBeDisabled();
    await userEvent.type(secret("confirm-password"), `${STRONG}{Enter}`);
    expect(reset).toHaveBeenCalledExactlyOnceWith({ token: "abc", new: STRONG });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });

  it("confirms an email when pressed, not when opened", async () => {
    visit("/confirm#abc");
    vi.spyOn(api, "mailLink").mockResolvedValue({ kind: "confirm", handle: "ann", email: MAIL });
    const confirm = vi.spyOn(api, "confirmEmail").mockResolvedValue();
    render(<ConfirmEmail />);
    await screen.findByText(/^Use ann@x.test for ann/);
    expect(confirm).not.toHaveBeenCalled();
    await userEvent.click(button("confirm email"));
    expect(confirm).toHaveBeenCalledExactlyOnceWith("abc");
    expect(await screen.findByText(/^ann@x.test is confirmed/)).toBeInTheDocument();
  });

  it.each([
    ["is over", "/reset#abc", () => Promise.reject(new ApiError(404, "over"))],
    ["is for something else", "/reset#abc", async () => ({ kind: "confirm" as const, handle: "ann", email: MAIL })],
    ["has lost its end", "/reset", () => Promise.reject(new Error("not asked"))],
  ])("that %s leads to a new one", async (_, at, answer) => {
    visit(at);
    vi.spyOn(api, "mailLink").mockImplementation(answer);
    render(<ResetPassword />);
    expect(await screen.findByRole("link", { name: "ask for a new link" })).toHaveAttribute("href", "/forgot");
  });

  it("is not called over when nothing answered, and is asked about again", async () => {
    visit("/reset#abc");
    vi.spyOn(api, "mailLink")
      .mockRejectedValueOnce(new ApiError(0, "could not reach the server"))
      .mockResolvedValue({ kind: "reset", handle: "ann", email: MAIL });
    render(<ResetPassword />);
    await screen.findByText("could not reach the server");
    await userEvent.click(button("Try again"));
    expect(await screen.findByText("New password for ann")).toBeInTheDocument();
  });
});
