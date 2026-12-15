import { ProblemTable } from "@/components/ProblemTable";
import { Unreachable } from "@/components/Unreachable";
import type { Problem } from "@/lib/content";
import { read } from "@/lib/server";

export const metadata = { title: "Problemset — AncientOJ" };

/** Every problem; the filters and the sort work on the page, and live in the address. */
export default async function ProblemsetPage() {
  const problems = await read<Problem[]>("/problems");
  if (!problems) return <Unreachable />;
  return <ProblemTable problems={problems} />;
}
