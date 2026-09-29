import { verdictLabel, type VerdictCode } from "@/lib/content";

const QUIET: VerdictCode[] = ["EX", "RUN"];

/** A verdict as its short code. Accepted takes the accent; running and executed go quiet. */
export function VerdictMark({
  code,
  full = false,
}: {
  code: VerdictCode;
  /** spell the verdict out beside the code */
  full?: boolean;
}) {
  const tone = code === "AC" ? "ok" : QUIET.includes(code) ? "wait" : "bad";
  return (
    <span className="vd mono" data-tone={tone} title={verdictLabel(code)}>
      <span className="vd__code">{code}</span>
      {full && <span className="vd__full">{verdictLabel(code)}</span>}
    </span>
  );
}
