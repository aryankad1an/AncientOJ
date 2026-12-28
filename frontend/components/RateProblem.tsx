"use client";

import { useState } from "react";
import { BarButton, FormFoot, FormGrid, FormRow, Popover, Segmented, Spot, TextField, toast } from "./ui";
import { LEVELS, type FullProblem, type Level } from "@/lib/content";
import LIMITS from "@/data/limits.json";
import { api } from "@/lib/api";
import { useRefresh } from "@/lib/refresh";
import { useMe, useSend } from "@/lib/session";

const CHOICES: readonly Level[] = ["unrated", ...LEVELS];

/** An operator's word on how hard a problem is and what it is about. Nobody else sees it. */
export function RateProblem({ problem }: { problem: FullProblem }) {
  if (!useMe()?.operator) return null;
  return (
    <Spot name="staff-rate">
      <Popover
        width={520}
        align="end"
        arrow
        trigger={({ open, toggle }) => <BarButton expanded={open} onClick={toggle}>rate</BarButton>}
      >
        {(close) => <Rating problem={problem} close={close} />}
      </Popover>
    </Spot>
  );
}

function Rating({ problem, close }: { problem: FullProblem; close: () => void }) {
  const refresh = useRefresh();
  const { busy, error, send } = useSend();
  const [level, setLevel] = useState<Level>(problem.difficulty);
  const [tags, setTags] = useState(problem.tags.join(", "));
  const { most, length } = LIMITS.tags;
  const save = () =>
    send(async () => {
      await api.rateProblem(problem.code, level, tags.split(",").map((t) => t.trim()).filter(Boolean));
      toast("Level and tags saved");
      close();
      refresh();
    });
  return (
    <FormGrid>
      <FormRow label="Level" as="group">
        <Segmented options={CHOICES} value={level} onChange={setLevel} />
      </FormRow>
      <FormRow label="Tags" hint={error ?? `commas between them, ${most} at most`} bad={!!error} live>
        <TextField value={tags} onChange={setTags} onEnter={() => void save()} placeholder="graphs, two pointers"
          variant="mono" maxLength={most * (length + 2)} />
      </FormRow>
      <FormFoot>
        <BarButton on disabled={busy && "it is being saved"} onClick={() => void save()}>save</BarButton>
      </FormFoot>
    </FormGrid>
  );
}
