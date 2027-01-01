import { notFound } from "next/navigation";
import { ApprovalsView } from "@/components/Approvals";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import { queryPage, type Query } from "@/lib/nav";
import { read } from "@/lib/server";

export const metadata = { title: "Approvals — AncientOJ" };

/** For operators alone: nobody else has such a page. */
export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const page = queryPage(await searchParams);
  const [me, waiting] = await Promise.all([read("me", {}), read("approvalPage", { page, per: 20 })]);
  if (me === null) return <SignInFirst next="/inbox/approvals">Sign in to see your inbox.</SignInFirst>;
  if (me && !me.operator) notFound();
  return waiting ? <ApprovalsView waiting={waiting.items} page={waiting.page} pages={waiting.pages} /> : <Unreachable />;
}
