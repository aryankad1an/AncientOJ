"use client";

import { Field, Segmented, TextButton } from "../ui";
import { downloadCopy } from "./download";
import { choose, type Clash, type Side, type Stored } from "@/lib/projects";

const SIDES = ["mine", "theirs"] as const satisfies readonly Side[];

/**
 * What the setter and somebody else both changed. Picking a side shows it in
 * the sections below, and the other one is kept to go back to until the save.
 */
export function Clashes({ project, clashes }: { project: Stored; clashes: Clash[] }) {
  const by = project.savedBy ? `@${project.savedBy}` : "Somebody else";
  return (
    <div className="strip" role="alert">
      <span className="mono acc plain">
        {by} changed what you changed too. {clashes.every((c) => c.pick) ? "Save to keep what you picked." : "Pick whose to keep, then save."}
      </span>
      {clashes.map((c) => (
        <Field key={`${c.key}:${c.at}`} label={c.what}>
          <Segmented
            options={SIDES}
            value={c.pick ?? null}
            label={(side) => (side === "mine" ? "mine" : project.savedBy ? `${by}’s` : "theirs")}
            onChange={(side) => choose(project.id, c, side)}
          />
        </Field>
      ))}
      <TextButton onClick={() => downloadCopy(project)}>download my copy</TextButton>
    </div>
  );
}
