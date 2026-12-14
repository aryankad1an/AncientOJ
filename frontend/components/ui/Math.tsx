import { renderMath } from "@/lib/tex";

/**
 * A formula, set by KaTeX. `display` sets it on its own line. KaTeX writes
 * MathML beside what is drawn, and a screen reader reads that.
 */
export function Math({ src, display = false }: { src: string; display?: boolean }) {
  return (
    <span
      className="mth"
      data-display={display || undefined}
      dangerouslySetInnerHTML={{ __html: renderMath(src, display) }}
    />
  );
}
