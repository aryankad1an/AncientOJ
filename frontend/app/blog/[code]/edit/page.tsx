import { notFound } from "next/navigation";
import { PostEditor } from "@/components/PostEditor";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import type { Post } from "@/lib/content";
import { read, readMe } from "@/lib/server";

export const metadata = { title: "Edit entry — AncientOJ" };

export default async function EditEntryPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^b\d+$/.test(code)) notFound();

  const [me, post] = await Promise.all([readMe(), read<Post>(`/posts/${code}`)]);
  if (me === undefined || post === undefined) return <Unreachable />;
  if (!me) return <SignInFirst next={`/blog/${code}/edit`}>Sign in to edit this entry.</SignInFirst>;
  if (!post || post.author !== me.username) notFound();
  return <PostEditor key={post.code} handle={me.username} entry={post} />;
}
