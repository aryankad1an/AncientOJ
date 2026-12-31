import { notFound } from "next/navigation";
import { HelpView } from "@/components/help/HelpView";
import { HELP, helpTopic } from "@/lib/help";

type Params = { params: Promise<{ topic: string }> };

export function generateStaticParams() {
  return HELP.map((t) => ({ topic: t.id }));
}

export async function generateMetadata({ params }: Params) {
  const { topic } = await params;
  const found = helpTopic(topic);
  return found
    ? { title: `${found.label} — Help — AncientOJ`, description: found.blurb }
    : { title: "Not found — AncientOJ" };
}

export default async function HelpTopicPage({ params }: Params) {
  const { topic } = await params;
  const found = helpTopic(topic);
  if (!found) notFound();
  return <HelpView topic={found} />;
}
