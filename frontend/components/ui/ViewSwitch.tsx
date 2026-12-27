"use client";

import { Segmented } from "./BarButton";
import { Field } from "./FilterBar";

export const WRITE_VIEWS = ["write", "preview"] as const;

export type WriteView = (typeof WRITE_VIEWS)[number];

/** Writing or reading back what is written: the one switch every writing box has. */
export function ViewSwitch({ value, onChange, spots }: {
  value: WriteView;
  onChange: (v: WriteView) => void;
  spots?: Partial<Record<WriteView, string>>;
}) {
  return (
    <Field label="View">
      <Segmented options={WRITE_VIEWS} value={value} onChange={onChange} spots={spots} />
    </Field>
  );
}
