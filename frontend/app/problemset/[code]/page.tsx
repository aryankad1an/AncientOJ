import { notFound } from "next/navigation";
import { ProblemView } from "@/components/ProblemView";
import { Unreachable } from "@/components/Unreachable";
import type { FullProblem } from "@/lib/content";
import { read } from "@/lib/server";

type Params = { params: Promise<{ code: string }> };

const problemOf = async ({ params }: Params) =>
  read<FullProblem>(`/problems/${encodeURIComponent((await params).code)}`);

export async function generateMetadata(props: Params) {
  const problem = await problemOf(props);
  return { title: `${problem ? problem.title : "Problemset"} — AncientOJ` };
}

/** A problem: its statement, and an editor beside it that the judge answers. */
export default async function ProblemPage(props: Params) {
  const problem = await problemOf(props);
  if (problem === null) notFound();
  if (!problem) return <Unreachable />;
  return <ProblemView problem={problem} />;
}
