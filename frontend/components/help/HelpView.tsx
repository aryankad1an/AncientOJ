import { Guide } from "./Guide";
import { Reference } from "./Reference";
import { ProblemWalkthrough } from "./ProblemWalkthrough";
import type { HelpTopic } from "@/lib/help";
import { SYNTAX } from "@/lib/labs";

/** One help page, under its name and the bar: its steps or its live examples. */
export function HelpView({ topic }: { topic: HelpTopic }) {
  return (
    <article>
      {topic.sections ? <Guide sections={topic.sections} /> : <Reference rows={SYNTAX[topic.syntax ?? ""] ?? []} />}
      {topic.id === "problems" && <ProblemWalkthrough />}
    </article>
  );
}
