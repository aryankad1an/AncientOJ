import { notFound } from "next/navigation";
import { SinglePost } from "@/components/SinglePost";
import { Unreachable } from "@/components/Unreachable";
import { read } from "@/lib/server";

export const metadata = { title: "Blog entry — AncientOJ" };

export default async function EntryPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^b[0-9]{1,9}$/.test(code)) notFound();
  const post = await read("post", { code });
  if (post === null) notFound();
  if (post === undefined) return <Unreachable />;
  return <SinglePost post={post} />;
}
