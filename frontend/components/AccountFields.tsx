"use client";

import type { ReactNode } from "react";
import { FormRow, PasswordField, TextField, type Problem } from "./ui";
import type { HandleState } from "@/lib/handles";
import { SHORTEST, type Strength } from "@/lib/strength";

/** What is wrong with a handle, for the form's `ErrorBox`; the field is only edged. */
export const handleProblem = (check: HandleState): Problem | null =>
  check.state === "invalid" || check.state === "taken" ? { on: "Handle", text: check.reason } : null;

/** What is wrong with a password being chosen, for the form's `ErrorBox`. */
export const passwordProblem = (strength: Strength, on = "Password"): Problem | null =>
  strength.state === "weak" ? { on, text: strength.reason } : null;

/**
 * A handle, saying as it is typed whether it can be had. Why one cannot is said
 * by the form's `ErrorBox`; here the field is edged and the rule stays.
 */
export function HandleRow({
  value,
  onChange,
  check,
  hint,
  autoFocus,
  bad = false,
}: {
  value: string;
  onChange: (v: string) => void;
  check: HandleState;
  /** what the row says before anything is known */
  hint: string;
  autoFocus?: boolean;
  /** refused for a reason of the form's own, such as being left empty */
  bad?: boolean;
}) {
  const said: Record<HandleState["state"], ReactNode> = {
    empty: hint,
    yours: hint,
    unknown: hint,
    checking: "checking…",
    free: `${value.trim()} is free`,
    invalid: hint,
    taken: hint,
  };

  return (
    <FormRow
      label="Handle"
      hint={said[check.state]}
      bad={bad || check.state === "invalid" || check.state === "taken"}
      live
    >
      <TextField
        value={value}
        onChange={onChange}
        variant="mono"
        name="handle"
        autoComplete="username"
        autoCapitalize="none"
        maxLength={24}
        autoFocus={autoFocus}
      />
    </FormRow>
  );
}

/**
 * A password being chosen, saying how guessable it is. Why it is too easy is
 * said by the form's `ErrorBox`; here the field is edged and the rule stays.
 */
export function NewPasswordRow({
  label = "Password",
  value,
  onChange,
  strength,
  bad = false,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  strength: Strength;
  /** refused for a reason of the form's own, such as being the password you have */
  bad?: boolean;
}) {
  const rule = `${SHORTEST} characters or more; a few uncommon words work well`;
  const said: Record<Strength["state"], ReactNode> = {
    empty: rule,
    unknown: rule,
    short: `${SHORTEST} characters or more`,
    checking: "checking…",
    strong: "strong enough",
    weak: rule,
  };

  return (
    <FormRow label={label} hint={said[strength.state]} bad={bad || strength.state === "weak"} live>
      <PasswordField
        value={value}
        onChange={onChange}
        name="new-password"
        autoComplete="new-password"
        maxLength={128}
      />
    </FormRow>
  );
}
