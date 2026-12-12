import { AlertsView } from "@/components/Inbox";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import type { AlertPage } from "@/lib/api";
import { read, readMe } from "@/lib/server";

export const metadata = { title: "Inbox — AncientOJ" };

export default async function InboxPage() {
  const me = await readMe();
  if (me === null) return <SignInFirst next="/inbox">Sign in to see your inbox.</SignInFirst>;
  const page = me && (await read<AlertPage>("/inbox"));
  return page ? <AlertsView page={page} /> : <Unreachable />;
}
