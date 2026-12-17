import { redirect } from "next/navigation";
import { SignInForm } from "@/components/SignForm";
import { queryOne, safeNext, type Query } from "@/lib/nav";
import { readViewer } from "@/lib/server";

export const metadata = { title: "Sign in — AncientOJ" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<Query> }) {
  const next = safeNext(queryOne(await searchParams, "next"));
  if (await readViewer()) redirect(next);
  return <SignInForm next={next} />;
}
