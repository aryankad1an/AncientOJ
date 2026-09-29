import { Fetching } from "@/components/ui";
import { EduIndex } from "@/components/EduIndex";
import { ARTICLES } from "@/lib/content";

export const metadata = { title: "Edu — AncientOJ" };

/** The concept index. Topic, level and sort live in the query string. */
export default function EduPage() {
  return (
    <Fetching label={`Opening the index · ${ARTICLES.length} entries`}>
      <EduIndex />
    </Fetching>
  );
}

