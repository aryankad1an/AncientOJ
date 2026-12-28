import { Block, RichLine } from "../ui";
import { Guide } from "./Guide";
import { Reference } from "./Reference";
import type { HelpTopic } from "@/lib/help";
import { SYNTAX } from "@/lib/labs";
import { spans } from "@/lib/markdown";

/** One help page: what it is about, then its steps or its live examples. */
export function HelpView({ topic }: { topic: HelpTopic }) {
  return (
    <article>
      <Block>
        <header className="phead">
          <span className="mono dim">help</span>
          <h1 className="h2 phead__title">{topic.label}</h1>
          <p className="hlp__blurb">
            <RichLine spans={spans(topic.blurb)} />
          </p>
        </header>
      </Block>

      {topic.sections ? <Guide sections={topic.sections} /> : <Reference rows={SYNTAX[topic.syntax ?? ""] ?? []} />}
    </article>
  );
}
