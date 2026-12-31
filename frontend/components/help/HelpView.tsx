import { Guide } from "./Guide";
import { HelpHead } from "./HelpHead";
import { NextGuide } from "./NextGuide";
import { Reference } from "./Reference";
import { HELP, type HelpTopic } from "@/lib/help";
import { SYNTAX } from "@/lib/labs";

/** One help page: what it is about, then its steps or its live examples, then the way to the pages beside it. */
export function HelpView({ topic }: { topic: HelpTopic }) {
  const at = HELP.indexOf(topic);
  const beside = (t: HelpTopic | undefined) => t && { id: t.id, label: t.label };
  return (
    <article>
      <HelpHead title={topic.label}>{topic.blurb}</HelpHead>
      {topic.sections ? <Guide sections={topic.sections} /> : <Reference rows={SYNTAX[topic.syntax ?? ""] ?? []} />}
      <NextGuide prev={beside(HELP[at - 1])} next={beside(HELP[at + 1])} />
    </article>
  );
}
