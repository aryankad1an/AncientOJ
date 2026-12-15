import { Block, RichLine } from "../ui";
import { Reference } from "./Reference";
import { SYNTAX } from "@/lib/labs";
import { spans } from "@/lib/markdown";
import type { HelpTopic } from "@/lib/help";

/** One help page: what it is about, then every example, live. */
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

      <Reference rows={SYNTAX[topic.syntax] ?? []} />
    </article>
  );
}
