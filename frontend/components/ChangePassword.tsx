"use client";

import { useState } from "react";
import { NewPasswordRow, passwordProblem } from "./AccountFields";
import { BarButton, ErrorBox, FormFoot, FormGrid, FormRow, PasswordField, toast } from "./ui";
import { api, statusOf } from "@/lib/api";
import type { Profile } from "@/lib/content";
import { useSend } from "@/lib/session";
import { SHORTEST, useStrength } from "@/lib/strength";

/** The fields by name, as what is wrong names them. */
const CURRENT = "Current password";
const NEW = "New password";
const AGAIN = "Confirm new password";
type Field = typeof CURRENT | typeof NEW;

/** Typed again, and not what was chosen: wrong once it stops being a start of it. */
export const mismatch = (chosen: string, again: string) =>
  again !== "" && (again.length >= chosen.length ? again !== chosen : !chosen.startsWith(again));

/**
 * A new password for your own account, given the one you have. Every other
 * browser signed in as you is signed out; this one stays in.
 */
export function ChangePassword({ profile: p, onDone }: { profile: Profile; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const strength = useStrength(next, [p.username, p.firstName, p.lastName]);
  const { busy, error, send } = useSend();
  /** the field the API's last refusal was about: 403 the current one, 422 the new */
  const [refused, setRefused] = useState<Field | null>(null);

  /** what is wrong, said once in the box; a field it names is edged. Whether the
   *  new one is the password you have is the API's to say: only it knows, and what
   *  is in the current box may be a password manager's guess. */
  const problems = [
    passwordProblem(strength, NEW),
    mismatch(next, again) && { on: AGAIN, text: "does not match the new password" },
    error && { on: refused ?? undefined, text: error.replace(/^(new|password): /, "") },
  ];
  /** not wrong, only not finished: the button waits, and says for what when it is pointed at */
  const blocked = current === "" ? "enter the password you have"
    : next === "" ? "choose a new password"
      : strength.state === "short" ? `the new password needs ${SHORTEST} characters or more`
        : passwordProblem(strength)?.text ?? (again !== next &&
          (again === "" ? "type the new password again" : "the new password and the one typed again differ"));

  const save = () => {
    if (blocked) return;
    send(async () => {
      try {
        await api.changePassword({ current, new: next });
      } catch (e) {
        const status = statusOf(e);
        setRefused(status === 403 ? CURRENT : status === 422 ? NEW : null);
        throw e;
      }
      toast("Password changed");
      onDone();
    });
  };

  return (
    <form
      className="edit"
      aria-label="Change password"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {/* which account this is for, read by password managers and nobody else */}
      <input type="text" name="username" autoComplete="username" value={p.username} readOnly hidden />
      {/* what you have, and what you are choosing, as two groups that cannot be
          taken for one: a password manager filling one leaves the other alone */}
      <FormGrid legend="The password you have">
        <FormRow
          label={CURRENT}
          hint="the one you sign in with today"
          bad={Boolean(error) && refused === CURRENT}
        >
          <PasswordField
            value={current}
            onChange={setCurrent}
            name="current-password"
            autoComplete="current-password"
          />
        </FormRow>
      </FormGrid>
      <FormGrid legend="Your new password">
        <NewPasswordRow
          label={NEW}
          value={next}
          onChange={setNext}
          strength={strength}
          bad={Boolean(error) && refused === NEW}
        />
        <FormRow
          label={AGAIN}
          hint={again !== "" && again === next ? "matches" : "the new one again"}
          bad={mismatch(next, again)}
          live
        >
          <PasswordField
            value={again}
            onChange={setAgain}
            name="confirm-password"
            maxLength={128}
            autoComplete="new-password"
          />
        </FormRow>
      </FormGrid>
      <ErrorBox problems={problems} />
      <FormFoot note="other browsers will be signed out">
        <BarButton onClick={onDone}>cancel</BarButton>
        <BarButton on submit busy={busy} disabled={busy ? "your password is being changed" : blocked}>
          change password
        </BarButton>
      </FormFoot>
    </form>
  );
}
