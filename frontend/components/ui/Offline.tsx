"use client";

import { useOffline } from "next/offline";

/** Says there is no connection, for as long as there is none. The layout holds the only one. */
export function Offline() {
  if (!useOffline()) return null;
  return <p className="offline" role="status">No connection. A page you open now comes up once you’re back online.</p>;
}
