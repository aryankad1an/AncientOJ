import { redirect } from "next/navigation";
import { SignInForm } from "@/components/SignForm";
import { queryOne, safeNext, type Query } from "@/lib/nav";
import { readMe } from "@/lib/server";

export const metadata = { title: "Sign in — AncientOJ" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<Query> }) {
  const next = safeNext(queryOne(await searchParams, "next"));
  if (await readMe()) redirect(next);
  return <SignInForm next={next} />;
}
