import { AlertsView } from "@/components/Inbox";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import { read } from "@/lib/server";

export const metadata = { title: "Inbox — AncientOJ" };

export default async function InboxPage() {
  const page = await read("alerts", {});
  if (page === null) return <SignInFirst next="/inbox">Sign in to see your inbox.</SignInFirst>;
  return page ? <AlertsView page={page} /> : <Unreachable />;
}
