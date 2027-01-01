"use client";

import { useQuery } from "@tanstack/react-query";
import { graph } from "./graphql/client";

/** Only check the problems actually visible in the list. */
export function useProblemHistory(handle: string | undefined, codes: string[]) {
  const scope = [...new Set(codes)].sort();
  return useQuery({
    queryKey: ["my-problems", handle, scope],
    queryFn: () => graph("problemStates", { codes: scope }),
    enabled: !!handle && scope.length > 0,
    staleTime: 0,
  });
}
