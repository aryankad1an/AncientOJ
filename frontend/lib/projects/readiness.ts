/** What the labs service says still stands between a project and publishing. */
"use client";

import { useEffect, useMemo, useState } from "react";
import { labs, type Readiness, type Stored } from "./api";
import type { SaveState } from "./store";

/**
 * Asked again whenever a save, a picture or a build changes the answer. The
 * last report stays up while it is, and `fresh` says whether it is about the
 * project as it now stands.
 */
export function useReadiness(project: Stored, save: SaveState, running: boolean) {
  const { id, revision, files } = project;
  const [got, setGot] = useState<{ report: Readiness; about: object } | null>(null);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(0);
  const settled = save === "saved" && !running;
  /* the project as it stands, new with whatever a report depends on: a build that ends settles it anew */
  const now = useMemo(() => ({ id, revision, files, settled }), [id, revision, files, settled]);

  useEffect(() => {
    if (!now.settled) return;
    let live = true;
    labs.readiness(now.id).then(
      (report) => {
        if (!live) return;
        setGot({ report, about: now });
        setFailed(false);
      },
      () => {
        if (!live) return;
        setGot(null);
        setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [now, asked]);

  return {
    report: got?.report ?? null,
    fresh: settled && got?.about === now,
    failed,
    retry: () => {
      setFailed(false);
      setAsked((n) => n + 1);
    },
  };
}

export type Checks = ReturnType<typeof useReadiness>;
