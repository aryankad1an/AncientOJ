import type { ReactNode } from "react";

/**
 * A section of a document whose name hangs in a column of its own beside the
 * text, with a hairline above. When its container is too narrow for two
 * columns, the name sits over the text instead.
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
