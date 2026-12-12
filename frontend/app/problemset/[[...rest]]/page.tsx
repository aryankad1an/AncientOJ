import { UnderConstruction } from "@/components/UnderConstruction";

export const metadata = { title: "Problemset — AncientOJ" };

/** Any address under the section says the same, so links already handed out still land. */
export const generateStaticParams = () => [{ rest: [] }];

export default function ProblemsetPage() {
  return <UnderConstruction section="Problemset" />;
}
