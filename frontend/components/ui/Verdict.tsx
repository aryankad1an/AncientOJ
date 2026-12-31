import { verdictLabel, type VerdictCode } from "@/lib/content";
import { tip } from "./Tip";

const QUIET: VerdictCode[] = ["EX", "RUN", "SK"];

/** A verdict as its short code. Only a checked answer can be accepted. */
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
    <span className="vd mono" data-tone={tone} {...tip(!full && verdictLabel(code))}>
      <span className="vd__code">{code}</span>
      {full && <span className="vd__full">{verdictLabel(code)}</span>}
    </span>
  );
}
