import { cache } from "react";
import { notFound } from "next/navigation";
import { ProblemView } from "@/components/ProblemView";
import { Unreachable } from "@/components/Unreachable";
import { read } from "@/lib/server";

type Params = { params: Promise<{ code: string }>; searchParams: Promise<{ version?: string | string[] }> };

// Metadata and the page share one request during this render.
const problemOf = cache((code: string, waiting: boolean) => read("problem", { code, waiting }));
/** The version that waits for approval is a page of its own, for those who may see it. */
const isWaiting = async (props: Params) => (await props.searchParams).version === "waiting";

export async function generateMetadata(props: Params) {
  const problem = await problemOf((await props.params).code, await isWaiting(props));
  return { title: `${problem ? problem.title : "Problemset"} — AncientOJ` };
}

/** A problem: its statement, and an editor beside it that the judge answers. */
export default async function ProblemPage(props: Params) {
  const { code } = await props.params;
  const [problem, posts] = await Promise.all([problemOf(code, await isWaiting(props)), read("problemPosts", { code })]);
  if (problem === null) notFound();
  if (!problem) return <Unreachable />;
  return <ProblemView problem={problem} posts={posts ?? undefined} />;
}
