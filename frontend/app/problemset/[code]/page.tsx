import { notFound } from "next/navigation";
import { ProblemView } from "@/components/ProblemView";
import { PROBLEMS, findProblem, problemSlug } from "@/lib/content";

type Params = { params: Promise<{ code: string }> };

/** Every problem in the archive is a static page; there is nothing per-request. */
export function generateStaticParams() {
  return PROBLEMS.map((p) => ({ code: problemSlug(p.code) }));
}

export async function generateMetadata({ params }: Params) {
  const { code } = await params;
  const problem = findProblem(code);
  if (!problem) return { title: "Not found — AncientOJ" };
  return {
    title: `${problem.code.replace("AOJ-", "")} · ${problem.title} — AncientOJ`,
  };
}

export default async function ProblemPage({ params }: Params) {
  const { code } = await params;
  const problem = findProblem(code);
  if (!problem) notFound();
  return <ProblemView problem={problem} />;
}
