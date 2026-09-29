import { Fetching } from "@/components/ui";
import { ProblemTable } from "@/components/ProblemTable";
import { PROBLEMS } from "@/lib/content";

export const metadata = { title: "Problemset — AncientOJ" };

/** The archive. Filters, sort and the column switches live in the query string. */
export default function ProblemsetPage() {
  return (
    <Fetching label={`Opening the archive · ${PROBLEMS.length} problems`}>
      <ProblemTable />
    </Fetching>
  );
}

