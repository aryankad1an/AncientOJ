import { notFound } from "next/navigation";
import { ApprovalsView } from "@/components/Approvals";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import { read } from "@/lib/server";

export const metadata = { title: "Approvals — AncientOJ" };

/** For operators alone: nobody else has such a page. */
export default async function ApprovalsPage() {
  const [me, waiting] = await Promise.all([read("me", {}), read("approvals", {})]);
  if (me === null) return <SignInFirst next="/inbox/approvals">Sign in to see your inbox.</SignInFirst>;
  if (me && !me.operator) notFound();
  return waiting ? <ApprovalsView waiting={waiting} /> : <Unreachable />;
}
