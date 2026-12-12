import { notFound, redirect } from "next/navigation";
import { ThreadView, chatHref } from "@/components/Inbox";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import type { ChatPage } from "@/lib/api";
import { read, readMe } from "@/lib/server";

type Params = { params: Promise<{ handle: string }> };

const handleOf = async ({ params }: Params) => decodeURIComponent((await params).handle);

export async function generateMetadata(props: Params) {
  return { title: `Messages with ${await handleOf(props)} — AncientOJ` };
}

/** A conversation with somebody, by their handle. Opening it reads it. */
export default async function ThreadPage(props: Params) {
  const handle = await handleOf(props);
  const me = await readMe();
  if (me === null) return <SignInFirst next={chatHref(handle)}>Sign in to see your messages.</SignInFirst>;
  // yourself has no conversation to show
  if (me && me.username.toLowerCase() === handle.toLowerCase()) redirect("/inbox/messages");
  const page = me && (await read<ChatPage>(`/messages/${encodeURIComponent(handle)}`));
  if (page === null) notFound();
  return page ? <ThreadView page={page} /> : <Unreachable />;
}
