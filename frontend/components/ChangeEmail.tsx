"use client";

import { useState } from "react";
import { EmailRow, emailUnfinished } from "./AccountFields";
import { BarButton, ErrorBox, FormFoot, FormGrid, FormRow, PasswordField, TextButton, toast } from "./ui";
import { api, statusOf } from "@/lib/api";
import type { Profile } from "@/lib/content";
import { useRefresh } from "@/lib/refresh";
import { setMe, useSend } from "@/lib/session";

const CURRENT = "Current password";
const mailed = (to: string) => `A link is on its way to ${to}`;

/**
 * The email a link goes to when the password is forgotten. Whoever has it can
 * get into the account, so changing it takes the password; a new one is not
 * used until the link mailed to it is opened.
 */
export function ChangeEmail({ profile: p, onDone }: { profile: Profile; onDone: () => void }) {
  const refresh = useRefresh();
  const had = p.newEmail ?? p.email ?? "";
  const [email, setEmail] = useState(had);
  const [password, setPassword] = useState("");
  const { busy, error, send } = useSend();
  /** what the API's last refusal was about: 403 the password, 422 the email */
  const [refused, setRefused] = useState<number>();
  const on = refused === 403 ? CURRENT : refused === 422 ? "Email" : undefined;

  const typed = email.trim();
  const blocked = typed === had ? (had ? "that is the email you gave" : "enter your email")
    : emailUnfinished(email) || (password === "" && "enter your password");

  const call = (work: () => Promise<void>) => send(async () => {
    try {
      await work();
    } catch (e) {
      setRefused(statusOf(e));
      throw e;
    }
  });

  const save = () => {
    if (blocked) return;
    call(async () => {
      const saved = await api.changeEmail({ email: typed, password });
      setMe(saved);
      toast(saved.newEmail ? mailed(saved.newEmail) : saved.email ? "Email saved" : "Email taken off");
      refresh();
      onDone();
    });
  };

  const again = () => call(async () => {
    await api.sendConfirmation();
    toast(mailed(p.newEmail!));
  });

  const hint = p.newEmail ? `not confirmed yet: open the link mailed to ${p.newEmail}`
    : p.email ? "confirmed; leave it empty to take it off"
      : "to sign in with, and for a link if you forget your password; nobody else sees it";

  return (
    <form
      className="edit"
      aria-label="Email"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <FormGrid>
        <EmailRow value={email} onChange={setEmail} hint={hint} bad={!!error && refused === 422} />
        <FormRow label={CURRENT} hint="the one you sign in with today" bad={!!error && refused === 403}>
          <PasswordField
            value={password}
            onChange={setPassword}
            name="current-password"
            autoComplete="current-password"
          />
        </FormRow>
      </FormGrid>
      <ErrorBox problems={[error && { on, text: error.replace(/^email: /, "") }]} />
      <FormFoot note={p.newEmail
        ? <TextButton onClick={again}>send the link again</TextButton>
        : "a new email is mailed a link to confirm it"}
      >
        <BarButton onClick={onDone}>cancel</BarButton>
        <BarButton on submit busy={busy} disabled={busy ? "one moment" : blocked}>
          {had && !typed ? "take it off" : "save email"}
        </BarButton>
      </FormFoot>
    </form>
  );
}
