import { RichText } from "../ui";
import { sampleResolve } from "@/lib/labs";
import { parseProse, type ProseMode } from "@/lib/prose";

/**
 * Source and what a reader gets from it, as one box split by a rule: the same
 * parser and renderer a published page uses, so the two halves cannot disagree.
 * Side by side once its container has room for both, stacked before that.
 */
export function Specimen({ src, mode }: { src: string; mode: ProseMode }) {
  return (
    <div className="smp">
      <pre className="mono smp__src">{src}</pre>
      <div className="smp__out">
        <RichText blocks={parseProse(src, mode, sampleResolve)} />
      </div>
    </div>
  );
}
