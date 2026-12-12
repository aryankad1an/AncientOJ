"use client";

import { useRefresh } from "@/lib/refresh";
import { BarButton, FeedEmpty } from "./ui";

/** What a page says when the API did not answer. */
export function Unreachable() {
  const refresh = useRefresh();
  return (
    <FeedEmpty action={<BarButton onClick={() => refresh()}>try again</BarButton>}>
      The server could not be reached.
    </FeedEmpty>
  );
}
