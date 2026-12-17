import { PostEditor } from "@/components/PostEditor";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import { readViewer } from "@/lib/server";

export const metadata = { title: "New entry — AncientOJ" };

export default async function NewEntryPage() {
  const me = await readViewer();
  if (me === undefined) return <Unreachable />;
  if (!me) return <SignInFirst next="/blog/new">Sign in to write an entry.</SignInFirst>;
  return <PostEditor handle={me.username} />;
}
