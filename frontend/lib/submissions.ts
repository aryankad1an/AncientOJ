"use client";

import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { call } from "./api";
import type { CaseData, Submission, SubmissionReport, SubmissionSummary } from "./judge";

type Page = { items: SubmissionSummary[]; next: string | null };
/** a numbered page of a profile's submissions */
type Pages = { items: SubmissionSummary[]; page: number; pages: number; total: number };
type Part = { source: string; report: SubmissionReport };
const detailKey = (id: string, part: keyof Part) => ["submission", id, part] as const;

export function useSubmission<K extends keyof Part>(id: string, part: K) {
  return useQuery({
    queryKey: detailKey(id, part),
    queryFn: () => call<Part[K]>("GET", `/submissions/${id}/${part}`),
    staleTime: Infinity,
    retry: false,
  });
}

/** The `n`th case of a submission (from 1), asked for once its row is first opened, then kept. */
export function useCase(id: string, n: number, enabled: boolean) {
  return useQuery({
    queryKey: ["submission", id, "case", n],
    queryFn: () => call<CaseData>("GET", `/submissions/${id}/cases/${n}`),
    enabled,
    staleTime: Infinity,
    retry: false,
  });
}

/** Where the whole input or answer of a submission's `n`th case downloads from. */
export const caseFileHref = (id: string, n: number, part: "input" | "answer") =>
  `/api/submissions/${id}/cases/${n}/${part}`;

export type HistoryState = ReturnType<typeof useHistory>;

/** The `page`th page of somebody's submissions, from 1, the latest first: each page its own request,
 * the one before staying on screen until the next is there. */
export function useProfileHistory(handle: string, page: number) {
  return useQuery({
    queryKey: ["submissions", handle, "page", page],
    queryFn: () => call<Pages>("GET", `/profiles/${encodeURIComponent(handle)}/submissions?page=${page}`),
    placeholderData: keepPreviousData,
    staleTime: 0,
    retry: false,
  });
}

/** The current member's submissions to one problem, older ones asked for below them. */
export function useHistory(handle: string | undefined, problem: string) {
  const client = useQueryClient();
  const key = ["submissions", handle, problem] as const;
  const path = "/problems/" + encodeURIComponent(problem);
  const query = useInfiniteQuery({
    queryKey: key,
    enabled: !!handle,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => call<Page>("GET", path + "/submissions" +
      (pageParam ? "?before=" + encodeURIComponent(pageParam) : "")),
    getNextPageParam: page => page.next,
    staleTime: 0,
    retry: false,
  });

  const publish = async (saved: Submission) => {
    await client.cancelQueries({ queryKey: key });
    const { source, cases, failedOn, ms, memoryKb, message, ...summary } = saved;
    client.setQueryData(detailKey(saved.id, "report"), { cases, failedOn, ms, memoryKb, message });
    client.setQueryData(detailKey(saved.id, "source"), source);
    client.setQueryData<InfiniteData<Page>>(key, old => {
      const pages = old?.pages ?? [{ items: [], next: null }];
      if (pages.some(page => page.items.some(row => row.id === saved.id))) return old;
      return {
        pages: [{ ...pages[0], items: [summary, ...pages[0].items] }, ...pages.slice(1)],
        pageParams: old?.pageParams ?? [null],
      };
    });
    void client.invalidateQueries({ queryKey: ["submissions", handle] });
  };

  return { query, publish, items: query.data?.pages.flatMap(page => page.items) ?? [] };
}
