"use client";

import { BarLink, Segmented } from "../ui";
import { DESIGNS, type DesignId } from "./designs";
import { Focus } from "./Focus";
import { Ledger } from "./Ledger";
import { Pipeline } from "./Pipeline";
import { Sentence } from "./Sentence";
import { Tidied } from "./Tidied";
import { Wall } from "./Wall";
import { SCENES, useBench, type Bench, type Scene } from "./model";
import { useUrlState } from "@/lib/urlstate";
import "./prototypes.css";

const PAGES: Record<Exclude<DesignId, "tidied">, (p: { b: Bench }) => React.ReactNode> = { ledger: Ledger, pipeline: Pipeline, sentence: Sentence, focus: Focus, wall: Wall };
const SAYS: Record<Scene, string> = { passing: "all pass", failing: "some fail", forty: "40 tests" };

/** One prototype, with the strip at the foot that goes between them and is part of none. */
export function Prototype({ id }: { id: DesignId }) {
  const { get, set } = useUrlState();
  const wanted = get("set") as Scene;
  const scene = SCENES.includes(wanted) ? wanted : "passing";
  if (id === "tidied") {
    const today = get("as") === "today";
    return (
      <main className="tdy-page">
        <Kept key={scene} scene={scene} today={today} />
        <aside className="pt-switch" aria-label="Prototypes">
          <BarLink href="/prototypes">what changed</BarLink>
          <Segmented options={["today", "tidied"] as const} value={today ? "today" : "tidied"} onChange={(v) => set({ as: v === "today" ? v : null })} />
          <Segmented options={SCENES} value={scene} label={(s) => SAYS[s]} onChange={(s) => set({ set: s === "passing" ? null : s })} />
        </aside>
      </main>
    );
  }
  return (
    <main className="pt" data-design={id}>
      <Page key={scene} id={id} scene={scene} />
      <aside className="pt-switch" aria-label="Prototypes">
        <BarLink href="/prototypes">what changed</BarLink>
        <Segmented options={DESIGNS.map((d) => d.id)} value={id} label={(d) => d}
          href={(d) => `/prototypes/${d}${scene === "passing" ? "" : `?set=${scene}`}`} />
        <Segmented options={SCENES} value={scene} label={(s) => SAYS[s]} onChange={(s) => set({ set: s === "passing" ? null : s })} />
      </aside>
    </main>
  );
}

/** One set of tests under both, so going from one to the other keeps the test that is open and what was done to it. */
const Kept = ({ scene, today }: { scene: Scene; today: boolean }) => <Tidied b={useBench(scene)} today={today} />;

function Page({ id, scene }: { id: Exclude<DesignId, "tidied">; scene: Scene }) {
  const Design = PAGES[id];
  return <Design b={useBench(scene)} />;
}
