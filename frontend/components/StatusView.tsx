"use client";

import { useQuery } from "@tanstack/react-query";
import { graph, type Result } from "@/lib/graphql/client";
import { Block, DefList, SectionBar } from "./ui";

type Status = Result["status"];

const EVERY_MS = 15_000;

/** Each part, and what it means for a reader when it does not answer. */
const PARTS: { name: string; up: (s: Status | null) => boolean | null; down: string }[] = [
  { name: "Site", up: (s) => !!s, down: "accounts, problems and entries cannot be read or saved" },
  { name: "Judge", up: (s) => s && s.judge, down: "submissions are kept, and judged once it is back" },
  { name: "Labs", up: (s) => s && s.labs, down: "projects cannot be opened or saved" },
];

/** The parts the site runs on, asked again while the page is open. `first` is what the server was told, null for no answer. */
export function StatusView({ first }: { first: Status | null }) {
  const { data } = useQuery({
    queryKey: ["status"],
    // no answer is an answer here
    queryFn: () => graph("status", {}).catch(() => null),
    initialData: first,
    refetchInterval: EVERY_MS,
  });
  const well = data?.judge && data.labs;
  return (
    <main>
      <h1 className="sr-only">Status</h1>
      <SectionBar label="Status" meta={well ? "everything is running" : "something is down"} />
      <Block>
        <div role="status">
          <DefList
            rows={PARTS.map(({ name, up, down }) => {
              const ok = up(data);
              return [name, ok === null
                ? <span key={name} className="dim">not known while the site is down</span>
                : <span key={name} className="bld" data-ok={ok}>{ok ? "running" : `down: ${down}`}</span>];
            })}
          />
        </div>
      </Block>
    </main>
  );
}
