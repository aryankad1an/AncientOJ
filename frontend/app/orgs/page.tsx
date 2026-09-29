import { Fetching } from "@/components/ui";
import { OrgDirectory } from "@/components/OrgDirectory";

export const metadata = { title: "Organisations — AncientOJ" };

export default function OrgsPage() {
  return (
    <Fetching label="Opening the directory">
      <OrgDirectory />
    </Fetching>
  );
}

