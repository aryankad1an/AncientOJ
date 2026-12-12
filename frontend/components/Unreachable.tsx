"use client";

import { useRouter } from "next/navigation";
import { BarButton, FeedEmpty } from "./ui";

/** What a page says when the API did not answer. */
export function Unreachable() {
  const router = useRouter();
  return (
    <FeedEmpty action={<BarButton onClick={() => router.refresh()}>try again</BarButton>}>
      The server could not be reached.
    </FeedEmpty>
  );
}
