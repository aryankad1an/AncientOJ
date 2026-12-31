"use client";

import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { graph, type Result } from "./graphql/client";
import type { Submission, SubmissionReport, SubmissionSummary } from "./judge";

type Page = Result["mySubmissions"];

/** Saved, and still to be judged. */
export const isWaiting = (s: Pick<SubmissionSummary, "verdict">) => s.verdict === "RUN";
/** How soon a list is read again while something in it waits for its verdict: sooner while that is
 * new, and sooner still once the judge is at work on it, so that its tests are seen being done. */
const WAIT_MS = 3000, NEW_WAIT_MS = 1000, WORK_MS = 500, NEW_MS = 30_000;
const whileWaiting = (items: SubmissionSummary[] | undefined) => {
  const waiting = items?.filter(isWaiting) ?? [];
  if (!waiting.length) return false;
  if (waiting.some(s => s.progress)) return WORK_MS;
  return waiting.some(s => Date.now() - Date.parse(s.at) < NEW_MS) ? NEW_WAIT_MS : WAIT_MS;
};

type Part = { source: string; report: SubmissionReport };
const detailKey = (id: string, part: keyof Part) => ["submission", id, part] as const;

export function useSubmission<K extends keyof Part>(id: string, part: K) {
  return useQuery({
    queryKey: detailKey(id, part),
    queryFn: () =>
      (part === "source" ? graph("submissionSource", { id }) : graph("submissionReport", { id })) as Promise<Part[K]>,
    staleTime: part === "source" ? Infinity : 0,
    retry: false,
  });
}

/** The `n`th case of a submission (from 1), refresh on reopen because a rejudge can change its output. */
export function useCase(id: string, n: number, enabled: boolean) {
  return useQuery({
    queryKey: ["submission", id, "case", n],
    queryFn: () => graph("submissionCase", { id, n }),
    enabled,
    staleTime: 0,
    retry: false,
  });
}

/** The `page`th page of somebody's submissions, from 1, the latest first: each page its own request,
 * the one before staying on screen until the next is there. */
export function useProfileHistory(handle: string, page: number) {
  return useQuery({
    queryKey: ["submissions", handle, "page", page],
    queryFn: () => graph("profileSubmissions", { handle, page }),
    refetchInterval: ({ state }) => whileWaiting(state.data?.items),
    placeholderData: keepPreviousData,
    staleTime: 0,
    retry: false,
  });
}

/** The current member's submissions to one problem, older ones asked for below them. */
export function useHistory(handle: string | undefined, problem: string) {
  const client = useQueryClient();
  const key = ["submissions", handle, problem] as const;
  const query = useInfiniteQuery({
    queryKey: key,
    enabled: !!handle,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => graph("mySubmissions", { code: problem, before: pageParam ?? undefined }),
    getNextPageParam: page => page.next,
    refetchInterval: ({ state }) => whileWaiting(state.data?.pages.flatMap(page => page.items)),
    staleTime: 0,
    retry: false,
  });

  const publish = async (saved: Submission) => {
    await client.cancelQueries({ queryKey: key });
    const { source, cases, failedOn, ms, memoryKb, message, ...summary } = saved;
    if (!isWaiting(saved)) client.setQueryData(detailKey(saved.id, "report"), { cases, failedOn, ms, memoryKb, message });
    client.setQueryData(detailKey(saved.id, "source"), source);
    client.setQueryData<InfiniteData<Page>>(key, old => {
      const pages = old?.pages ?? [{ items: [], next: null }];
      // the list can have been read while it was still being judged
      if (pages.some(page => page.items.some(row => row.id === saved.id))) return old && {
        ...old, pages: pages.map(page => ({ ...page, items: page.items.map(row => row.id === saved.id ? summary : row) })),
      };
      return {
        pages: [{ ...pages[0], items: [summary, ...pages[0].items] }, ...pages.slice(1)],
        pageParams: old?.pageParams ?? [null],
      };
    });
    void client.invalidateQueries({ queryKey: ["submissions", handle] });
  };

  return { query, publish, items: query.data?.pages.flatMap(page => page.items) ?? [] };
}
