"use client";

import { useTransition } from "react";
import { useRefresh } from "@/lib/refresh";
import { FeedFailed } from "./ui";

/** What a page says when the API did not answer. */
export function Unreachable() {
  const refresh = useRefresh();
  const [asking, ask] = useTransition();
  return <FeedFailed onRetry={() => ask(refresh)} busy={asking}>The server could not be reached.</FeedFailed>;
}
