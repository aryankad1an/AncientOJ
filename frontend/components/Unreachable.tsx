"use client";

import { useTransition } from "react";
import { useRefresh } from "@/lib/refresh";
import { BarButton, FeedEmpty } from "./ui";

/** What a page says when the API did not answer. */
export function Unreachable() {
  const refresh = useRefresh();
  const [asking, ask] = useTransition();
  return (
    <FeedEmpty action={<BarButton onClick={() => ask(refresh)} busy={asking}>try again</BarButton>}>
      The server could not be reached.
    </FeedEmpty>
  );
}
