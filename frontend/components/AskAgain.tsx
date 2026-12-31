"use client";

import { useTransition } from "react";
import { useRefresh } from "@/lib/refresh";
import { FeedFailed } from "./ui";

/** Why a page could not be made, and a way to have it made again. */
export function AskAgain({ children }: { children: string }) {
  const refresh = useRefresh();
  const [asking, ask] = useTransition();
  return <FeedFailed onRetry={() => ask(refresh)} busy={asking}>{children}</FeedFailed>;
}
