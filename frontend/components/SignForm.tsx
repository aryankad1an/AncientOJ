"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  BarButton,
  BarLink,
  Block,
  ErrorBox,
  FormFoot,
  FormGrid,
  FormRow,
  PasswordField,
  SectionBar,
  TextField,
  TextLink,
  toast,
} from "./ui";
import { EmailRow, HandleRow, NewPasswordRow, emailUnfinished, handleProblem, passwordProblem } from "./AccountFields";
import { api, reason, statusOf } from "@/lib/api";
import { remember, useHandleCheck } from "@/lib/handles";
import { signInHref, signUpHref } from "@/lib/nav";
import { setMe, useSend } from "@/lib/session";
import { SHORTEST, useStrength } from "@/lib/strength";

/** Signing in, and then back to wherever that was asked for. */
export function SignInForm({ next }: { next: string }) {
  const [handle, setHandle] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, enter } = useEntry(next);

  return (
    <Door
      title="Sign in"
      onSubmit={() => enter(() => api.signIn({ handle, password }))}
      problems={[error && { text: error }]}
      note={<TextLink href="/forgot">forgot your password?</TextLink>}
      foot={
        <>
          <BarLink href={signUpHref(next)}>create an account</BarLink>
          <BarButton on submit busy={busy} disabled={busy ? "signing you in"
            : handle.trim() === "" ? "enter your handle or email"
              : password === "" && "enter your password"}>
            sign in
          </BarButton>
        </>
      }
    >
      <FormRow label="Handle or email">
        <TextField
          value={handle}
          onChange={setHandle}
          variant="mono"
          name="handle"
          autoComplete="username"
          autoFocus
        />
      </FormRow>
      <FormRow label="Password">
        <PasswordField
          value={password}
          onChange={setPassword}
          name="password"
          autoComplete="current-password"
        />
      </FormRow>
    </Door>
  );
}

const EMPTY = { handle: "", firstName: "", lastName: "", password: "", email: "" };

/** A new account, signed in as soon as it is made. */
export function SignUpForm({ next }: { next: string }) {
  const [form, setForm] = useState(EMPTY);
  const { busy, error, enter } = useEntry(next);

  const field = (key: keyof typeof EMPTY) => ({
    value: form[key],
    onChange: (v: string) => setForm((f) => ({ ...f, [key]: v })),
    name: key,
  });

  const check = useHandleCheck(form.handle);
  const strength = useStrength(form.password, [form.handle, form.firstName, form.lastName]);

  /** what is wrong, said once in the box; a field it names is edged */
  const problems = [handleProblem(check), passwordProblem(strength), error && { text: error }];
  /** not wrong, only not finished: the button waits, and says for what when it is pointed at */
  const blocked = !form.handle.trim() ? "choose a handle"
    : handleProblem(check)?.text ?? (!form.firstName.trim() ? "enter your first name"
      : form.password === "" ? "choose a password"
        : strength.state === "short" ? `the password needs ${SHORTEST} characters or more`
          : passwordProblem(strength)?.text ?? emailUnfinished(form.email));

  /** what the API says of the handle is kept, so the field says it too */
  const signUp = async () => {
    try {
      const who = await api.signUp({ ...form, email: form.email.trim() });
      remember({ handle: who.username, available: false, reason: "that handle is taken" });
      return who;
    } catch (e) {
      if (statusOf(e) === 409)
        remember({ handle: form.handle, available: false, reason: reason(e) });
      throw e;
    }
  };

  return (
    <Door
      title="Create an account"
      onSubmit={() => !blocked && enter(signUp, true)}
      problems={problems}
      foot={
        <>
          <BarLink href={signInHref(next)}>sign in instead</BarLink>
          <BarButton on submit busy={busy} disabled={busy ? "your account is being made" : blocked}>
            create account
          </BarButton>
        </>
      }
    >
      <HandleRow
        value={form.handle}
        onChange={field("handle").onChange}
        check={check}
        hint="what you sign in with; letters, digits, dots, dashes and underscores"
        autoFocus
      />
      <FormRow label="First name">
        <TextField {...field("firstName")} autoComplete="given-name" maxLength={40} />
      </FormRow>
      <FormRow label="Last name">
        <TextField {...field("lastName")} autoComplete="family-name" maxLength={40} />
      </FormRow>
      <NewPasswordRow
        value={form.password}
        onChange={field("password").onChange}
        strength={strength}
      />
      <EmailRow
        value={form.email}
        onChange={field("email").onChange}
        hint="optional; to sign in with, and for a link if you forget your password"
      />
    </Door>
  );
}

/** Getting in, by either form. */
function useEntry(next: string) {
  const router = useRouter();
  const { busy, error, send, leave } = useSend(true);

  /** `made` is for a new account, which is said aloud; signing in is not */
  const enter = (call: () => ReturnType<typeof api.signIn>, made = false) =>
    send(async () => {
      const who = await call();
      setMe(who);
      if (made) toast(`Account created. Welcome, ${who.username}${who.newEmail ? ". Check your mail to confirm your email" : ""}`);
      leave(() => {
        router.replace(next);
        // pages already visited were fetched as nobody
        router.refresh();
      });
    });

  return { busy, error, enter };
}

/** The form of a page that is on the way in. */
export function Door({
  title,
  onSubmit,
  problems,
  note,
  foot,
  children,
}: {
  title: string;
  onSubmit: () => void;
  problems: ComponentProps<typeof ErrorBox>["problems"];
  note?: ReactNode;
  foot: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <SectionBar label={title} />
      <Block>
        <form
          className="door"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <FormGrid>{children}</FormGrid>
          <ErrorBox problems={problems} />
          <FormFoot note={note}>{foot}</FormFoot>
        </form>
      </Block>
    </>
  );
}
