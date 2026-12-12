import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/SignForm";
import { queryOne, safeNext, type Query } from "@/lib/nav";
import { readMe } from "@/lib/server";

export const metadata = { title: "Create an account — AncientOJ" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<Query> }) {
  const next = safeNext(queryOne(await searchParams, "next"));
  if (await readMe()) redirect(next);
  return <SignUpForm next={next} />;
}
