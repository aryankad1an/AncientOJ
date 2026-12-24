/** What the labs service says still stands between a project and publishing. */
"use client";

import { useEffect, useState } from "react";
import { labs, type Readiness, type Stored } from "./api";
import type { SaveState } from "./store";

/** How long a project has to stand still before it is checked. */
const CHECK_AFTER = 300;

/**
 * Asked again whenever a saved revision or a build changes the answer. The
 * last report stays up while it is, and `fresh` says whether it is about the
 * project as it now stands.
 */
export function useReadiness(project: Stored, save: SaveState, running: boolean) {
  const { id, revision, files } = project;
  const [got, setGot] = useState<{ report: Readiness; revision: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(0);
  const settled = save === "saved" && !running;

  useEffect(() => {
    if (!settled) return;
    let live = true;
    const timer = setTimeout(() => {
      labs.readiness(id).then(
        (report) => {
          if (!live) return;
          setGot({ report, revision });
          setFailed(false);
        },
        () => {
          if (!live) return;
          setGot(null);
          setFailed(true);
        },
      );
    }, CHECK_AFTER);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, revision, files, settled, asked]);

  return {
    report: got?.report ?? null,
    fresh: settled && got?.revision === revision,
    failed,
    retry: () => {
      setFailed(false);
      setAsked((n) => n + 1);
    },
  };
}

export type Checks = ReturnType<typeof useReadiness>;
