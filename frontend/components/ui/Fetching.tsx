"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Loading } from "./Loading";
import { FETCH_MS } from "@/lib/fetching";

/**
 * Holds a section's loading state for as long as fetching it would take.
 *
 * On mount, not on every render: a tab, a filter and a sort all live in the
 * query string, and writing one is a navigation. Waiting on the server made
 * each of those cost a second, which is not what arriving at a section costs —
 * so the wait belongs to entering the section, and a query change leaves this
 * mounted and untouched.
 */
export function Fetching({ label, children }: { label: string; children: ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setReady(true), FETCH_MS);
    return () => clearTimeout(t);
  }, []);

  return ready ? <>{children}</> : <Loading label={label} />;
}
