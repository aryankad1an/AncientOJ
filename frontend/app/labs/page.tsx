import { Fetching } from "@/components/ui";
import { Labs } from "@/components/labs";

export const metadata = { title: "Labs — AncientOJ" };

export default function LabsPage() {
  return (
    <Fetching label="Opening the lab">
      <Labs />
    </Fetching>
  );
}

