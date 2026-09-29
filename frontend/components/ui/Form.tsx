"use client";

import type { ReactNode } from "react";
import { BarButton } from "./BarButton";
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
  children,
}: {
  label: string;
  /** the rule, the unit, or why the field matters — never a repeat of the label */
  hint?: ReactNode;
  /** `group` for a control a `label` cannot own — a menu is a button, not an input */
  as?: "label" | "group";
  children: ReactNode;
}) {
  const inside = (
    <>
      <span className="mono dim">{label}</span>
      {children}
      {hint && <span className="mono dim frm__hint">{hint}</span>}
    </>
  );

  return as === "label" ? (
    <label className="frm__row">{inside}</label>
  ) : (
    <div className="frm__row" role="group" aria-label={label}>
      {inside}
    </div>
  );
}

/** A stack of rows. `cols` puts short fields side by side once there is room. */
export function FormGrid({ cols = false, children }: { cols?: boolean; children: ReactNode }) {
  return <div className={cx("frm", cols && "frm--cols")}>{children}</div>;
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

export function TextField({
  value,
  onChange,
  onEnter,
  variant = "text",
  ...rest
}: TextProps & {
  /** what Enter does in a field that is finished by it, like a rename */
  onEnter?: () => void;
}) {
  return (
    <input
      className={cx("frm__in", variant === "mono" && "frm__in--mono")}
      spellCheck={variant !== "mono"}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (onEnter && e.key === "Enter" && !e.nativeEvent.isComposing) onEnter();
      }}
      {...rest}
    />
  );
}

export function TextArea({
  rows = 4,
  variant = "text",
  value,
  onChange,
  ...rest
}: TextProps & { rows?: number }) {
  return (
    <textarea
      className={cx("frm__in frm__in--area", variant === "mono" && "frm__in--mono")}
      spellCheck={variant !== "mono"}
      rows={rows}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      {...rest}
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
    <span className="frm__fixed">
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
  return (
    <span className="frm__num">
      <input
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

/** The foot of a form: what is stopping it on the left, the buttons on the right. */
export function FormFoot({ note, children }: { note: ReactNode; children: ReactNode }) {
  return (
    <div className="frm__foot">
      <span className="mono dim">{note}</span>
      <span className="frm__acts">{children}</span>
    </div>
  );
}
