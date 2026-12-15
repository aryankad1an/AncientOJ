import { Suspense } from "react";
import { Labs } from "@/components/labs";
import { Loading } from "@/components/ui";

export const metadata = { title: "Labs — AncientOJ" };

/** Any address under the section says the same, so links already handed out still land. */
export const generateStaticParams = () => [{ rest: [] }];

/** The page is the same for everybody; who is signed in, and the open project, are read in the browser. */
export default function LabsPage() {
  return (
    <Suspense fallback={<Loading label="Loading Labs" />}>
      <Labs />
    </Suspense>
  );
}
