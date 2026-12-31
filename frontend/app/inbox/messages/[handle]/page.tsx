import { notFound, redirect } from "next/navigation";
import { ThreadView } from "@/components/Inbox";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import { chatHref } from "@/lib/content";
import { handleOf, type HandleParams } from "@/lib/nav";
import { read, readViewer } from "@/lib/server";

export async function generateMetadata(props: HandleParams) {
  return { title: `Messages with ${await handleOf(props)} — AncientOJ` };
}

/** A conversation with somebody, by their handle. Opening it reads it. */
export default async function ThreadPage(props: HandleParams) {
  const handle = await handleOf(props);
  const me = await readViewer();
  if (me === null) return <SignInFirst next={chatHref(handle)}>Sign in to see your messages.</SignInFirst>;
  // yourself has no conversation to show
  if (me && me.username.toLowerCase() === handle.toLowerCase()) redirect("/inbox/messages");
  const page = me && (await read("openChat", { handle }));
  if (page === null) notFound();
  return page ? <ThreadView page={page} /> : <Unreachable />;
}
