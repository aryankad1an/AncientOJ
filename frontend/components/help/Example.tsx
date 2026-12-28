import { CodePane, DataPane } from "../ui";
import { Reads, Tries } from "./Tries";
import { languageById } from "@/lib/content";
import { readyCode, type Ready, type ReadyKind } from "@/lib/labs";

/** A default template beside what comes of it: what a script printed, which tests a validator finds valid, or what a checker accepts and refuses. */
export function Example({ kind, ready, lang }: { kind: ReadyKind; ready: Ready; lang: string }) {
  return (
    <div className="guide__pair" data-code>
      <CodePane label={languageById(lang).label} text={readyCode(kind, ready, lang)} numbered />
      {ready.tries && <Tries of={ready.tries} />}
      {ready.reads && <Reads of={ready.reads} />}
      {ready.prints && <DataPane label={`prints, with ${ready.prints.with}`} text={ready.prints.text} />}
    </div>
  );
}
