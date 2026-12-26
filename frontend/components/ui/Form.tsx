"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { BarButton } from "./BarButton";
import { useReadOnly } from "./ReadOnly";
import { tip } from "./Tip";
import { cx } from "@/lib/cx";
import { useCopy } from "@/lib/clipboard";

/**
 * The fields every form is built from. A row wraps its control in the `label`,
 * which is why no control here takes an id.
 */
export function FormRow({
  label,
  hint,
  as = "label",
  bad = false,
  live = false,
  children,
}: {
  label: string;
  /** the rule, the unit, or why the field matters — never a repeat of the label */
  hint?: ReactNode;
  /** `group` for a control a `label` cannot own — a menu is a button, not an input */
  as?: "label" | "group";
  /** what is in it would be refused: the field is edged in the accent */
  bad?: boolean;
  /** the hint answers what is typed, so a screen reader hears it change */
  live?: boolean;
  children: ReactNode;
}) {
  const inside = (
    <>
      <span className="mono dim">{label}</span>
      {children}
      {(hint || live) && (
        <span className="mono dim frm__hint" aria-live={live ? "polite" : undefined}>
          {hint}
        </span>
      )}
    </>
  );

  return as === "label" ? (
    <label className="frm__row" data-bad={bad || undefined}>
      {inside}
    </label>
  ) : (
    <div className="frm__row" role="group" aria-label={label} data-bad={bad || undefined}>
      {inside}
    </div>
  );
}

/**
 * A stack of rows. `cols` puts short fields side by side once there is room.
 * `legend` makes the stack a group of its own, named and ruled off from the
 * rest, for fields that must not be mistaken for each other.
 */
export function FormGrid({
  cols = false,
  legend,
  children,
}: {
  cols?: boolean;
  legend?: string;
  children: ReactNode;
}) {
  const grid = <div className={cx("frm", cols && "frm--cols")}>{children}</div>;
  if (!legend) return grid;
  return (
    <fieldset className="frm__set">
      <legend className="mono frm__legend">{legend}</legend>
      {grid}
    </fieldset>
  );
}

type TextProps = {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /** `mono` for anything stored verbatim: a slug, a code, a line of notation */
  variant?: "text" | "mono";
  autoFocus?: boolean;
  maxLength?: number;
};

/** An example of what to type would read as what was typed, where nobody can type. */
const EMPTY = { placeholder: "" };

export function TextField({
  value,
  onChange,
  onEnter,
  variant = "text",
  ...rest
}: TextProps & {
  type?: "text" | "password";
  inputMode?: "numeric";
  /** what a password manager goes by */
  name?: string;
  autoComplete?: string;
  autoCapitalize?: string;
  required?: boolean;
  minLength?: number;
  /** what Enter does in a field that is finished by it, like a rename */
  onEnter?: () => void;
}) {
  const locked = useReadOnly();
  return (
    <input
      readOnly={!!locked}
      {...tip(locked)}
      className={cx("frm__in", variant === "mono" && "frm__in--mono")}
      spellCheck={variant !== "mono"}
      autoCorrect="off"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (onEnter && e.key === "Enter" && !e.nativeEvent.isComposing) onEnter();
      }}
      {...rest}
      {...(locked && EMPTY)}
    />
  );
}

/**
 * A password, hidden until it is asked to be seen. It is set in mono, which
 * tells l from 1, and which keeps a spelling checker from reading what is shown.
 */
export function PasswordField(
  props: Pick<TextProps, "value" | "onChange" | "maxLength"> & {
    name?: string;
    autoComplete: "current-password" | "new-password";
  },
) {
  const [shown, setShown] = useState(false);
  const box = useRef<HTMLSpanElement>(null);

  // sent hidden, so a browser never remembers it among ordinary text
  useEffect(() => {
    const form = box.current?.closest("form");
    const hide = () => setShown(false);
    form?.addEventListener("submit", hide);
    return () => form?.removeEventListener("submit", hide);
  }, []);

  return (
    <span className="frm__join" ref={box}>
      <TextField
        {...props}
        type={shown ? "text" : "password"}
        variant="mono"
        autoCapitalize="none"
      />
      <BarButton
        onClick={() => setShown((s) => !s)}
        title={shown ? "hide the password" : "show the password"}
      >
        {shown ? "hide" : "show"}
      </BarButton>
    </span>
  );
}

export function TextArea({
  rows = 4,
  variant = "text",
  value,
  onChange,
  ...rest
}: TextProps & { rows?: number }) {
  const locked = useReadOnly();
  return (
    <textarea
      readOnly={!!locked}
      {...tip(locked)}
      className={cx("frm__in frm__in--area", variant === "mono" && "frm__in--mono")}
      spellCheck={variant !== "mono"}
      // underlined, never changed: autocorrect would make a lone "i" an "I"
      autoCorrect="off"
      rows={rows}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      {...rest}
      {...(locked && EMPTY)}
    />
  );
}

/**
 * A value the form states rather than asks for — a derived code, an address.
 * It is the same field as `TextField`, box and height, only read-only and on
 * the recessed ground, so it lines up with the fields beside it. Focusing it
 * selects it, and `copy` puts a copy button against its edge.
 */
export function StaticField({ value, copy = false }: { value: string; copy?: boolean }) {
  const clip = useCopy(value);

  return (
    <span className="frm__join frm__fixed">
      <input
        className="frm__in frm__in--mono"
        readOnly
        value={value}
        onFocus={(e) => e.currentTarget.select()}
      />
      {copy && (
        <BarButton onClick={clip.copy} title="copy to the clipboard">
          {clip.done ? "copied" : "copy"}
        </BarButton>
      )}
    </span>
  );
}

/** A whole number with a unit. Typed as text so a half-finished entry is not rewritten under the cursor. */
export function NumberField({
  value,
  onChange,
  unit,
  min = 0,
}: {
  value: number;
  onChange: (v: number) => void;
  unit?: string;
  min?: number;
}) {
  const locked = useReadOnly();
  return (
    <span className="frm__num">
      <input
        readOnly={!!locked}
      {...tip(locked)}
        className="frm__in frm__in--mono"
        inputMode="numeric"
        value={Number.isFinite(value) ? String(value) : ""}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^0-9]/g, "");
          onChange(digits === "" ? min : Number(digits));
        }}
      />
      {unit && <span className="mono dim">{unit}</span>}
    </span>
  );
}

/** The foot of a form: a word about sending on the left, the buttons on the right. */
export function FormFoot({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return (
    <div className="frm__foot">
      <span className="mono dim">{note}</span>
      <span className="frm__acts">{children}</span>
    </div>
  );
}
