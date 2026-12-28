"use client";

import { BarLink, Segmented } from "../ui";
import { DESIGNS, type DesignId } from "./designs";
import { Focus } from "./Focus";
import { Ledger } from "./Ledger";
import { Pipeline } from "./Pipeline";
import { Sentence } from "./Sentence";
import { Wall } from "./Wall";
import { SCENES, useBench, type Bench, type Scene } from "./model";
import { useUrlState } from "@/lib/urlstate";
import "./prototypes.css";

const PAGES: Record<DesignId, (p: { b: Bench }) => React.ReactNode> = { ledger: Ledger, pipeline: Pipeline, sentence: Sentence, focus: Focus, wall: Wall };
const SAYS: Record<Scene, string> = { passing: "all pass", failing: "some fail", forty: "40 tests" };

/** One prototype, with the strip at the foot that goes between them and is part of none. */
export function Prototype({ id }: { id: DesignId }) {
  const { get, set } = useUrlState();
  const wanted = get("set") as Scene;
  const scene = SCENES.includes(wanted) ? wanted : "passing";
  return (
    <main className="pt" data-design={id}>
      <Page key={scene} id={id} scene={scene} />
      <aside className="pt-switch" aria-label="Prototypes">
        <BarLink href="/labs/prototypes">what changed</BarLink>
        <Segmented options={DESIGNS.map((d) => d.id)} value={id} label={(d) => d}
          href={(d) => `/labs/prototypes/${d}${scene === "passing" ? "" : `?set=${scene}`}`} />
        <Segmented options={SCENES} value={scene} label={(s) => SAYS[s]} onChange={(s) => set({ set: s === "passing" ? null : s })} />
      </aside>
    </main>
  );
}

function Page({ id, scene }: { id: DesignId; scene: Scene }) {
  const Design = PAGES[id];
  return <Design b={useBench(scene)} />;
}
