"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { NewPasswordRow, passwordProblem } from "./AccountFields";
import { mismatch } from "./ChangePassword";
import { Door } from "./SignForm";
import { BarButton, BarLink, Block, FeedEmpty, FeedFailed, FormRow, Loading, PasswordField, SectionBar, TextField, toast } from "./ui";
import { api, reason, statusOf, type MailLink } from "@/lib/api";
import { setMe, useSend } from "@/lib/session";
import { SHORTEST, useStrength } from "@/lib/strength";

function Said({ title, action, children }: { title: string; action: ReactNode; children: ReactNode }) {
  return (
    <>
      <SectionBar label={title} />
      <Block><FeedEmpty action={action}>{children}</FeedEmpty></Block>
    </>
  );
}

const FORGOT = "Forgot your password?";

/** Asking for a link to choose a new password with. What it answers is the same whoever is asked about. */
export function ForgotForm() {
  const [who, setWho] = useState("");
  const [sent, setSent] = useState(false);
  const { busy, error, send } = useSend(true);

  if (sent) return (
    <Said
      title={FORGOT}
      action={
        <>
          <BarLink href="/signin" on>sign in</BarLink>
          <BarButton onClick={() => setSent(false)}>ask again</BarButton>
        </>
      }
    >
      If {who.trim()} has an account with a confirmed email, a link is on its way there. It works for 30 minutes. If
      nothing comes, look in your spam.
    </Said>
  );

  return (
    <Door
      title={FORGOT}
      onSubmit={() => who.trim() && send(async () => {
        await api.askReset(who.trim());
        setSent(true);
      })}
      problems={[error && { text: error }]}
      foot={
        <>
          <BarLink href="/signin">sign in instead</BarLink>
          <BarButton on submit busy={busy} disabled={busy ? "one moment" : !who.trim() && "enter your handle or email"}>
            mail me a link
          </BarButton>
        </>
      }
    >
      <FormRow label="Handle or email" hint="the link goes to the email your account has confirmed">
        <TextField value={who} onChange={setWho} variant="mono" name="handle" autoComplete="username"
          autoCapitalize="none" maxLength={254} autoFocus />
      </FormRow>
    </Door>
  );
}

const onHash = (fn: () => void) => {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
};

/**
 * What the token after the # in this page's address opens. It is there, and not
 * in the query, so that it is never in what the browser asks a server for.
 */
function Opened({ kind, title, children }: {
  kind: MailLink["kind"];
  title: string;
  children: (link: MailLink, token: string) => ReactNode;
}) {
  const token = useSyncExternalStore(onHash, () => window.location.hash.slice(1), () => null);
  const [found, setFound] = useState<{ token: string; link: MailLink | null; failed?: string }>();
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!token) return;
    let live = true;
    api.mailLink(token).then(
      (link) => live && setFound({ token, link }),
      (e) => live && setFound({ token, link: null, failed: [404, 422].includes(statusOf(e)!) ? undefined : reason(e) }),
    );
    return () => {
      live = false;
    };
  }, [token, tries]);

  const now = found?.token === token ? found : undefined;
  if (token === null || (token && !now)) return <><SectionBar label={title} /><Block><Loading /></Block></>;
  if (now?.failed) return (
    <>
      <SectionBar label={title} />
      <Block><FeedFailed retry="Try again" onRetry={() => setTries((n) => n + 1)}>{now.failed}</FeedFailed></Block>
    </>
  );
  if (now?.link?.kind !== kind) return (
    <Said
      title={title}
      action={kind === "reset" ? <BarLink href="/forgot" on>ask for a new link</BarLink>
        : <BarLink href="/profile" on>your profile</BarLink>}
    >
      This link has run out, or was used already.
      {kind === "confirm" && " Your profile can send you a new one."}
    </Said>
  );
  return children(now.link, token);
}

const RESET = "Choose a new password";

export const ResetPassword = () => (
  <Opened kind="reset" title={RESET}>
    {({ handle }, token) => <ResetForm key={token} handle={handle} token={token} />}
  </Opened>
);

/** A new password, given the link instead of the old one. It signs this browser in, and every other out. */
function ResetForm({ handle, token }: { handle: string; token: string }) {
  const router = useRouter();
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const strength = useStrength(next, [handle]);
  const { busy, error, send, leave } = useSend(true);

  const blocked = next === "" ? "choose a new password"
    : strength.state === "short" ? `the password needs ${SHORTEST} characters or more`
      : passwordProblem(strength)?.text ?? (again !== next && "type the new password again");

  return (
    <Door
      title={RESET}
      onSubmit={() => !blocked && send(async () => {
        const who = await api.resetPassword({ token, new: next });
        setMe(who);
        toast(`Password changed. Welcome back, ${who.username}`);
        leave(() => {
          router.replace("/");
          // pages already visited were fetched as nobody
          router.refresh();
        });
      })}
      problems={[
        passwordProblem(strength),
        mismatch(next, again) && { on: "Confirm password", text: "does not match the new password" },
        error && { text: error.replace(/^(new|password): /, "") },
      ]}
      note="other browsers will be signed out"
      foot={
        <BarButton on submit busy={busy} disabled={busy ? "your password is being changed" : blocked}>
          change password
        </BarButton>
      }
    >
      {/* which account this is for, read by password managers and nobody else */}
      <input type="text" name="username" autoComplete="username" value={handle} readOnly hidden />
      <NewPasswordRow label={`New password for ${handle}`} value={next} onChange={setNext} strength={strength} />
      <FormRow label="Confirm password" hint={again !== "" && again === next ? "matches" : "the new one again"}
        bad={mismatch(next, again)} live>
        <PasswordField value={again} onChange={setAgain} name="confirm-password" maxLength={128}
          autoComplete="new-password" />
      </FormRow>
    </Door>
  );
}

const CONFIRM = "Confirm your email";

export const ConfirmEmail = () => (
  <Opened kind="confirm" title={CONFIRM}>
    {(link, token) => <ConfirmForm key={token} {...link} token={token} />}
  </Opened>
);

/** Pressed, not done by the page opening: what checks mail for harm opens the links in it. */
function ConfirmForm({ handle, email, token }: MailLink & { token: string }) {
  const [done, setDone] = useState(false);
  const { busy, error, send } = useSend(true);

  if (done) return (
    <Said title={CONFIRM} action={<BarLink href="/profile" on>your profile</BarLink>}>
      {email} is confirmed. If {handle} ever forgets the password, a link goes there.
    </Said>
  );
  return (
    <Door
      title={CONFIRM}
      onSubmit={() => send(async () => {
        await api.confirmEmail(token);
        setDone(true);
      })}
      problems={[error && { text: error }]}
      foot={<BarButton on submit busy={busy} disabled={busy && "one moment"}>confirm email</BarButton>}
    >
      <p>Use {email} for {handle}’s account, to send a link if the password is forgotten?</p>
    </Door>
  );
}
