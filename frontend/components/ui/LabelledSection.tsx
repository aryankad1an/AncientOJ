import type { ReactNode } from "react";

/**
 * A section of a document: its name over its text, with a hairline above.
 */
export function LabelledSection({
  label,
  meta,
  children,
}: {
  label: string;
  /** a count or a short fact about the section, set after its name */
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="lsec">
      <h2 className="lsec__label mono">
        {label}
        {meta != null && <span className="lsec__meta">{meta}</span>}
      </h2>
      <div className="lsec__body">{children}</div>
    </section>
  );
}
